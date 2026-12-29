import OpenAI from 'openai';
import { ModelName } from '../client-ia/ModelName.js';
import { OpenAiSttService } from '../client-ia/providers/OpenAiSttService.js';
import { readMicrophone } from './microphone.js';
import { detectPhrases } from './phraseDetector.js';
import { VoiceDetector } from './voiceDetector.js';
import { getTextAfterWakeWord, startsWithWakeWord } from './wakeWord.js';
import { toWav } from './wav.js';

// idle : en veille, attend « R2D2 ». listening : attend la question
type State = 'idle' | 'listening';
let state = 'idle' as State;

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

  let question: string | null;
  if (state === 'idle' || startsWithWakeWord(text)) {
    question = getTextAfterWakeWord(text);
  } else {
    question = text; // en écoute, toute la phrase est la question
  }

  if (question === null) continue; // en veille, et pas d'appel

  if (question === '') {
    console.log('Oui, je t’écoute !');
    state = 'listening';
  } else {
    console.log(`question : ${question}`);
    state = 'idle';
  }
}
