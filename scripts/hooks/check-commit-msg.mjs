import fs from 'node:fs';
import path from 'node:path';

const COMMIT_MSG_REGEX =
  /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([a-z0-9][a-z0-9-]*\))?!?: .{1,100}$/;

function main() {
  const msgFilePath = process.argv[2];
  if (!msgFilePath) {
    console.error('Error: Commit message file path argument is required.');
    process.exit(1);
  }

  const resolvedPath = path.resolve(msgFilePath);
  const raw = fs.readFileSync(resolvedPath, 'utf8');
  const lines = raw.split(/\r?\n/);
  const subject = lines
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith('#'));

  if (!subject) {
    console.error('Error: Empty commit message is not allowed.');
    process.exit(1);
  }

  if (subject.startsWith('Merge ') || subject.startsWith('Revert ')) {
    process.exit(0);
  }

  if (!COMMIT_MSG_REGEX.test(subject)) {
    console.error(`Invalid commit message subject: "${subject}"`);
    console.error(
      'Expected Conventional Commits format: <type>(<scope>): <subject> (max 100 chars)'
    );
    console.error(
      'Allowed types: feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert'
    );
    process.exit(1);
  }
}

main();
