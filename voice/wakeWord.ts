// le speech-to-text écrit « R2D2 », « R deux D deux »... : on ramène tout à « r2d2 »
export function hasWakeWord(text: string): boolean {
  const cleaned = text
    .toLowerCase()
    .replaceAll('deux', '2')
    .replace(/[^a-z0-9]/g, ''); // enlève tout sauf les lettres et les chiffres

  return cleaned.includes('r2d2');
}
