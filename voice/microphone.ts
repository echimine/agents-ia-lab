import { spawn } from 'node:child_process';
import { VoiceDetector } from './voiceDetector.js';

const detector = await VoiceDetector.load();

const threshold = 0.5; // à partir de ce score, c'est une voix
const startFrames = 3; // 96 ms de voix pour dire « début »
const endFrames = 25; // 800 ms sans voix pour dire « fin »

let speaking = false; // une phrase est-elle en cours ?
let voiceCount = 0;
let silenceCount = 0;

// chaque argument de la commande est un élément du tableau
const recorder = spawn('rec', [
  '-q',
  '-c',
  '1',
  '-r',
  '16000',
  '-b',
  '16',
  '-e',
  'signed-integer',
  '-t',
  'raw',
  '-',
]);

// les messages et les erreurs de SoX arrivent ici, pas dans stdout
recorder.stderr.on('data', (message: Buffer) => {
  console.error(message.toString());
});

// si « rec » n'est pas installé, on le saura
recorder.on('error', (error) => console.error(error.message));

const frameBytes = 1024; // 512 nombres de 2 octets, soit 32 ms
let pending = Buffer.alloc(0); // octets reçus, pas encore utilisés

for await (const chunk of recorder.stdout) {
  pending = Buffer.concat([pending, chunk]);

  // tant qu'il y a de quoi faire un paquet complet
  while (pending.length >= frameBytes) {
    const frame = pending.subarray(0, frameBytes);
    pending = pending.subarray(frameBytes);

    const score = await detector.getScore(frame);

    if (score >= threshold) {
      voiceCount++;
      silenceCount = 0;
    } else {
      silenceCount++;
      voiceCount = 0;
    }

    // pas encore en train de parler, et assez de voix à la suite
    if (!speaking && voiceCount >= startFrames) {
      speaking = true;
      console.log('début');
    }

    // une phrase est en cours, et assez de silence à la suite
    if (speaking && silenceCount >= endFrames) {
      speaking = false;
      console.log('fin');
    }
  }
}
