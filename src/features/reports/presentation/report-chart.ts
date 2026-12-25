/** The ratios below are exclusively drawing coordinates, never stored money. */
export function chartScale(values: readonly (number | null)[]): number {
  return values.reduce<number>((max, value) => Math.max(max, Math.abs(value ?? 0)), 0);
}

export function barPercent(value: number, scale: number): `${number}%` {
  return `${scale > 0 ? Math.min(100, (Math.abs(value) / scale) * 100) : 0}%`;
}

export function consumptionShare(amount: number, total: number): string {
  if (!total) return '0%';
  return `${((amount / total) * 100).toFixed(1).replace('.', ',')}%`;
}

export const SERIES_PAGE_SIZE = 7;
export function seriesPage<T>(series: readonly T[], page: number) {
  const pageCount = Math.max(1, Math.ceil(series.length / SERIES_PAGE_SIZE));
  const index = Math.max(0, Math.min(page, pageCount - 1));
  const start = index * SERIES_PAGE_SIZE;
  return { index, pageCount, start, points: series.slice(start, start + SERIES_PAGE_SIZE) };
}
