import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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

// une panne, dite par la voix du Mac : celle de R2D2 dépend aussi d'oMLX
export async function sayError(message: string): Promise<void> {
  await once(spawn('say', ['-v', 'Jacques', message]), 'close');
}

// lit une réponse, et attend qu'elle soit finie
export async function playSpeech(wav: Buffer): Promise<void> {
  // afplay ne sait lire qu'un fichier : on en crée un, le temps de la lecture
  const path = join(tmpdir(), `r2d2-${process.pid}.wav`);
  await writeFile(path, wav);

  try {
    const player = spawn('afplay', [path]);
    await once(player, 'close');
  } finally {
    await rm(path, { force: true });
  }
}
