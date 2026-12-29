import type { VoiceDetector } from './voiceDetector.js';

const threshold = 0.5; // à partir de ce score, c'est une voix
const startFrames = 3; // 96 ms de voix pour dire « début »
const endFrames = 25; // 800 ms sans voix pour dire « fin »

export type PhraseEvent = 'start' | 'end';

// transforme les paquets de son en débuts et fins de phrase
export async function* detectPhrases(
  frames: AsyncIterable<Buffer>,
  detector: VoiceDetector,
): AsyncGenerator<PhraseEvent> {
  let speaking = false; // une phrase est-elle en cours ?
  let voiceCount = 0;
  let silenceCount = 0;

  for await (const frame of frames) {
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
      yield 'start';
    }

    // une phrase est en cours, et assez de silence à la suite
    if (speaking && silenceCount >= endFrames) {
      speaking = false;
      yield 'end';
    }
  }
}
