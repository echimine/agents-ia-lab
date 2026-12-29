import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  getTextAfterWakeWord,
  startsWithWakeWord,
} from '../../voice/wakeWord.js';

// la plupart sont des transcriptions réelles de Qwen3-ASR, le 2026-12-29
const cases: [text: string, after: string | null][] = [
  ['Hey R2D2.', ''],
  ['Eh R2D2.', ''],
  ['Et R2D2.', ''],
  ['H R deux D deux.', ''],
  ['r2d2', ''],
  ['Hé R deux D deux, comment vas-tu?', 'comment vas-tu?'],
  ['Hey R2-D2 !', ''],
  ['Hey R deux D deux.', ''],
  ['Et mec, ça marche bien. Hey R deux D deux.', ''],
  [
    'Hey R deux D deux, dis-moi quel temps il fait.',
    'dis-moi quel temps il fait.',
  ],
  ['Hey R2D2, qui est R2D2?', 'qui est R2D2?'],
  ['Qui est R deux D deux?', null],
  ["J'ai revu R2D2 hier.", null],
  ["Et puis comment tu t'appelles aussi?", null],
  ["J'aimerais bien avoir deux trois petits trucs à voir avec toi.", null],
  ['', null],
];

for (const [text, after] of cases)
  test(`text after the wake word in "${text}"`, () => {
    assert.equal(getTextAfterWakeWord(text), after);
  });

test('startsWithWakeWord tells a call from a question about R2D2', () => {
  assert.equal(startsWithWakeWord('Hey R2D2.'), true);
  assert.equal(startsWithWakeWord('E R deux D deux.'), true);
  assert.equal(startsWithWakeWord('r2d2'), true);
  assert.equal(startsWithWakeWord('Qui est R2D2?'), false);
  assert.equal(startsWithWakeWord('Quel temps fait-il?'), false);
});
