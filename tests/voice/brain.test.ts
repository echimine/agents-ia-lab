import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LlmMessage } from '../../client-ia/IaLlmService.js';
import { Brain } from '../../voice/brain.js';
import { createFakeLlm } from '../fakeLlm.js';

// attend toute la réponse
async function ask(brain: Brain, question: string): Promise<string> {
  let text = '';
  for await (const piece of brain.answer(question)) text += piece;
  return text;
}

// faux modèle : note ce qu'il reçoit et répond « réponse 1 », « réponse 2 »...
function setup() {
  const received: LlmMessage[][] = [];
  const llm = createFakeLlm(async (messages) => {
    received.push([...messages]);
    const text = `réponse ${received.length}`;
    return { text, toolCalls: [], tokens: 0, truncated: false };
  });
  return { brain: new Brain(llm), received };
}

test('answer sends the question and returns the reply', async () => {
  const { brain, received } = setup();

  assert.equal(await ask(brain, 'question 1'), 'réponse 1');
  assert.deepEqual(received[0]?.at(-1), {
    role: 'user',
    content: 'question 1',
  });
});

test('answer remembers the conversation', async () => {
  const { brain, received } = setup();
  await ask(brain, 'question 1');
  await ask(brain, 'question 2');

  // le message système, puis tout l'échange
  assert.deepEqual(received[1]?.slice(1), [
    { role: 'user', content: 'question 1' },
    { role: 'assistant', content: 'réponse 1' },
    { role: 'user', content: 'question 2' },
  ]);
});

test('answer forgets a failed exchange', async () => {
  const received: LlmMessage[][] = [];
  const llm = createFakeLlm(async (messages) => {
    received.push([...messages]);
    if (received.length === 1) throw new Error('oMLX éteint');
    return { text: 'ok', toolCalls: [], tokens: 0, truncated: false };
  });
  const brain = new Brain(llm);

  await assert.rejects(ask(brain, 'question 1'), /oMLX éteint/);
  await ask(brain, 'question 2');
  assert.deepEqual(received[1]?.slice(1), [
    { role: 'user', content: 'question 2' },
  ]);
});

test('answer forgets an exchange stopped halfway', async () => {
  const { brain, received } = setup();
  for await (const _piece of brain.answer('question 1')) break;
  await ask(brain, 'question 2');
  assert.deepEqual(received[1]?.slice(1), [
    { role: 'user', content: 'question 2' },
  ]);
});
