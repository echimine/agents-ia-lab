import { fileURLToPath } from 'node:url';
import * as ort from 'onnxruntime-node';

const modelPath = fileURLToPath(
  new URL('./models/silero_vad.onnx', import.meta.url),
);

const sampleRate = 16_000;
const frameSamples = 512; // taille exigée par Silero à 16 kHz
const contextSamples = 64; // fin du paquet d'avant, à remettre devant

export class VoiceDetector {
  // la mémoire de Silero : vide au départ, mise à jour à chaque paquet
  private state: ort.Tensor = new ort.Tensor(
    'float32',
    new Float32Array(2 * 1 * 128),
    [2, 1, 128],
  );
  private context = new Float32Array(contextSamples);

  private constructor(private readonly session: ort.InferenceSession) {}

  // charger le modèle prend du temps, et un constructeur ne peut pas attendre
  static async load(): Promise<VoiceDetector> {
    return new VoiceDetector(await ort.InferenceSession.create(modelPath));
  }

  // probabilité, de 0 à 1, que le paquet contienne une voix
  // un seul appel à la fois : chaque paquet a besoin de la mémoire du précédent
  async getScore(frame: Buffer): Promise<number> {
    if (frame.length !== frameSamples * 2) {
      throw new Error(`Paquet de ${frame.length} octets au lieu de 1024`);
    }

    const input = new Float32Array(contextSamples + frameSamples);
    input.set(this.context);
    for (let i = 0; i < frameSamples; i++) {
      // Silero veut des nombres entre -1 et 1
      input[contextSamples + i] = frame.readInt16LE(i * 2) / 32_768;
    }

    const { output, stateN } = await this.session.run({
      input: new ort.Tensor('float32', input, [1, input.length]),
      state: this.state,
      sr: new ort.Tensor('int64', BigInt64Array.of(BigInt(sampleRate)), []),
    });
    if (!output || !stateN) throw new Error('Réponse de Silero incomplète');

    this.state = stateN;
    this.context = input.slice(-contextSamples);
    return Number(output.data[0]);
  }
}
