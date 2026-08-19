import { describe, expect, it } from 'vitest';
import { containsLikelySecret } from './check-no-secrets.js';

describe('containsLikelySecret', () => {
  it('flags a bolt+s URI with embedded credentials pattern', () => {
    expect(containsLikelySecret('COGNODB_PASSWORD=2f0e801d1b83b8a5b7739634f05c208d')).toBe(true);
  });

  it('flags a 32+ character hex string assigned to a variable', () => {
    expect(containsLikelySecret('password: "9f8e7d6c5b4a39281706f5e4d3c2b1af0"')).toBe(true);
  });

  it('does not flag ordinary source code', () => {
    expect(containsLikelySecret('export function foo() { return 42; }')).toBe(false);
  });

  it('does not flag placeholder values from .env.example', () => {
    expect(containsLikelySecret('COGNODB_PASSWORD=')).toBe(false);
    expect(containsLikelySecret('COGNODB_PASSWORD=your-generated-password')).toBe(false);
  });
});
