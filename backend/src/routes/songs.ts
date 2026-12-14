import { Router, Request, Response } from 'express';
import { body, param } from 'express-validator';
import { validate } from '../middleware/validate';
import { query, withTransaction } from '../db';
import { normalizeTitle } from '../utils/normalize';
import { Document, Packer, Paragraph, TextRun, HeadingLevel } from 'docx';

const router = Router();

// GET /api/songs
router.get('/', async (_req: Request, res: Response) => {
  try {
    const result = await query(
      `SELECT id, title, original_key, current_key, artist, tags, created_at
       FROM songs ORDER BY title ASC`
    );
    return res.json(result.rows);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Failed to fetch songs' });
  }
});

// GET /api/songs/search?q=
router.get('/search', async (req: Request, res: Response) => {
  try {
    const { q } = req.query;
    if (!q) return res.json([]);

    const result = await query(
      `SELECT id, title, original_key, artist, tags
       FROM songs
       WHERE normalized_title ILIKE $1 OR artist ILIKE $1 OR tags ILIKE $1
       ORDER BY CASE WHEN normalized_title ILIKE $2 THEN 0 ELSE 1 END, title ASC
       LIMIT 20`,
      [`%${String(q).toLowerCase().trim()}%`, `${String(q).toLowerCase().trim()}%`]
    );
    return res.json(result.rows);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Search failed' });
  }
});

// GET /api/songs/:id
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const [songResult, sectionsResult] = await Promise.all([
      query(`SELECT * FROM songs WHERE id = $1`, [id]),
      query(
        `SELECT * FROM song_sections WHERE song_id = $1 ORDER BY section_order ASC`,
        [id]
      ),
    ]);

    if (songResult.rows.length === 0) {
      return res.status(404).json({ error: 'Song not found' });
    }

    return res.json({
      ...songResult.rows[0],
      sections: sectionsResult.rows,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Failed to fetch song' });
  }
});

// // GET /api/songs/:id/export/docx
router.get('/:id/export/docx', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const [songResult, sectionsResult] = await Promise.all([
      query(`SELECT * FROM songs WHERE id = $1`, [id]),
      query(
        `SELECT * FROM song_sections WHERE song_id = $1 ORDER BY section_order ASC`,
        [id]
      ),
    ]);

    if (songResult.rows.length === 0) {
      return res.status(404).json({ error: 'Song not found' });
    }

    const song = songResult.rows[0];
    const sections = sectionsResult.rows;

    const children: Paragraph[] = [];

    children.push(
      new Paragraph({
        text: song.title,
        heading: HeadingLevel.TITLE,
      })
    );

    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: `Key: ${song.current_key || song.original_key}`,
            bold: true,
          }),
        ],
      })
    );

    if (song.artist) {
      children.push(
        new Paragraph({
          children: [new TextRun(`Artist: ${song.artist}`)],
        })
      );
    }

    if (song.tags) {
      children.push(
        new Paragraph({
          children: [new TextRun(`Tags: ${song.tags}`)],
        })
      );
    }

    children.push(new Paragraph({ text: '' }));

    sections.forEach((section) => {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `[${section.section_type}]`,
              bold: true,
            }),
          ],
          spacing: { before: 300, after: 120 },
        })
      );

      section.content.split('\n').forEach((line: string) => {
        children.push(
          new Paragraph({
            children: [
              new TextRun({
                text: line || ' ',
                font: 'Courier New',
              }),
            ],
            spacing: { after: 0 },
          })
        );
      });
    });

    const doc = new Document({
      sections: [
        {
          properties: {},
          children,
        },
      ],
    });

    const buffer = await Packer.toBuffer(doc);

    const safeTitle = song.title.replace(/[^a-z0-9]/gi, '_').toLowerCase();

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeTitle}.docx"`
    );

    return res.send(buffer);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Failed to export song as DOCX' });
  }
});

// POST /api/songs
router.post(
  '/',
  [
    body('title').trim().notEmpty().withMessage('Title is required'),
    body('original_key').trim().notEmpty().withMessage('Key is required'),
    body('artist').optional().trim(),
    body('tags').optional().trim(),
    body('sections').isArray({ min: 1 }).withMessage('At least one section required'),
    body('sections.*.section_type').notEmpty().withMessage('Section type required'),
    body('sections.*.content').notEmpty().withMessage('Section content required'),
    body('sections.*.section_order').isInt({ min: 0 }),
  ],
  validate,
  async (req: Request, res: Response) => {
    try {
      const { title, original_key, artist, tags, sections } = req.body;
      const normalized = normalizeTitle(title);

      const outcome = await withTransaction(async client => {
        const existing = await client.query(
          `SELECT id FROM songs WHERE normalized_title = $1`,
          [normalized]
        );
        if (existing.rows.length > 0) return { conflict: true as const };

        const songResult = await client.query(
          `INSERT INTO songs (normalized_title, title, original_key, current_key, artist, tags)
           VALUES ($1, $2, $3, $3, $4, $5)
           RETURNING *`,
          [normalized, title.trim(), original_key.trim(), artist?.trim() || null, tags?.trim() || null]
        );
        const song = songResult.rows[0];

        for (const section of sections) {
          await client.query(
            `INSERT INTO song_sections (song_id, section_type, section_order, content)
             VALUES ($1, $2, $3, $4)`,
            [song.id, section.section_type.trim(), section.section_order, section.content]
          );
        }

        const sectionsResult = await client.query(
          `SELECT * FROM song_sections WHERE song_id = $1 ORDER BY section_order ASC`,
          [song.id]
        );

        return { conflict: false as const, song: { ...song, sections: sectionsResult.rows } };
      });

      if (outcome.conflict) {
        return res.status(409).json({ error: `"${title.trim()}" already exists` });
      }
      return res.status(201).json(outcome.song);
    } catch (err: unknown) {
      console.error(err);
      if ((err as { code?: string }).code === '23505') {
        return res.status(409).json({ error: 'Song title already exists' });
      }
      return res.status(500).json({ error: 'Failed to save song' });
    }
  }
);

// PUT /api/songs/:id
router.put(
  '/:id',
  [
    param('id').isUUID(),
    body('title').trim().notEmpty().withMessage('Title is required'),
    body('original_key').trim().notEmpty().withMessage('Key is required'),
    body('current_key').optional().trim(),
    body('artist').optional().trim(),
    body('tags').optional().trim(),
    body('sections').isArray({ min: 1 }),
    body('sections.*.section_type').notEmpty(),
    body('sections.*.content').notEmpty(),
    body('sections.*.section_order').isInt({ min: 0 }),
  ],
  validate,
  async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const { title, original_key, current_key, artist, tags, sections } = req.body;
      const normalized = normalizeTitle(title);

      const outcome = await withTransaction(async client => {
        const conflict = await client.query(
          `SELECT id FROM songs WHERE normalized_title = $1 AND id != $2`,
          [normalized, id]
        );
        if (conflict.rows.length > 0) return { conflict: true as const, notFound: false as const };

        const songResult = await client.query(
          `UPDATE songs
           SET normalized_title=$1, title=$2, original_key=$3, current_key=$4,
               artist=$5, tags=$6, updated_at=NOW()
           WHERE id=$7
           RETURNING *`,
          [
            normalized,
            title.trim(),
            original_key.trim(),
            (current_key || original_key).trim(),
            artist?.trim() || null,
            tags?.trim() || null,
            id,
          ]
        );
        if (songResult.rows.length === 0) return { conflict: false as const, notFound: true as const };

        await client.query(`DELETE FROM song_sections WHERE song_id = $1`, [id]);
        for (const section of sections) {
          await client.query(
            `INSERT INTO song_sections (song_id, section_type, section_order, content)
             VALUES ($1, $2, $3, $4)`,
            [id, section.section_type.trim(), section.section_order, section.content]
          );
        }

        const sectionsResult = await client.query(
          `SELECT * FROM song_sections WHERE song_id = $1 ORDER BY section_order ASC`,
          [id]
        );
        return {
          conflict: false as const,
          notFound: false as const,
          song: { ...songResult.rows[0], sections: sectionsResult.rows },
        };
      });

      if (outcome.conflict) {
        return res.status(409).json({ error: `"${title.trim()}" already exists` });
      }
      if (outcome.notFound) return res.status(404).json({ error: 'Song not found' });
      return res.json(outcome.song);
    } catch (err: unknown) {
      console.error(err);
      if ((err as { code?: string }).code === '23505') {
        return res.status(409).json({ error: 'Song title already exists' });
      }
      return res.status(500).json({ error: 'Failed to update song' });
    }
  }
);

// DELETE /api/songs/:id
router.delete(
  '/:id',
  [param('id').isUUID()],
  validate,
  async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const result = await query(
        `DELETE FROM songs WHERE id = $1 RETURNING id`,
        [id]
      );
      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Song not found' });
      }
      return res.json({ message: 'Deleted successfully' });
    } catch (err) {
      console.error(err);
      return res.status(500).json({ error: 'Failed to delete song' });
    }
  }
);

export default router;
