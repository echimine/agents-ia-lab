import { readMicrophone } from './microphone.js';
import { detectPhrases } from './phraseDetector.js';
import { VoiceDetector } from './voiceDetector.js';

const detector = await VoiceDetector.load();

console.log('Je t’écoute (Ctrl+C pour quitter)');

for await (const event of detectPhrases(readMicrophone(), detector)) {
  console.log(event === 'start' ? 'début' : 'fin');
}
