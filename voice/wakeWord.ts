// « R2D2 », « R2-D2 », « R deux D deux »... entre chaque signe, tout est permis
// sauf une lettre ou un chiffre
const name = String.raw`r[^\p{L}\d]*(?:2|deux)[^\p{L}\d]*d[^\p{L}\d]*(?:2|deux)`;

// « hey », comme le speech-to-text l'écrit : Hey, Hé, Eh, Et, E, H
const hey = String.raw`(?<!\p{L})(?:hey|hé|he|eh|et|é|e|h)`;

// un appel : « Hey R2D2 » n'importe où, ou « R2D2 » au tout début
const wakeWord = new RegExp(String.raw`(?:^|${hey})[^\p{L}\d]*${name}`, 'iu');

// ce qui suit « R2D2 » : '' s'il n'y a rien après, null s'il n'y a pas d'appel
export function getTextAfterWakeWord(text: string): string | null {
  const match = wakeWord.exec(text);
  if (!match) return null;

  return text
    .slice(match.index + match[0].length)
    .replace(/^[^\p{L}\d]+/u, '') // enlève la virgule ou le point du début
    .trim();
}

// l'appel est-il au début de la phrase ?
export function startsWithWakeWord(text: string): boolean {
  return wakeWord.exec(text)?.index === 0;
}
