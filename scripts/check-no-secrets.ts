import { execSync } from 'node:child_process';

const SECRET_PATTERNS = [/_PASSWORD=[A-Za-z0-9+/=]{8,}/, /\b[0-9a-f]{32,}\b/i];
const ALLOWLIST = [/_PASSWORD=$/, /_PASSWORD=your-/, /_PASSWORD=\.\.\./];

export function containsLikelySecret(content: string): boolean {
  for (const line of content.split('\n')) {
    if (ALLOWLIST.some((re) => re.test(line))) continue;
    if (SECRET_PATTERNS.some((re) => re.test(line))) return true;
  }
  return false;
}

function main(): void {
  const staged = execSync('git diff --cached --name-only', { encoding: 'utf-8' })
    .split('\n')
    .filter(Boolean)
    .filter((f) => f !== '.env.example');

  let found = false;
  for (const file of staged) {
    try {
      const content = execSync(`git show :${file}`, { encoding: 'utf-8' });
      if (containsLikelySecret(content)) {
        console.error(`Possible secret in staged file: ${file}`);
        found = true;
      }
    } catch {
      // binary or deleted file — skip
    }
  }

  if (found) {
    console.error('Aborting: remove secrets before committing.');
    process.exitCode = 1;
  }
}

if (process.argv[1]?.endsWith('check-no-secrets.ts') || process.argv[1]?.endsWith('check-no-secrets.js')) {
  main();
}
