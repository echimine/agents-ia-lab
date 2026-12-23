import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, before, test } from 'node:test';
import { searchFile } from '../../tools/searchFile.js';

let root: string;
before(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-search-'));
  const lines = Array.from({ length: 900 }, (_, i) => `INFO line ${i + 1}`);
  lines[869] = 'ERROR Refused customer=c-1';
  await fs.writeFile(path.join(root, 'a.log'), lines.join('\n'));
  await fs.writeFile(path.join(root, '.env'), 'FAKE=1');
});
after(() => fs.rm(root, { recursive: true }));

test('searchFile finds a line anywhere, whatever the case and word order', async () => {
  const result = await searchFile({ path: 'a.log', words: 'c-1  refused' }, root);
  assert.equal(result.searched_lines, 900);
  assert.deepEqual(result.matches, [{ line: 870, text: 'ERROR Refused customer=c-1' }]);
});

test('searchFile limits results and helps when nothing is found', async () => {
  const many = await searchFile({ path: 'a.log', words: 'info' }, root);
  assert.equal(many.total_matches, 899);
  assert.equal(many.matches?.length, 40);
  assert.match(many.hint ?? '', /narrow/);
  const none = await searchFile({ path: 'a.log', words: 'nope' }, root);
  assert.match(none.hint ?? '', /fewer words/);
});

test('searchFile follows the same access rules as readFile', async () => {
  assert.match((await searchFile({ path: '.env', words: 'FAKE' }, root)).error ?? '', /protected/);
  assert.match((await searchFile({ path: '../a', words: 'a' }, root)).error ?? '', /outside/);
});
