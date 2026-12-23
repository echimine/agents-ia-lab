import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateReply } from '../agent.js';
import type { IaLlmService, LlmMessage, LlmReply } from '../client-ia/IaLlmService.js';

const call = { id: '1', name: 'unknown_tool', arguments: '{}' };

// faux modèle : on choisit sa réponse selon la présence d'outils
function fakeLlm(answer: (hasTools: boolean) => LlmReply) {
  const requests: LlmMessage[][] = [];
  const llm: IaLlmService = {
    async chat(messages, tools) {
      requests.push([...messages]);
      return answer(Boolean(tools?.length));
    },
  };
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
