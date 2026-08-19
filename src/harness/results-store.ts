import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PlatformRunResult } from './runner.js';

const DEFAULT_RESULTS_DIR = 'results/runs';

export function saveResult(result: PlatformRunResult, resultsDir: string = DEFAULT_RESULTS_DIR): string {
  mkdirSync(resultsDir, { recursive: true });
  const safeTimestamp = result.timestamp.replace(/[:.]/g, '-');
  const path = join(resultsDir, `${result.platformKey}-${safeTimestamp}.json`);
  writeFileSync(path, JSON.stringify(result, null, 2));
  return path;
}

export function loadAllResults(resultsDir: string = DEFAULT_RESULTS_DIR): PlatformRunResult[] {
  if (!existsSync(resultsDir)) return [];
  return readdirSync(resultsDir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(join(resultsDir, f), 'utf-8')) as PlatformRunResult);
}
