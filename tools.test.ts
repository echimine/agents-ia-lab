import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, before, test } from 'node:test';
import { readFile } from './readFile.js';
import { validateArgs } from './validateArgs.js';

const schema = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    latitude: { type: 'number', minimum: -90, maximum: 90 },
    line: { type: 'integer' },
    unit: { type: 'string', enum: ['celsius', 'fahrenheit'] },
  },
  required: ['name'],
};

test('validateArgs accepts valid arguments', () => {
  const args = { name: 'Moutiers', latitude: 45.4, line: 2, unit: 'celsius' };
  assert.deepEqual(validateArgs(schema, args), []);
});

test('validateArgs rejects invalid arguments', () => {
  const cases: [unknown, RegExp][] = [
    [null, /JSON object/],
    [[], /JSON object/],
    [{}, /missing parameter "name"/],
    [{ name: 1 }, /type string/],
    [{ name: 'a', region: 'b' }, /unknown parameter "region"/],
    [{ name: 'a', toString: 'b' }, /unknown parameter "toString"/],
    [{ name: 'a', latitude: '45' }, /type number/],
    [{ name: 'a', latitude: 91 }, /out of range/],
    [{ name: 'a', line: 1.5 }, /type integer/],
    [{ name: 'a', unit: 'kelvin' }, /one of/],
  ];
  for (const [args, expected] of cases)
    assert.match(validateArgs(schema, args).join('\n'), expected);
});

test('validateArgs reports every error at once', () => {
  assert.equal(validateArgs(schema, { region: 'b', unit: 'x' }).length, 3);
});

let base: string;
let root: string;

before(async () => {
  base = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-tools-'));
  root = path.join(base, 'project');
  await fs.mkdir(path.join(root, '.git'), { recursive: true });
  await fs.mkdir(path.join(root, 'src'));
  await fs.mkdir(path.join(base, 'project-other'));
  await fs.writeFile(path.join(base, 'outside.txt'), 'outside');
  await fs.writeFile(path.join(base, 'project-other', 'a.txt'), 'outside');
  await fs.writeFile(path.join(root, 'small.txt'), 'one\ntwo\n');
  await fs.writeFile(path.join(root, 'empty.txt'), '');
  await fs.writeFile(path.join(root, 'binary'), 'a\0b');
  await fs.writeFile(path.join(root, 'huge.txt'), 'x'.repeat(1_000_001));
  await fs.writeFile(path.join(root, 'wide.txt'), 'x'.repeat(9_000) + '\nend');
  await fs.writeFile(path.join(root, '.env'), 'FAKE=1');
  await fs.writeFile(path.join(root, '.git', 'config'), 'config');
  const long = Array.from({ length: 450 }, (_, i) => `line ${i + 1}`);
  await fs.writeFile(path.join(root, 'long.txt'), long.join('\n'));
  await fs.symlink(path.join(base, 'outside.txt'), path.join(root, 'link'));
  await fs.symlink(path.join(root, '.env'), path.join(root, 'env-link'));
});

after(() => fs.rm(base, { recursive: true }));

test('readFile reads a small file', async () => {
  assert.deepEqual(await readFile({ path: 'small.txt' }, root), {
    path: 'small.txt',
    total_lines: 2,
    start_line: 1,
    end_line: 2,
    content: 'one\ntwo',
  });
  const empty = await readFile({ path: 'empty.txt' }, root);
  assert.equal(empty.content, '');
});

test('readFile pages through a long file without losing lines', async () => {
  const seen: string[] = [];
  let next: number | undefined = 1;
  while (next) {
    const page = await readFile(
      { path: 'long.txt', start_line: next },
      root,
    );
    assert.equal(page.error, undefined);
    seen.push(...page.content!.split('\n'));
    next = page.next_start_line;
  }
  assert.equal(seen.length, 450);
  assert.equal(seen[449], 'line 450');
});

test('readFile cuts very long lines and moves on', async () => {
  const page = await readFile({ path: 'wide.txt' }, root);
  assert.match(page.content!, /\[line cut\]$/);
  assert.equal(page.next_start_line, 2);
});

test('readFile refuses unsafe or unreadable paths', async () => {
  const cases: [string, RegExp][] = [
    ['../outside.txt', /outside/],
    ['../project-other/a.txt', /outside/],
    [path.join(base, 'outside.txt'), /outside/],
    ['link', /outside/],
    ['.env', /protected/],
    ['env-link', /protected/],
    ['.git/config', /protected/],
    ['missing.txt', /not found/],
    ['src', /not a file/],
    ['.', /not a file/],
    ['binary', /binary/],
    ['huge.txt', /too large/],
  ];
  for (const [file, expected] of cases)
    assert.match((await readFile({ path: file }, root)).error ?? '', expected);
  const past = await readFile({ path: 'small.txt', start_line: 3 }, root);
  assert.match(past.error ?? '', /past the end/);
});
