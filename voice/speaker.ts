import { spawn } from 'node:child_process';

// sons du Mac que Silero ne prend pas pour une voix
const startBeepPath = '/System/Library/Sounds/Tink.aiff';
const endBeepPath = '/System/Library/Sounds/Pop.aiff';

// « je t'écoute »
export function playStartBeep(): void {
  playSound(startBeepPath);
}

// « j'ai fini d'écouter »
export function playEndBeep(): void {
  playSound(endBeepPath);
}

// joue un son, sans attendre qu'il soit fini
function playSound(path: string): void {
  spawn('afplay', [path]);
}
