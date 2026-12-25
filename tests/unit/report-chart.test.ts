import {
  barPercent,
  chartScale,
  consumptionShare,
  seriesPage,
} from '../../src/features/reports/presentation/report-chart';

describe('Coordenadas dos gráficos financeiros', () => {
  it('usa magnitude comum sem alterar valores monetários e preserva o zero', () => {
    expect(chartScale([null, -100, 50, 0])).toBe(100);
    expect(barPercent(-50, 100)).toBe('50%');
    expect(barPercent(0, 100)).toBe('0%');
    expect(chartScale([null, 0])).toBe(0);
    expect(barPercent(0, 0)).toBe('0%');
    expect(barPercent(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)).toBe('100%');
    expect(barPercent(101, 100)).toBe('100%');
  });
  it('mostra participação no consumo total, inclusive quando há mais categorias', () => {
    expect(consumptionShare(2500, 10000)).toBe('25,0%');
    expect(consumptionShare(100, 300)).toBe('33,3%');
    expect(consumptionShare(0, 0)).toBe('0%');
  });
  it('divide a série cronológica sem omitir pontos e limita a janela', () => {
    const points = Array.from({ length: 400 }, (_, n) => n);
    const first = seriesPage(points, 0);
    expect(first.points).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(first.pageCount).toBe(58);
    expect(seriesPage(points, 100).points).toEqual([399]);
    expect(seriesPage(points, -1)).toEqual(first);
    expect(
      Array.from({ length: first.pageCount }, (_, page) => seriesPage(points, page).points).flat(),
    ).toEqual(points);
    expect(seriesPage([], 3)).toEqual({ index: 0, pageCount: 1, start: 0, points: [] });
  });
});
