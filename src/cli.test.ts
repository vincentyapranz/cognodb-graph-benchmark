import { describe, expect, it } from 'vitest';
import { parseArgs } from './cli.js';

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
