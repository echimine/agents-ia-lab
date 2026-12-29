import assert from 'node:assert/strict';
import { test } from 'node:test';
import OpenAI from 'openai';
import { OpenAiTtsService } from '../../../client-ia/providers/OpenAiTtsService.js';

test('synthesize sends the text and returns the audio', async () => {
  let sent: Record<string, unknown> = {};
  const client = new OpenAI({
    baseURL: 'http://localhost/v1',
    apiKey: 'test',
    // faux serveur : note la demande et renvoie un faux son
    fetch: async (_url, init) => {
      sent = JSON.parse(String(init?.body));
      return new Response('du son');
    },
  });
  const voice = { audio: Buffer.from('ma voix'), text: 'Bonjour' };
  const tts = new OpenAiTtsService(client, 'modele', voice);

  const wav = await tts.synthesize('Salut');

  assert.equal(wav.toString(), 'du son');
  assert.equal(sent.input, 'Salut');
  assert.equal(sent.ref_text, 'Bonjour');
  assert.equal(sent.ref_audio, Buffer.from('ma voix').toString('base64'));
});
