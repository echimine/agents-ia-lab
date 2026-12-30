import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readSentences, speak } from '../../voice/speech.js';

const story = ['Voici la première phrase.', 'Voici la deuxième phrase.', 'Voici la troisième phrase.'];

async function* give(sentences: string[]) {
  yield* sentences;
}
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

test('speak plays in order and prepares the next sentence meanwhile', async () => {
  const events: string[] = [];
  const word = (s: string) => s.split(' ')[2] ?? '';
  const tts = {
    async synthesize(sentence: string) {
      events.push(`prépare ${word(sentence)}`);
      return Buffer.from(sentence);
    },
  };
  await speak(give(story), tts, async (wav) => {
    await wait(5);
    events.push(`fini ${word(wav.toString())}`);
  });
  assert.deepEqual(events, [
    'prépare première',
    'prépare deuxième',
    'fini première',
    'prépare troisième',
    'fini deuxième',
    'fini troisième',
  ]);
});

test('speak reads the model without waiting for the voice', async () => {
  let written = false;
  async function* model() {
    yield* story;
    written = true;
  }
  const writtenDuringPlay: boolean[] = [];
  await speak(model(), { synthesize: async (s) => Buffer.from(s) }, async () => {
    await wait(5);
    writtenDuringPlay.push(written);
  });
  assert.deepEqual(writtenDuringPlay, [true, true, true]);
});

test('speak reports a failure during playback, and stops the model', async () => {
  let stopped = false;
  async function* model() {
    try {
      yield* story;
      while (true) {
        await wait(1);
        yield 'Encore une phrase de plus à lire.';
      }
    } finally {
      stopped = true;
    }
  }
  const tts = {
    async synthesize(sentence: string): Promise<Buffer> {
      if (sentence.includes('deuxième')) throw new Error('panne de voix');
      return Buffer.from(sentence);
    },
  };
  await assert.rejects(speak(model(), tts, () => wait(20)), /panne de voix/);
  assert.equal(stopped, true);
});

test('speak plays what it received before a failure of the model', async () => {
  async function* model() {
    yield 'Voici la première phrase.';
    throw new Error('panne du modèle');
  }
  let played = 0;
  const play = async () => {
    await wait(5);
    played++;
  };
  const tts = { synthesize: async (s: string) => Buffer.from(s) };
  await assert.rejects(speak(model(), tts, play), /panne du modèle/);
  assert.equal(played, 1);
});

test('speak skips a very short ending that the voice cannot say', async () => {
  const played: string[] = [];
  const tts = {
    async synthesize(sentence: string): Promise<Buffer> {
      if (sentence === 'Fin.') throw new Error('no audio');
      return Buffer.from(sentence);
    },
  };
  await speak(give(['Voici la première phrase.', 'Fin.']), tts, async (wav) => {
    played.push(wav.toString());
  });
  assert.deepEqual(played, ['Voici la première phrase.']);
});

// découpe le texte en petits bouts, comme le ferait le modèle
async function readAll(text: string, size: number): Promise<string[]> {
  async function* pieces() {
    for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size);
  }
  const sentences: string[] = [];
  for await (const sentence of readSentences(pieces())) sentences.push(sentence);
  return sentences;
}

test('readSentences rebuilds the sentences, whatever the size of the pieces', async () => {
  const story = 'Oui. Il était une fois un dragon. Il mesurait 3.5 mètres de haut ! Il aimait lire';
  for (const size of [1, 7, 1_000]) {
    assert.deepEqual(await readAll(story, size), [
      'Oui. Il était une fois un dragon.',
      'Il mesurait 3.5 mètres de haut !',
      'Il aimait lire',
    ]);
  }
  assert.deepEqual(await readAll('', 1), []);
});

test('readSentences gives a sentence before the text is finished', async () => {
  let finished = false;
  async function* pieces() {
    yield 'Il était une fois un dragon. ';
    yield 'La suite arrive.';
    finished = true;
  }
  const first = await readSentences(pieces()).next();
  assert.equal(first.value, 'Il était une fois un dragon.');
  assert.equal(finished, false);
});

test('readSentences cuts only the first sentence at a comma', async () => {
  const story = 'Il était une fois, dans la montagne, un dragon. Il vivait seul, loin de tout, dans une grotte.';
  assert.deepEqual(await readAll(story, 3), [
    'Il était une fois, dans la montagne,',
    'un dragon. Il vivait seul, loin de tout, dans une grotte.',
  ]);
});
