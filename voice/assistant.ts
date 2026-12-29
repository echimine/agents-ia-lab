import OpenAI from 'openai';
import { ModelName } from '../client-ia/ModelName.js';
import { OpenAiLlmService } from '../client-ia/providers/OpenAiLlmService.js';
import { OpenAiSttService } from '../client-ia/providers/OpenAiSttService.js';
import { Brain } from './brain.js';
import { readMicrophone } from './microphone.js';
import { detectPhrases } from './phraseDetector.js';
import { VoiceDetector } from './voiceDetector.js';
import { getTextAfterWakeWord, startsWithWakeWord } from './wakeWord.js';
import { toWav } from './wav.js';
import { playEndBeep, playStartBeep } from './speaker.js';

// idle : en veille, attend « R2D2 ». listening : attend la question
type State = 'idle' | 'listening';
let state = 'idle' as State;

const maxWaitMs = 5_000; // temps pour commencer à poser sa question
let listeningSince = 0;

// « DEBUG=1 npm run voice » affiche tout ce qui est entendu, même en veille
const debug = process.env.DEBUG === '1';

const detector = await VoiceDetector.load();
const client = new OpenAI({
  baseURL: 'http://127.0.0.1:8000/v1',
  apiKey: 'local',
});
const stt = new OpenAiSttService(client, ModelName.QWEN3_ASR, 'Hey R2D2');
const brain = new Brain(new OpenAiLlmService(client, ModelName.GEMMA4_26B));

console.log('Je charge le cerveau...');
await brain.warmUp();

console.log('En veille, dis « Hey R2D2 » (Ctrl+C pour quitter)');

for await (const phrase of detectPhrases(readMicrophone(), detector)) {
  const seconds = phrase.length / 32_000;

  // la phrase vient de finir : on recule de sa durée pour savoir quand elle a commencé
  const startedAt = Date.now() - seconds * 1_000;
  if (state === 'listening' && startedAt - listeningSince > maxWaitMs) {
    console.log('Trop tard, retour en veille');
    state = 'idle';
  }

  const text = await stt.transcribe(toWav(phrase));
  if (debug) console.log(`[${state}] ${seconds.toFixed(1)} s → ${text}`);

  let question: string | null;
  if (state === 'idle' || startsWithWakeWord(text)) {
    question = getTextAfterWakeWord(text);
  } else {
    question = text; // en écoute, toute la phrase est la question
  }

  if (question === null) continue; // en veille, et pas d'appel

  if (question === '') {
    console.log('Oui, je t’écoute !');
    playStartBeep();
    state = 'listening';
    listeningSince = Date.now();
  } else {
    playEndBeep();
    console.log(`Question : ${question}`);
    console.log(`Réponse : ${await brain.answer(question)}`);
    console.log('En veille');
    state = 'idle';
  }
}
