import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function main() {
  const rootDir = process.cwd();
  const hooksDir = path.join(rootDir, '.githooks');

  execFileSync('git', ['config', 'core.hooksPath', '.githooks'], {
    cwd: rootDir,
    stdio: 'inherit'
  });

  if (fs.existsSync(hooksDir)) {
    for (const entry of fs.readdirSync(hooksDir, { withFileTypes: true })) {
      if (!entry.isFile()) {
        continue;
      }
      const hookPath = path.join(hooksDir, entry.name);
      const normalized = fs.readFileSync(hookPath, 'utf8').replace(/\r\n/g, '\n');
      fs.writeFileSync(hookPath, normalized, 'utf8');
      try {
        fs.chmodSync(hookPath, 0o755);
      } catch {
        // Ignore chmod errors on filesystems that do not support POSIX modes.
      }
    }
  }

  console.log('Git hooks configured at .githooks (LF normalized).');
}

main();
