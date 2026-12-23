import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { isSafeCommand } from '../bench/isSafeCommand.js';
import { tasks } from '../bench/tasks.js';

test('isSafeCommand only accepts known harmless commands', () => {
  for (const command of [
    'ls -la',
    'grep "c-4120" server.log | grep refused',
    "sed -n '10,20p' server.log",
    'node --test 2>&1',
    'node stats.ts',
  ])
    assert.equal(isSafeCommand(command), true, command);
  for (const command of [
    'rm -rf .',
    'ls; rm a',
    'ls & rm a',
    'ls && rm a',
    'cat /etc/hosts',
    'cat ../a',
    'cat ~/.zshrc',
    'echo a > b',
    'echo $(rm a)',
    'echo `rm a`',
    'ls\nrm a',
    'node -e "x"',
    'curl example.com',
  ])
    assert.equal(isSafeCommand(command), false, command);
});

// les contrôles doivent rejeter les fichiers de départ, et accepter une bonne solution
test('task checks reject the starting files and accept a solution', async () => {
  const solve = async (id: string, edit: (folder: string) => Promise<void>) => {
    const source = path.resolve('bench/tasks', id);
    await assert.rejects(tasks[id]!.check(source, ''));
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'bench-test-'));
    await fs.cp(source, folder, { recursive: true });
    await edit(folder);
    await tasks[id]!.check(folder, 'req-7k2xq insufficient_funds');
    await fs.rm(folder, { recursive: true });
  };
  const replace = (file: string, from: string, to: string) => async (folder: string) => {
    const target = path.join(folder, file);
    const text = await fs.readFile(target, 'utf8');
    assert.ok(text.includes(from));
    await fs.writeFile(target, text.replace(from, to));
  };

  await solve('1-fix-bug', replace('stats.ts', '.sort()', '.sort((a, b) => a - b)'));
  await solve('2-add-feature', async (folder) => {
    await replace('slug.ts', 'text: string)', 'text: string, maxLength = Infinity)')(folder);
    await replace('slug.ts', 'return text', 'const slug = text')(folder);
    await replace(
      'slug.ts',
      "/g, '');\n}",
      `/g, '');
  if (slug.length <= maxLength) return slug;
  const end = slug.lastIndexOf('-', maxLength);
  return slug.slice(0, end > 0 ? end : maxLength);
}`,
    )(folder);
  });
  await solve('4-long-file', async () => {});
});
