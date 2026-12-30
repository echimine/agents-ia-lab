import type { VoiceDetector } from './voiceDetector.js';

const threshold = 0.5; // à partir de ce score, c'est une voix
const startFrames = 3; // 96 ms de voix pour dire « début »
const endFrames = 25; // 800 ms sans voix pour dire « fin »
const prefixFrames = 10; // 320 ms gardés avant le début
const maxFrames = 625; // 20 s : au-delà (télé, musique), on coupe

// transforme les paquets de son en débuts et fins de phrase
export async function* detectPhrases(
  frames: AsyncIterable<Buffer>,
  detector: Pick<VoiceDetector, 'getScore'>,
): AsyncGenerator<Buffer> {
  let speaking = false; // une phrase est-elle en cours ?
  let voiceCount = 0;
  let silenceCount = 0;
  let kept: Buffer[] = []; // le son gardé

  for await (const frame of frames) {
    const score = await detector.getScore(frame);

    kept.push(frame);

    // personne ne parle : on oublie le paquet le plus ancien
    if (!speaking && kept.length > prefixFrames + startFrames) {
      kept.shift();
    }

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
    }

    // une phrase est en cours, et assez de silence à la suite, ou trop longue
    if (speaking && (silenceCount >= endFrames || kept.length >= maxFrames)) {
      speaking = false;
      yield Buffer.concat(kept);

      kept = [];
    }
  }
}
