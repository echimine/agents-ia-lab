import { spawn } from 'node:child_process';

const frameBytes = 1024; // 512 nombres de 2 octets, soit 32 ms

// donne le son du micro, un paquet de 32 ms à la fois, sans fin
export async function* readMicrophone(): AsyncGenerator<Buffer> {
  // chaque argument de la commande est un élément du tableau
  const recorder = spawn('rec', [
    '-q',
    '-V1', // seulement les erreurs, pas les avertissements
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

  let pending = Buffer.alloc(0); // octets reçus, pas encore utilisés

  try {
    for await (const chunk of recorder.stdout) {
      pending = Buffer.concat([pending, chunk]);

      // tant qu'il y a de quoi faire un paquet complet
      while (pending.length >= frameBytes) {
        yield pending.subarray(0, frameBytes);
        pending = pending.subarray(frameBytes);
      }
    }
  } finally {
    recorder.kill(); // ne pas laisser le micro ouvert
  }
}
