import { describe, expect, it } from 'vitest';
import { barChartSvg } from './charts.js';

describe('barChartSvg', () => {
  it('renders one <rect> per series entry and includes the title', () => {
    const svg = barChartSvg('p95 latency (ms)', [
      { label: 'cognodb', value: 12 },
      { label: 'neo4j', value: 8 },
    ]);
    expect(svg).toContain('<svg');
    expect(svg).toContain('p95 latency (ms)');
    expect((svg.match(/<rect/g) ?? []).length).toBe(2);
    expect(svg).toContain('cognodb');
    expect(svg).toContain('neo4j');
  });

  it('handles an all-zero series without dividing by zero', () => {
    const svg = barChartSvg('empty', [{ label: 'a', value: 0 }]);
    expect(svg).toContain('<svg');
  });
});
