import type { IaTtsService } from '../client-ia/IaTtsService.js';

const minLength = 25; // le modèle de voix échoue sur un texte trop court

// découpe une réponse en phrases, en collant les trop courtes à leur voisine
export function splitSentences(text: string): string[] {
  const sentences: string[] = [];
  let current = '';

  // coupe après « . », « ! », « ? » ou « … » suivi d'un espace
  for (const part of text.trim().split(/(?<=[.!?…])\s+/)) {
    current = current ? `${current} ${part}` : part;
    if (current.length >= minLength) {
      sentences.push(current);
      current = '';
    }
  }

  // un dernier bout trop court rejoint la phrase d'avant
  if (current && sentences.length) {
    sentences[sentences.length - 1] += ` ${current}`;
  } else if (current) {
    sentences.push(current);
  }
  return sentences;
}

// lit une réponse phrase par phrase : pendant qu'une phrase est lue,
// la suivante se prépare
export async function speak(
  text: string,
  tts: IaTtsService,
  play: (wav: Buffer) => Promise<void>,
): Promise<void> {
  const sentences = splitSentences(text);
  let next = prepare(sentences[0], tts);

  for (let i = 0; i < sentences.length; i++) {
    const wav = await next;
    next = prepare(sentences[i + 1], tts); // pas de await : elle se prépare
    if (wav) await play(wav);
  }
}

function prepare(
  sentence: string | undefined,
  tts: IaTtsService,
): Promise<Buffer | null> {
  if (!sentence) return Promise.resolve(null);

  const wav = tts.synthesize(sentence);
  // une erreur pendant la lecture de la phrase d'avant arrêterait le programme.
  // Elle n'est pas perdue : le « await next » la reçoit aussi
  wav.catch(() => {});
  return wav;
}
