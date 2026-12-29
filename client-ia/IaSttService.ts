// speech-to-text : le contrat que chaque fournisseur doit remplir
export interface IaSttService {
  transcribe(wav: Buffer): Promise<string>;
}
