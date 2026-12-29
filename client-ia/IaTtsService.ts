// text-to-speech : le contrat que chaque fournisseur doit remplir
export interface IaTtsService {
  synthesize(text: string): Promise<Buffer>; // un fichier WAV
}
