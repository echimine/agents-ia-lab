import assert from 'node:assert/strict';
import { test } from 'node:test';
import type OpenAI from 'openai';
import { InvalidToolCallError } from '../../../client-ia/IaLlmService.js';
import { OpenAiLlmService } from '../../../client-ia/providers/OpenAiLlmService.js';

// faux client : enregistre la requête et renvoie une réponse choisie
function setup(response: unknown) {
  const requests: any[] = [];
  const create = async (request: unknown) => {
    requests.push(request);
    return response;
  };
  const client = { chat: { completions: { create } } } as unknown as OpenAI;
  return { service: new OpenAiLlmService(client, 'my-model'), requests };
}

test('chat translates messages, tools and tool calls', async () => {
  const call = {
    id: '2',
    type: 'function',
    function: { name: 'read_file', arguments: '{}' },
  };
  const { service, requests } = setup({
    choices: [{ message: { content: null, tool_calls: [call] } }],
    usage: { total_tokens: 42 },
  });

  const reply = await service.chat(
    [
      { role: 'user', content: 'hi' },
      {
        role: 'assistant',
        content: '',
        toolCalls: [{ id: '1', name: 'read_file', arguments: '{}' }],
      },
      { role: 'tool', toolCallId: '1', content: 'result' },
    ],
    [{ name: 'read_file', description: 'Read', parameters: {} }],
  );

  assert.deepEqual(reply, {
    text: '',
    toolCalls: [{ id: '2', name: 'read_file', arguments: '{}' }],
    tokens: 42,
    truncated: false,
  });
  assert.equal(requests[0].model, 'my-model');
  assert.deepEqual(requests[0].messages, [
    { role: 'user', content: 'hi' },
    { role: 'assistant', content: null, tool_calls: [{ ...call, id: '1' }] },
    { role: 'tool', tool_call_id: '1', content: 'result' },
  ]);
  assert.equal(requests[0].tools[0].function.name, 'read_file');
});

test('chat sends no tools when none are given, and survives an empty reply', async () => {
  const { service, requests } = setup({ choices: [] });
  const reply = await service.chat([{ role: 'user', content: 'hi' }]);
  assert.deepEqual(reply, { text: '', toolCalls: [], tokens: 0, truncated: false });
  assert.equal('tools' in requests[0], false);
  assert.equal('tool_choice' in requests[0], false);
});

test('chat reports a cut answer', async () => {
  const { service } = setup({
    choices: [{ message: { content: '1,1,1' }, finish_reason: 'length' }],
  });
  assert.equal((await service.chat([])).truncated, true);
});

test('chat turns an error sent with a 200 status into an exception', async () => {
  const invalid = setup({ error: { message: 'bad call', code: 'invalid_tool_call' } });
  await assert.rejects(invalid.service.chat([]), InvalidToolCallError);
  const other = setup({ error: { message: 'out of memory' } });
  await assert.rejects(other.service.chat([]), /out of memory/);
});

test('chat sets the reasoning effort, and gives the reasoning back to the model', async () => {
  const requests: any[] = [];
  const create = async (request: unknown) => {
    requests.push(request);
    return { choices: [{ message: { content: 'ok', reasoning_content: 'I think' } }] };
  };
  const client = { chat: { completions: { create } } } as unknown as OpenAI;

  await new OpenAiLlmService(client, 'm').chat([]);
  assert.equal(requests[0].reasoning_effort, 'none');

  const reply = await new OpenAiLlmService(client, 'm', 'high').chat([
    { role: 'assistant', content: 'a', reasoning: 'r1' },
    {
      role: 'assistant',
      content: '',
      reasoning: 'r2',
      toolCalls: [{ id: '1', name: 'read_file', arguments: '{}' }],
    },
  ]);
  assert.equal(requests[1].reasoning_effort, 'high');
  assert.deepEqual(
    requests[1].messages.map((m: any) => m.reasoning_content),
    ['r1', 'r2'],
  );
  assert.equal(reply.reasoning, 'I think');
});

// faux flux : donne les morceaux un par un, comme oMLX
async function* fakeStream(chunks: unknown[]) {
  yield* chunks;
}

test('chatStream gives the text piece by piece, then the full reply', async () => {
  const { service, requests } = setup(
    fakeStream([
      { choices: [{ delta: { role: 'assistant', content: '' } }] },
      { choices: [{ delta: { content: 'Bon' } }] },
      { choices: [{ delta: { content: 'jour' } }] },
      { choices: [{ delta: {}, finish_reason: 'stop' }] },
      { choices: [], usage: { total_tokens: 42 } },
    ]),
  );

  // for await ignore le return : ici on avance à la main, pour le lire aussi
  const pieces: string[] = [];
  const stream = service.chatStream([]);
  let step = await stream.next();
  while (!step.done) {
    pieces.push(step.value);
    step = await stream.next();
  }

  assert.deepEqual(pieces, ['Bon', 'jour']);
  assert.deepEqual(step.value, {
    text: 'Bonjour',
    toolCalls: [],
    tokens: 42,
    truncated: false,
  });
  assert.equal(requests[0].stream, true);
});

test('chatStream puts a tool call back together', async () => {
  const part = (call: unknown) => ({ choices: [{ delta: { tool_calls: [call] } }] });
  const { service } = setup(
    fakeStream([
      part({ index: 0, id: '1', function: { name: 'read_file', arguments: '{"path"' } }),
      part({ index: 0, function: { arguments: ':"a"}' } }),
    ]),
  );
  const step = await service.chatStream([]).next();
  assert.deepEqual((step.value as { toolCalls: unknown }).toolCalls, [
    { id: '1', name: 'read_file', arguments: '{"path":"a"}' },
  ]);
});
