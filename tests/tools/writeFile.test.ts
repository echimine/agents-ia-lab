import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, before, test } from 'node:test';
import { describeWrite, writeFile } from '../../tools/writeFile.js';

let base: string;
let root: string;

before(async () => {
  base = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-write-'));
  root = path.join(base, 'project');
  await fs.mkdir(path.join(root, '.git'), { recursive: true });
  await fs.mkdir(path.join(root, 'src'));
  await fs.writeFile(path.join(base, 'outside.txt'), 'safe');
  await fs.symlink(path.join(base, 'outside.txt'), path.join(root, 'link'));
  await fs.symlink(path.join(base, 'new.txt'), path.join(root, 'broken'));
  await fs.symlink(base, path.join(root, 'folder-link'));
});
after(() => fs.rm(base, { recursive: true }));

test('writeFile creates then replaces a file', async () => {
  const file = { path: 'src/a.txt', content: 'one\ntwo' };
  assert.match(await describeWrite(file, root), /^create src\/a.txt \(2 lines\)/);
  assert.deepEqual(await writeFile(file, root), { path: 'src/a.txt', created: true });

  const next = { path: 'src/a.txt', content: 'three' };
  assert.match(await describeWrite(next, root), /^overwrite .*\(2 -> 1 lines\)\nthree/);
  assert.deepEqual(await writeFile(next, root), { path: 'src/a.txt', created: false });
  assert.equal(await fs.readFile(path.join(root, 'src/a.txt'), 'utf8'), 'three');
});

test('writeFile refuses unsafe paths and writes nothing', async () => {
  const cases: [string, RegExp][] = [
    ['../outside.txt', /outside/],
    ['link', /outside/],
    ['folder-link/new.txt', /outside/],
    ['broken', /broken link/],
    ['.env', /protected/],
    ['.git/config', /protected/],
    ['src', /not a file/],
    ['missing/a.txt', /folder not found/],
  ];
  for (const [file, expected] of cases)
    assert.match((await writeFile({ path: file, content: 'x' }, root)).error ?? '', expected);
  assert.equal(await fs.readFile(path.join(base, 'outside.txt'), 'utf8'), 'safe');
  await assert.rejects(fs.access(path.join(base, 'new.txt')));
  await assert.rejects(fs.access(path.join(root, '.env')));
});
