import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ALLOWED_TYPES = [
  'feat',
  'fix',
  'refactor',
  'docs',
  'test',
  'chore',
  'ci',
  'style',
  'perf',
  'build',
  'revert',
];

export const CONVENTIONAL_COMMIT_RE = new RegExp(
  `^(${ALLOWED_TYPES.join('|')})(\\([a-z0-9][a-z0-9,./_-]*\\))?!?: \\S`
);

const GIT_AUTO_RE = /^(Merge\b|Revert\s+"|fixup!\s+|squash!\s+)/;

/**
 * Validate a commit message or PR title against standard Conventional Commits
 * (scope optional, e.g. "feat(ui): ..." or "chore: ...").
 */
export function validateCommitMessage(rawMessage) {
  const lines = String(rawMessage ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));

  const header = lines[0] ?? '';
  if (!header) {
    return {
      valid: false,
      header: '',
      error: 'Commit message cannot be empty.',
    };
  }

  if (GIT_AUTO_RE.test(header)) {
    return { valid: true, header };
  }

  if (!CONVENTIONAL_COMMIT_RE.test(header)) {
    return {
      valid: false,
      header,
      error: [
        `Invalid commit message: "${header}"`,
        `Expected Conventional Commits format: <type>(<optional-scope>): <description>`,
        `Allowed types: ${ALLOWED_TYPES.join(', ')}`,
        `Examples:`,
        `  feat(ui): add category badges`,
        `  fix(parser,ui): preserve scroll position`,
        `  chore: update dependencies`,
      ].join('\n'),
    };
  }

  return { valid: true, header };
}

function runCli() {
  const args = process.argv.slice(2);
  let raw = '';

  if (args[0] === '--env' && args[1]) {
    raw = process.env[args[1]] ?? '';
  } else if (args[0]) {
    raw = readFileSync(args[0], 'utf8');
  } else {
    console.error('Usage: validate-commit-msg.mjs <commit-msg-file> | --env <VAR_NAME>');
    process.exit(1);
  }

  const result = validateCommitMessage(raw);
  if (!result.valid) {
    console.error(`\n${result.error}\n`);
    process.exit(1);
  }
}

const isDirectExecution =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  runCli();
}
