import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const execute = promisify(execFile);

it('preserves WebView strings and assembles native RPC messages', async () => {
  const result = await execute('make', [
    '-C',
    fileURLToPath(new URL('./native', import.meta.url)),
    'test',
  ]);
  expect(result.stdout).toContain('preserves emoji and embedded NUL');
  expect(result.stdout).toContain('dispatches complete messages');
});
