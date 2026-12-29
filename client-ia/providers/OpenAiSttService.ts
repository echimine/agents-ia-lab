import OpenAI, { toFile } from 'openai';
import type { IaSttService } from '../IaSttService.js';

// marche avec tout serveur compatible OpenAI (oMLX, OpenAI...)
export class OpenAiSttService implements IaSttService {
  constructor(
    private readonly client: OpenAI,
    private readonly model: string,
    private readonly hint: string, // mots rares à reconnaître
  ) {}

  async transcribe(wav: Buffer): Promise<string> {
    const response = await this.client.audio.transcriptions.create({
      file: await toFile(wav, 'phrase.wav'), // en mémoire, rien sur le disque
      model: this.model,
      language: 'fr',
      prompt: this.hint,
    });

    return response.text;
  }
}
