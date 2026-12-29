import OpenAI from 'openai';
import { ModelName } from '../client-ia/ModelName.js';
import { OpenAiLlmService } from '../client-ia/providers/OpenAiLlmService.js';
import { OpenAiSttService } from '../client-ia/providers/OpenAiSttService.js';
import { OpenAiTtsService } from '../client-ia/providers/OpenAiTtsService.js';
import { Brain } from './brain.js';
import { readMicrophone } from './microphone.js';
import { detectPhrases } from './phraseDetector.js';
import { VoiceDetector } from './voiceDetector.js';
import { getTextAfterWakeWord, startsWithWakeWord } from './wakeWord.js';
import { toWav } from './wav.js';
import { playEndBeep, playSpeech, playStartBeep } from './speaker.js';
import { loadVoiceReference } from './voiceReference.js';

// idle : en veille, attend « R2D2 ». listening : attend la question
type State = 'idle' | 'listening';

const maxWaitMs = 5_000; // temps pour commencer à poser sa question

// « DEBUG=1 npm run voice » affiche tout ce qui est entendu, même en veille
const debug = process.env.DEBUG === '1';

const detector = await VoiceDetector.load();
const client = new OpenAI({
  baseURL: 'http://127.0.0.1:8000/v1',
  apiKey: 'local',
});
const stt = new OpenAiSttService(client, ModelName.QWEN3_ASR, 'Hey R2D2');
const brain = new Brain(new OpenAiLlmService(client, ModelName.GEMMA4_26B));

const voice = loadVoiceReference();
const tts = new OpenAiTtsService(client, ModelName.QWEN3_TTS, voice);
if (!voice) console.log('Pas de audio/voix.wav et voix.txt : voix au hasard');

console.log('Je charge le cerveau et la voix...');
await Promise.all([
  brain.warmUp(),
  // une phrase entière : le modèle de voix échoue sur un texte trop court
  tts.synthesize('Bonjour, je suis prêt à répondre à tes questions.'),
]);

while (true) {
  console.log('En veille, dis « Hey R2D2 » (Ctrl+C pour quitter)');
  const question = await waitForQuestion();
  if (question === null) break; // le micro s'est arrêté

  // ici le micro est coupé : R2D2 ne peut pas s'entendre parler
  playEndBeep();
  console.log(`Question : ${question}`);
  const answer = await brain.answer(question);
  console.log(`Réponse : ${answer}`);

  // si la voix échoue, la réponse reste affichée et on revient en veille
  try {
    await playSpeech(await tts.synthesize(answer));
  } catch (error) {
    console.error('Je n’ai pas pu lire la réponse :', error);
  }
}

// ouvre le micro et attend une question. Le return sort de la boucle,
// ce qui déclenche le finally de readMicrophone : le micro se ferme
async function waitForQuestion(): Promise<string | null> {
  let state: State = 'idle';
  let listeningSince = 0;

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
    if (question !== '') return question;

    console.log('Oui, je t’écoute !');
    playStartBeep();
    state = 'listening';
    listeningSince = Date.now();
  }

  return null;
}
