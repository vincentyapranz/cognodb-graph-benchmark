import { describe, expect, it } from 'vitest';
import { parseArgs, parseCsvLine } from './cli.js';

describe('parseArgs', () => {
  it('parses the run command with no flags', () => {
    expect(parseArgs(['run'])).toEqual({ command: 'run', platform: undefined, dryRun: false });
  });

  it('parses --platform', () => {
    expect(parseArgs(['run', '--platform', 'cognodb'])).toEqual({ command: 'run', platform: 'cognodb', dryRun: false });
  });

  it('parses --dry-run', () => {
    expect(parseArgs(['run', '--dry-run'])).toEqual({ command: 'run', platform: undefined, dryRun: true });
  });

  it('parses the report command', () => {
    expect(parseArgs(['report'])).toEqual({ command: 'report', platform: undefined, dryRun: false });
  });

  it('throws on an unknown command', () => {
    expect(() => parseArgs(['bogus'])).toThrow('Unknown command: bogus');
  });
});

describe('parseCsvLine', () => {
  it('parses a real pokec-sample row with a quoted, comma-containing region field', () => {
    // This is the exact shape build-sample.ts's csvEscape() produces for every
    // Pokec region ("<kraj>, <city>"). A naive line.split(',') breaks this into
    // 5 garbage fields instead of 4 — this is the bug loadSampleCsvs() had.
    expect(parseCsvLine('1,26,male,"zilinsky kraj, zilina"')).toEqual(['1', '26', 'male', 'zilinsky kraj, zilina']);
  });

  it('parses a plain unquoted row unchanged', () => {
    expect(parseCsvLine('1,2')).toEqual(['1', '2']);
  });

  it('unescapes a doubled quote inside a quoted field', () => {
    expect(parseCsvLine('1,"say ""hi"" now"')).toEqual(['1', 'say "hi" now']);
  });

  it('parses an edges row with no quoting', () => {
    expect(parseCsvLine('42,99')).toEqual(['42', '99']);
  });
});
