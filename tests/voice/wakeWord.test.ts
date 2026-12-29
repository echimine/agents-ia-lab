import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasWakeWord } from '../../voice/wakeWord.js';

// transcriptions réelles de Qwen3-ASR, le 2026-12-29
const withWakeWord = [
  'Hey R2D2.',
  'Eh R2D2.',
  'Et R2D2.',
  'H R deux D deux.',
  'r2d2',
  'Hey R deux D deux.',
  'Hey R deux D deux, dis-moi quel temps il fait.',
];

const withoutWakeWord = [
  "Et puis comment tu t'appelles aussi?",
  "Et puis j'aimerais bien avoir deux trois petits trucs à voir avec toi.",
  'Tu vas, ça va bien, nickel.',
  '',
];

for (const text of withWakeWord)
  test(`wake word found in "${text}"`, () => {
    assert.equal(hasWakeWord(text), true);
  });

for (const text of withoutWakeWord)
  test(`no wake word in "${text}"`, () => {
    assert.equal(hasWakeWord(text), false);
  });
