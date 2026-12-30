import type { IaTtsService } from '../client-ia/IaTtsService.js';

const minLength = 25; // le modèle de voix échoue sur un texte trop court

// l'espace après le point prouve que la phrase est finie (pas « 3.5 »)
const sentenceEndMark = /[.!?…]\s/g;
// la première phrase s'arrête aussi à une virgule, pour parler plus tôt
const firstEndMark = /[.!?…,;:]\s/g;

// reçoit le texte bout par bout, et donne chaque phrase dès qu'elle est finie
export async function* readSentences(
  pieces: AsyncIterable<string>,
): AsyncGenerator<string> {
  let current = ''; // le texte reçu, pas encore donné
  let endMark = firstEndMark;

  for await (const piece of pieces) {
    current += piece;

    // un bout peut finir plusieurs phrases
    let end = findSentenceEnd(current, endMark);
    while (end !== -1) {
      yield current.slice(0, end).trim();
      current = current.slice(end);
      endMark = sentenceEndMark;
      end = findSentenceEnd(current, endMark);
    }
  }

  // la dernière phrase n'est suivie de rien
  if (current.trim()) yield current.trim();
}

// position de la fin de la première phrase assez longue, ou -1 s'il n'y en a pas
function findSentenceEnd(text: string, endMark: RegExp): number {
  for (const match of text.matchAll(endMark)) {
    const end = match.index + 1;
    if (text.slice(0, end).trim().length >= minLength) return end;
  }
  return -1;
}

// lit les phrases une par une : pendant qu'une phrase est lue,
// la suivante se prépare
export async function speak(
  sentences: AsyncIterable<string>,
  tts: IaTtsService,
  play: (wav: Buffer) => Promise<void>,
): Promise<void> {
  const queue = readAhead(sentences);

  // le son de la prochaine phrase, ou null s'il n'y en a plus
  async function prepareNext(): Promise<Buffer | null> {
    const { value: sentence, done } = await queue.next();
    if (done) return null;
    try {
      return await tts.synthesize(sentence);
    } catch (error) {
      // une fin très courte (« Fin. ») fait souvent échouer la voix : on s'en passe
      if (sentence.length < minLength) return null;
      throw error;
    }
  }

  try {
    let next = prepareNext();
    let wav = await next;
    while (wav) {
      next = prepareNext(); // pas de await : elle se prépare
      // une erreur pendant la lecture arrêterait le programme.
      // Elle n'est pas perdue : le « await next » la reçoit aussi
      next.catch(() => {});
      await play(wav);
      wav = await next;
    }
  } finally {
    await queue.return(undefined); // panne en route : on arrête aussi le modèle
  }
}

// lit source sans attendre, et garde ce qui n'est pas encore demandé :
// le modèle écrit bien plus vite que la voix ne parle
async function* readAhead<T>(source: AsyncIterable<T>): AsyncGenerator<T> {
  const waiting: T[] = [];
  let finished = false;
  let stopped = false;
  let wakeUp = () => {};

  async function fill(): Promise<void> {
    try {
      for await (const item of source) {
        if (stopped) break;
        waiting.push(item);
        wakeUp();
      }
    } finally {
      finished = true;
      wakeUp();
    }
  }
  const filling = fill(); // pas de await : elle se remplit pendant qu'on lit
  filling.catch(() => {}); // l'erreur est donnée plus bas, après les phrases reçues

  try {
    while (true) {
      while (waiting.length) yield waiting.shift()!;
      if (finished) break;
      await new Promise<void>((resolve) => (wakeUp = resolve));
    }
    await filling;
  } finally {
    stopped = true;
    await filling.catch(() => {});
  }
}
