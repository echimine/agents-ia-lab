import assert from 'node:assert/strict';
import { test } from 'node:test';
import { executeTool } from '../../tools/index.js';

async function errorFor(name: string, args: string): Promise<string> {
  const result = await executeTool({ id: '1', name, arguments: args });
  return (result as { error?: string }).error ?? '';
}

test('executeTool runs a known tool', async () => {
  const result = await executeTool({
    id: '1',
    name: 'read_file',
    arguments: '{"path":"package.json"}',
  });
  assert.match((result as { content: string }).content, /agents-ia-lab/);
});

test('executeTool never runs a command without approval', async () => {
  assert.match(await errorFor('run_command', '{"command":"echo hi"}'), /refused/);
});

test('read_web_page needs approval and a web address', async () => {
  const args = (url: string) => JSON.stringify({ url, question: 'a' });
  assert.match(await errorFor('read_web_page', args('https://example.com')), /refused/);
  assert.match(await errorFor('read_web_page', args('file:///etc/hosts')), /at url/);
});

test('executeTool returns errors instead of throwing', async () => {
  assert.match(await errorFor('nope', '{}'), /unknown tool/);
  assert.match(await errorFor('read_file', '{oops'), /invalid arguments/);
  assert.match(
    await errorFor('search_city', '{"name":"Moutiers","region":"Savoie"}'),
    /"region"/,
  );
});
