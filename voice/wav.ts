const sampleRate = 16_000;
const bytesPerSample = 2; // 16 bits
const headerBytes = 44;

// ajoute devant le son l'en-tête WAV, qui dit comment lire les nombres
export function toWav(pcm: Buffer): Buffer {
  const header = Buffer.alloc(headerBytes);
  header.write('RIFF', 0);
  header.writeUInt32LE(headerBytes - 8 + pcm.length, 4); // taille de la suite
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // taille de la description du format
  header.writeUInt16LE(1, 20); // 1 = PCM, non compressé
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * bytesPerSample, 28); // octets par seconde
  header.writeUInt16LE(bytesPerSample, 32);
  header.writeUInt16LE(16, 34); // bits par nombre
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}
