import assert from 'node:assert/strict';
import { test } from 'node:test';
import { speak, splitSentences } from '../../voice/speech.js';

test('splitSentences never leaves a very short sentence alone', () => {
  assert.deepEqual(
    splitSentences('Oui. La capitale du Japon est Tokyo. Il y fait 3.5 degrés ce matin. Voilà.'),
    [
      'Oui. La capitale du Japon est Tokyo.',
      'Il y fait 3.5 degrés ce matin. Voilà.',
    ],
  );
  assert.deepEqual(splitSentences('Oui.'), ['Oui.']);
  assert.deepEqual(splitSentences(''), []);
});

const text = 'Voici la première phrase. Voici la deuxième phrase. Voici la troisième phrase.';

test('speak plays in order and prepares the next sentence meanwhile', async () => {
  const events: string[] = [];
  const word = (s: string) => s.split(' ')[2] ?? '';
  await speak(
    text,
    {
      async synthesize(sentence) {
        events.push(`prépare ${word(sentence)}`);
        return Buffer.from(sentence);
      },
    },
    async (wav) => {
      events.push(`lit ${word(wav.toString())}`);
    },
  );
  assert.deepEqual(events, [
    'prépare première',
    'prépare deuxième',
    'lit première',
    'prépare troisième',
    'lit deuxième',
    'lit troisième',
  ]);
});

test('speak reports a failure that happens during playback', async () => {
  const tts = {
    async synthesize(sentence: string): Promise<Buffer> {
      if (sentence.includes('deuxième')) throw new Error('panne');
      return Buffer.from(sentence);
    },
  };
  const play = () => new Promise<void>((resolve) => setTimeout(resolve, 20));
  await assert.rejects(speak(text, tts, play), /panne/);
});
