import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Skip when installed outside a Git working tree (e.g. packaged archive builds)
if (!existsSync(resolve('.git'))) {
  process.exit(0);
}

try {
  const current = execFileSync('git', ['config', '--local', '--get', 'core.hooksPath'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();

  if (current === '.githooks') {
    process.exit(0);
  }
} catch {
  // Not configured yet — proceed to set it
}

try {
  execFileSync('git', ['config', '--local', 'core.hooksPath', '.githooks'], {
    stdio: 'inherit',
  });
} catch {
  // Do not fail npm install if git is unavailable in a build container
}
