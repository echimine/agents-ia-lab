import { setTimeout } from 'node:timers/promises';
import OpenAI from 'openai';
import { ModelName } from '../client-ia/ModelName.js';
import { OpenAiLlmService } from '../client-ia/providers/OpenAiLlmService.js';
import { OpenAiSttService } from '../client-ia/providers/OpenAiSttService.js';
import { OpenAiTtsService } from '../client-ia/providers/OpenAiTtsService.js';
import { convertCurrencyTool } from '../tools/convertCurrency.js';
import { getCurrentWeatherTool } from '../tools/getCurrentWeather.js';
import { readFileTool } from '../tools/readFile.js';
import { searchCityTool } from '../tools/searchCity.js';
import { searchFileTool } from '../tools/searchFile.js';
import { searchWebTool } from '../tools/searchWeb.js';
import { Brain } from './brain.js';
import { readMicrophone } from './microphone.js';
import { detectPhrases } from './phraseDetector.js';
import { VoiceDetector } from './voiceDetector.js';
import { getTextAfterWakeWord, startsWithWakeWord } from './wakeWord.js';
import { toWav } from './wav.js';
import {
  playEndBeep,
  playSpeech,
  playStartBeep,
  sayError,
} from './speaker.js';
import { readSentences, speak } from './speech.js';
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
// seulement les outils sans confirmation : à l'oral, on ne peut pas encore dire « oui »
const brain = new Brain(new OpenAiLlmService(client, ModelName.GEMMA4_26B), [
  searchCityTool,
  getCurrentWeatherTool,
  convertCurrencyTool,
  searchWebTool,
  readFileTool,
  searchFileTool,
]);

const voice = loadVoiceReference();
const tts = new OpenAiTtsService(client, ModelName.QWEN3_TTS, voice);
if (!voice) console.log('Pas de audio/voix.wav et voix.txt : voix au hasard');

await loadModels();

while (true) {
  console.log('En veille, dis « Hey R2D2 » (Ctrl+C pour quitter)');

  try {
    const question = await waitForQuestion();
    if (question === null) break; // le micro s'est arrêté

    // ici le micro est coupé : R2D2 ne peut pas s'entendre parler
    playEndBeep();
    console.log(`Question : ${question}`);
    // le texte traverse les étapes bout par bout, sans attendre la fin
    const pieces = print(brain.answer(question));
    await speak(readSentences(pieces), tts, playSpeech);
  } catch (error) {
    // une panne ne doit pas arrêter l'assistant : on le dit, et retour en veille
    console.error(`Panne : ${String(error)}`);
    await sayError('Désolé, j’ai eu un problème.');
  }
}

// affiche le texte au passage, sans le changer
async function* print(pieces: AsyncIterable<string>): AsyncGenerator<string> {
  process.stdout.write('Réponse : ');
  let started = false;
  try {
    for await (const piece of pieces) {
      // le modèle commence parfois par des lignes vides
      if (!started && !piece.trim()) continue;
      started = true;
      process.stdout.write(piece);
      yield piece;
    }
  } finally {
    process.stdout.write('\n');
  }
}

// charge les modèles, et attend oMLX s'il n'est pas encore lancé
async function loadModels(): Promise<void> {
  console.log('Je charge le cerveau et la voix...');

  while (true) {
    try {
      await Promise.all([
        brain.warmUp(),
        // une phrase entière : le modèle de voix échoue sur un texte trop court
        tts.synthesize('Bonjour, je suis prêt à répondre à tes questions.'),
      ]);
      return;
    } catch (error) {
      console.error(`${String(error)}\noMLX est-il lancé ? Je réessaie dans 5 s`);
      await setTimeout(5_000);
    }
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
