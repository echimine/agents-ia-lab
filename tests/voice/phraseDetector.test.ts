import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectPhrases } from '../../voice/phraseDetector.js';

// un paquet par lettre : « v » pour la voix, « . » pour le silence
async function detect(sound: string): Promise<number[]> {
  async function* frames() {
    for (const letter of sound) yield Buffer.from(letter);
  }
  const detector = {
    getScore: async (frame: Buffer) => (frame.toString() === 'v' ? 1 : 0),
  };
  const lengths: number[] = [];
  for await (const phrase of detectPhrases(frames(), detector)) {
    lengths.push(phrase.length);
  }
  return lengths;
}

test('a phrase ends after 25 silent frames', async () => {
  // 10 paquets gardés avant, 50 de voix, 25 de silence
  assert.deepEqual(await detect('.'.repeat(40) + 'v'.repeat(50) + '.'.repeat(40)), [85]);
});

test('an endless voice is cut every 20 seconds', async () => {
  assert.deepEqual(await detect('v'.repeat(1_300)), [625, 625]);
});
