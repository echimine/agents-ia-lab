import type OpenAI from 'openai';
import type { IaTtsService } from '../IaTtsService.js';
import { buffer } from 'node:stream/consumers';

// un enregistrement de la voix à imiter, et le texte exact qui y est dit
export interface VoiceReference {
  audio: Buffer;
  text: string;
}

// marche avec oMLX : language, ref_audio et ref_text n'existent pas chez OpenAI
export class OpenAiTtsService implements IaTtsService {
  constructor(
    private readonly client: OpenAI,
    private readonly model: string,
    private readonly voice: VoiceReference | null, // null : voix au hasard
  ) {}

  async synthesize(text: string): Promise<Buffer> {
    const request = {
      model: this.model,
      input: text,
      voice: 'default', // obligatoire, mais sans effet sur ce modèle
      language: 'French',
      response_format: 'wav' as const,
      ref_audio: this.voice?.audio.toString('base64'),
      ref_text: this.voice?.text,
    };

    const response = await this.client.audio.speech.create(request);
    return Buffer.from(await response.arrayBuffer());
  }
}
