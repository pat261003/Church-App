function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLocaleLowerCase();
}

function matchRank(value: string, query: string) {
  const normalized = normalize(value);
  if (!normalized) return Number.POSITIVE_INFINITY;
  if (normalized.startsWith(query)) return 0;
  if (normalized.split(/\s+/).some(word => word.startsWith(query))) return 1;
  if (normalized.includes(query)) return 2;
  return Number.POSITIVE_INFINITY;
}

/** Ranks whole-field prefixes first, then word prefixes, then substring matches. */
export function rankSearchResults<T>(
  items: T[],
  query: string,
  getFields: (item: T) => string[],
  getLabel: (item: T) => string,
) {
  const needle = normalize(query);
  if (!needle) {
    return [...items].sort((a, b) => normalize(getLabel(a)).localeCompare(normalize(getLabel(b))));
  }

  return items
    .map(item => {
      const rank = getFields(item).reduce((best, field, index) => {
        const fieldRank = matchRank(field, needle);
        return Math.min(best, fieldRank === Number.POSITIVE_INFINITY ? fieldRank : index * 3 + fieldRank);
      }, Number.POSITIVE_INFINITY);
      return { item, rank };
    })
    .filter(result => Number.isFinite(result.rank))
    .sort((a, b) => a.rank - b.rank || normalize(getLabel(a.item)).localeCompare(normalize(getLabel(b.item))))
    .map(result => result.item);
}
