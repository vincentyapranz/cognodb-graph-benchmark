import { describe, expect, it } from 'vitest';
import { summarize } from './percentiles.js';

describe('summarize', () => {
  it('computes p50 and p95 on a known distribution', () => {
    const samples = Array.from({ length: 100 }, (_, i) => i + 1); // 1..100
    const result = summarize(samples);
    expect(result.count).toBe(100);
    expect(result.p50).toBe(50);
    expect(result.p95).toBe(95);
    expect(result.min).toBe(1);
    expect(result.max).toBe(100);
    expect(result.mean).toBeCloseTo(50.5, 5);
  });

  it('does not mutate the input array', () => {
    const samples = [3, 1, 2];
    summarize(samples);
    expect(samples).toEqual([3, 1, 2]);
  });

  it('throws on an empty sample set', () => {
    expect(() => summarize([])).toThrow('summarize requires at least one sample');
  });

  it('handles a single sample', () => {
    const result = summarize([42]);
    expect(result).toEqual({ count: 1, mean: 42, min: 42, max: 42, p50: 42, p95: 42 });
  });
});
