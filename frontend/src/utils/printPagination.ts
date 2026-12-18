export type PrintPageLayout = {
  columns: number[][];
};

export function paginatePrintBlocks(
  blocks: Array<{ keepWithNext?: boolean }>,
  heights: number[],
  columnCount: number,
  firstPageCapacity: number,
  pageCapacity: number,
): PrintPageLayout[] {
  const makePage = (): PrintPageLayout => ({ columns: Array.from({ length: columnCount }, () => []) });
  const pages: PrintPageLayout[] = [makePage()];
  const usedHeights: number[][] = [Array.from({ length: columnCount }, () => 0)];
  const gap = 0.07 * 96;
  let pageIndex = 0;
  let columnIndex = 0;

  const advanceColumn = () => {
    if (columnIndex < columnCount - 1) {
      columnIndex += 1;
    } else {
      pageIndex += 1;
      pages.push(makePage());
      usedHeights.push(Array.from({ length: columnCount }, () => 0));
      columnIndex = 0;
    }
  };

  for (let blockIndex = 0; blockIndex < blocks.length;) {
    const group = [blockIndex];
    if (blocks[blockIndex].keepWithNext && blockIndex + 1 < blocks.length) group.push(blockIndex + 1);
    const groupHeight = group.reduce((height, index) => height + (heights[index] || 0), 0) + gap * (group.length - 1);
    const capacity = pageIndex === 0 ? firstPageCapacity : pageCapacity;
    const used = usedHeights[pageIndex][columnIndex];
    const needed = groupHeight + (used > 0 ? gap : 0);

    if (used > 0 && used + needed > capacity) {
      advanceColumn();
      continue;
    }

    pages[pageIndex].columns[columnIndex].push(...group);
    usedHeights[pageIndex][columnIndex] += needed;
    blockIndex += group.length;
  }

  return pages.filter(page => page.columns.some(column => column.length > 0));
}

