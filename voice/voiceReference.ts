import { existsSync, readFileSync } from 'node:fs';
import type { VoiceReference } from '../client-ia/providers/OpenAiTtsService.js';

const audioPath = 'audio/voix.wav';
const textPath = 'audio/voix.txt'; // le texte exact dit dans voix.wav

// la voix à imiter, ou null si les deux fichiers ne sont pas là
export function loadVoiceReference(): VoiceReference | null {
  if (!existsSync(audioPath) || !existsSync(textPath)) return null;

  return {
    audio: readFileSync(audioPath),
    text: readFileSync(textPath, 'utf8').trim(),
  };
}
