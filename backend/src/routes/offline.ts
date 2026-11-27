import { Router } from 'express';
import { query } from '../db';

const router = Router();

// One read-only download avoids a request per song and the shared API rate limit.
// This contains only the same worship data exposed by /songs and /lineups.
router.get('/', async (_req, res, next) => {
  try {
    const result = await query(`
      SELECT
        COALESCE((SELECT json_agg(song ORDER BY song.title) FROM (
          SELECT s.*, COALESCE((SELECT json_agg(sec ORDER BY sec.section_order)
            FROM song_sections sec WHERE sec.song_id = s.id), '[]'::json) AS sections
          FROM songs s
        ) song), '[]'::json) AS songs,
        COALESCE((SELECT json_agg(lineup ORDER BY lineup.service_date DESC) FROM (
          SELECT l.*, COALESCE((SELECT json_agg(section ORDER BY section.section_order) FROM (
            SELECT sec.*, COALESCE((SELECT json_agg(entry ORDER BY entry.song_order) FROM (
              SELECT ls.*, s.title, s.original_key, s.current_key, s.artist
              FROM service_lineup_songs ls JOIN songs s ON s.id = ls.song_id
              WHERE ls.section_id = sec.id
            ) entry), '[]'::json) AS songs
            FROM service_lineup_sections sec WHERE sec.lineup_id = l.id
          ) section), '[]'::json) AS sections
          FROM service_lineups l
        ) lineup), '[]'::json) AS lineups
    `);
    res.setHeader('Cache-Control', 'no-store');
    res.json(result.rows[0]);
  } catch (error) { next(error); }
});

export default router;
