import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('повторная генерация типов Admin BFF даёт тот же файл', () => {
  const directory = mkdtempSync(join(tmpdir(), 'admin-bff-'));
  try {
    const output = join(directory, 'bff.ts');
    execFileSync(process.execPath, ['../shared/api/openapi-types.mjs', 'admin_bff', output]);
    const generated = readFileSync('src/shared/api/generated/bff.ts', 'utf8');
    expect(readFileSync(output, 'utf8')).toBe(generated);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
