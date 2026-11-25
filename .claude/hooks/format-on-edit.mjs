// Claude Code PostToolUse hook: runs ESLint (with --fix) and then Prettier on the edited file.
// Exit codes: 0 done or nothing to do, 1 the tools could not run (shown to the user),
// 2 problems remain (sent back to Claude to fix).
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { text } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const eslint = resolve(root, 'node_modules/eslint/bin/eslint.js');
const prettier = resolve(root, 'node_modules/prettier/bin/prettier.cjs');
const lintable = new Set(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts', '.tsx']);

const input = JSON.parse(await text(process.stdin));
const edited = input.tool_input?.file_path;
if (!edited) process.exit(0);

const file = relative(root, resolve(root, edited));
const outsideProject = file === '..' || file.startsWith(`..${sep}`) || isAbsolute(file);
if (
  outsideProject ||
  file.split(sep).includes('node_modules') ||
  !existsSync(resolve(root, file))
) {
  process.exit(0);
}

if (!existsSync(eslint) || !existsSync(prettier)) {
  console.error('Format hook skipped: run `npm install` to get ESLint and Prettier.');
  process.exit(1);
}

const run = (tool, args) =>
  spawnSync(process.execPath, [tool, ...args], { cwd: root, encoding: 'utf8' });

const results = [];
if (lintable.has(extname(file).toLowerCase())) {
  results.push(run(eslint, ['--fix', '--no-warn-ignored', '--', file]));
}
// Prettier runs last so it has the final say on formatting. It honours .prettierignore and skips
// file types it does not know.
results.push(run(prettier, ['--write', '--ignore-unknown', '--log-level', 'warn', '--', file]));

const failed = results.filter((result) => result.status !== 0);
if (failed.length > 0) {
  const output = failed
    .map((result) => `${result.stdout ?? ''}${result.stderr ?? ''}${result.error?.message ?? ''}`)
    .join('\n')
    .trim();
  console.error(
    `Lint or format problems in ${file}. Fix them (they may be expected while related files are ` +
      `still being written):\n${output}`,
  );
  process.exit(2);
}
