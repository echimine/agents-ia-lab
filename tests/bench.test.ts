import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { sandboxProfile } from '../bench/sandbox.js';
import { tasks } from '../bench/tasks.js';
import { runCommand, setSandbox } from '../tools/runCommand.js';

test('the sandbox accepts normal work and blocks the rest', { skip: process.platform !== 'darwin' }, async () => {
  const base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'bench-sandbox-')));
  const folder = path.join(base, 'work');
  await fs.mkdir(folder);
  await fs.writeFile(path.join(folder, 'a.ts'), 'console.log("ran" as string);\n');
  setSandbox({ folder, profile: sandboxProfile(folder) });
  const run = async (command: string) => runCommand({ command: `cd "${folder}" && ${command}` });

  try {
    for (const [command, expected] of [
      ['find . -name "a.ts" 2>/dev/null; echo ok', /a\.ts\nok/],
      ["python3 - <<'EOF'\nopen('b.txt','w').write('hello')\nEOF\ncat b.txt", /hello/],
      ["sed -i '' 's/hello/bye/' b.txt && cat b.txt", /bye/],
      ['node a.ts', /ran/],
    ] as const)
      assert.match((await run(command)).output, expected, command);

    for (const command of [
      'echo x > ../outside.txt',
      `ls "${os.homedir()}"`,
      `cat "${path.resolve('package.json')}"`,
      'curl -sS -m 3 http://127.0.0.1:8000/v1/models',
      `kill -0 ${process.pid}`,
      'open -h',
    ])
      assert.notEqual((await run(command)).exit_code, 0, command);
    await assert.rejects(fs.access(path.join(base, 'outside.txt')));
  } finally {
    setSandbox(null);
    await fs.rm(base, { recursive: true });
  }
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
