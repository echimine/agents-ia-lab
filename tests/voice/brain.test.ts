import assert from 'node:assert/strict';
import { test } from 'node:test';
import type {
  IaLlmService,
  LlmMessage,
} from '../../client-ia/IaLlmService.js';
import { Brain } from '../../voice/brain.js';

// faux modèle : note ce qu'il reçoit et répond « réponse 1 », « réponse 2 »...
function setup() {
  const received: LlmMessage[][] = [];
  const llm: IaLlmService = {
    async chat(messages) {
      received.push([...messages]);
      const text = `réponse ${received.length}`;
      return { text, toolCalls: [], tokens: 0, truncated: false };
    },
  };
  return { brain: new Brain(llm), received };
}

test('answer sends the question and returns the reply', async () => {
  const { brain, received } = setup();

  assert.equal(await brain.answer('question 1'), 'réponse 1');
  assert.deepEqual(received[0]?.at(-1), {
    role: 'user',
    content: 'question 1',
  });
});

test('answer remembers the conversation', async () => {
  const { brain, received } = setup();
  await brain.answer('question 1');
  await brain.answer('question 2');

  // le message système, puis tout l'échange
  assert.deepEqual(received[1]?.slice(1), [
    { role: 'user', content: 'question 1' },
    { role: 'assistant', content: 'réponse 1' },
    { role: 'user', content: 'question 2' },
  ]);
});

test('answer forgets a failed exchange', async () => {
  const received: LlmMessage[][] = [];
  const llm: IaLlmService = {
    async chat(messages) {
      received.push([...messages]);
      if (received.length === 1) throw new Error('oMLX éteint');
      return { text: 'ok', toolCalls: [], tokens: 0, truncated: false };
    },
  };
  const brain = new Brain(llm);

  await assert.rejects(brain.answer('question 1'), /oMLX éteint/);
  await brain.answer('question 2');
  assert.deepEqual(received[1]?.slice(1), [
    { role: 'user', content: 'question 2' },
  ]);
});
