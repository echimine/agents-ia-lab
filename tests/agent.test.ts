import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateReply, streamReply } from '../agent.js';
import {
  InvalidToolCallError,
  type LlmMessage,
  type LlmReply,
} from '../client-ia/IaLlmService.js';
import { createFakeLlm } from './fakeLlm.js';

const call = { id: '1', name: 'unknown_tool', arguments: '{}' };

// faux modèle : on choisit sa réponse selon la présence d'outils
function fakeLlm(answer: (hasTools: boolean) => Omit<LlmReply, 'truncated'> & { truncated?: boolean }) {
  const requests: LlmMessage[][] = [];
  const llm = createFakeLlm(async (messages, tools) => {
    requests.push([...messages]);
    return { truncated: false, ...answer(Boolean(tools?.length)) };
  });
  return { llm, requests };
}

test('a model that always calls tools is stopped, with a valid history', async () => {
  const { llm, requests } = fakeLlm(() => ({ text: '', toolCalls: [call], tokens: 1 }));
  const messages: LlmMessage[] = [{ role: 'user', content: 'hi' }];
  const reply = await generateReply(llm, messages, async () => true);

  assert.equal(reply.limitReached, true);
  assert.equal(reply.turns, 15);
  assert.match(reply.text, /limit reached/);
  assert.match(requests.at(-1)?.at(-1)?.content ?? '', /limit reached/);
  // l'instruction de limite n'est pas gardée, et aucun appel ne reste sans résultat
  assert.deepEqual(messages.at(-1), { role: 'assistant', content: reply.text });
  assert.equal(messages.filter((m) => m.role === 'system').length, 0);
  assert.equal(messages.filter((m) => m.role === 'tool').length, 15);
});

test('the token budget also stops the agent', async () => {
  const { llm } = fakeLlm((hasTools) =>
    hasTools
      ? { text: '', toolCalls: [call], tokens: 150_000 }
      : { text: 'done', toolCalls: [], tokens: 1 },
  );
  const reply = await generateReply(llm, [], async () => true);
  assert.deepEqual(reply, { text: 'done', turns: 1, tokens: 150_001, limitReached: true });
});

test('an empty answer gives a clear message', async () => {
  const { llm } = fakeLlm(() => ({ text: '', toolCalls: [], tokens: 1 }));
  assert.match((await generateReply(llm, [], async () => true)).text, /empty answer/);
});

test('an invalid tool call is retried, without leaving a trace in the history', async () => {
  let calls = 0;
  const { llm, requests } = fakeLlm(() => {
    if (++calls === 1) throw new InvalidToolCallError('bad JSON');
    return { text: 'done', toolCalls: [], tokens: 1 };
  });
  const messages: LlmMessage[] = [{ role: 'user', content: 'hi' }];
  assert.equal((await generateReply(llm, messages, async () => true)).text, 'done');
  assert.match(requests[1]?.at(-1)?.content ?? '', /not valid JSON/);
  assert.deepEqual(messages.slice(1), [{ role: 'assistant', content: 'done' }]);
});

test('retries are limited, and other errors are not retried', async () => {
  const invalid = fakeLlm(() => {
    throw new InvalidToolCallError('bad JSON');
  });
  await assert.rejects(generateReply(invalid.llm, [], async () => true), /bad JSON/);
  assert.equal(invalid.requests.length, 3);

  const down = fakeLlm(() => {
    throw new Error('connection error');
  });
  await assert.rejects(generateReply(down.llm, [], async () => true), /connection/);
  assert.equal(down.requests.length, 1);
});

test('a cut answer is marked as such', async () => {
  const { llm } = fakeLlm(() => ({ text: '1,1', toolCalls: [], tokens: 1, truncated: true }));
  assert.match((await generateReply(llm, [], async () => true)).text, /answer cut/);
});

test('the reasoning is kept in the history', async () => {
  let calls = 0;
  const { llm, requests } = fakeLlm(() =>
    ++calls === 1
      ? { text: '', reasoning: 'r1', toolCalls: [call], tokens: 1 }
      : { text: 'done', reasoning: 'r2', toolCalls: [], tokens: 1 },
  );
  const messages: LlmMessage[] = [{ role: 'user', content: 'hi' }];
  await generateReply(llm, messages, async () => true);
  assert.deepEqual(requests[1]?.[1], {
    role: 'assistant',
    content: '',
    reasoning: 'r1',
    toolCalls: [call],
  });
  assert.deepEqual(messages.at(-1), { role: 'assistant', content: 'done', reasoning: 'r2' });
});

test('streamReply gives the text around the tool calls, piece by piece', async () => {
  let calls = 0;
  const { llm } = fakeLlm(() =>
    ++calls === 1
      ? { text: 'Je regarde.', toolCalls: [call], tokens: 1 }
      : { text: 'Voilà.', toolCalls: [], tokens: 1 },
  );
  const pieces: string[] = [];
  for await (const piece of streamReply(llm, [], async () => true)) pieces.push(piece);
  assert.ok(pieces.length > 3);
  assert.equal(pieces.join(''), 'Je regarde.\nVoilà.');
});
