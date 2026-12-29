import OpenAI from 'openai';
import { ModelName } from '../client-ia/ModelName.js';
import { OpenAiSttService } from '../client-ia/providers/OpenAiSttService.js';
import { readMicrophone } from './microphone.js';
import { detectPhrases } from './phraseDetector.js';
import { VoiceDetector } from './voiceDetector.js';
import { hasWakeWord } from './wakeWord.js';
import { toWav } from './wav.js';

const detector = await VoiceDetector.load();
const stt = new OpenAiSttService(
  new OpenAI({ baseURL: 'http://127.0.0.1:8000/v1', apiKey: 'local' }),
  ModelName.QWEN3_ASR,
  'Hey R2D2',
);

console.log('Je t’écoute (Ctrl+C pour quitter)');

for await (const phrase of detectPhrases(readMicrophone(), detector)) {
  const seconds = phrase.length / 32_000;
  console.log(`phrase de ${seconds.toFixed(1)} s`);

  const text = await stt.transcribe(toWav(phrase));
  console.log('→', text);

  if (hasWakeWord(text)) console.log('Oui, je t’écoute !');
}
