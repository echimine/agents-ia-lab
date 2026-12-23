import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { getCurrentWeather } from '../tools/getCurrentWeather.js';

type Task = {
  prompt: string;
  // lève une erreur si la tâche est ratée. Le modèle ne voit jamais ces contrôles
  check: (folder: string, reply: string) => Promise<void>;
};

const load = (folder: string, file: string) =>
  import(pathToFileURL(path.join(folder, file)).href);

export const tasks: Record<string, Task> = {
  '1-fix-bug': {
    prompt:
      'Dans stats.ts, median([10, 9, 2]) renvoie 2 au lieu de 9. ' +
      'Trouve la cause et corrige le fichier.',
    async check(folder) {
      const { mean, median } = await load(folder, 'stats.ts');
      assert.equal(median([10, 9, 2]), 9);
      assert.equal(median([100, 20, 3, 1]), 11.5);
      assert.equal(median([-1, -10, 5]), -1);
      assert.equal(median([]), 0);
      assert.equal(mean([1, 2, 6]), 3);
      const input = [3, 1, 2];
      median(input);
      assert.deepEqual(input, [3, 1, 2], 'input was mutated');
    },
  },
  '2-add-feature': {
    prompt:
      'Dans slug.ts, ajoute à slugify un second paramètre optionnel maxLength. ' +
      'Le slug ne doit jamais dépasser maxLength caractères, ne doit pas couper un mot ' +
      "au milieu et ne doit pas finir par un tiret. Si le premier mot est à lui seul trop long, " +
      'coupe ce mot à maxLength. Sans maxLength, rien ne change.',
    async check(folder) {
      const { slugify } = await load(folder, 'slug.ts');
      assert.equal(slugify('Élan vital, été !'), 'elan-vital-ete');
      assert.equal(slugify('un deux trois', 100), 'un-deux-trois');
      assert.equal(slugify('un deux trois', 13), 'un-deux-trois');
      assert.equal(slugify('un deux trois', 10), 'un-deux');
      assert.equal(slugify('un deux trois', 8), 'un-deux');
      assert.equal(slugify('un deux trois', 7), 'un-deux');
      assert.equal(slugify('un deux trois', 6), 'un');
      assert.equal(slugify('anticonstitutionnellement oui', 5), 'antic');
    },
  },
  '3-chain-tools': {
    prompt:
      'Lis villes.txt, trouve la météo actuelle de chaque ville, puis crée resultat.json ' +
      'avec la ville la plus chaude, au format {"ville": "...", "temperature": nombre}.',
    async check(folder) {
      const text = await fs.readFile(path.join(folder, 'resultat.json'), 'utf8');
      const result = JSON.parse(text);
      assert.match(result.ville, /saint-denis/i);
      const { current } = (await getCurrentWeather({
        latitude: -20.88231,
        longitude: 55.4504,
      })) as { current: { temperature_2m: number } };
      const gap = Math.abs(result.temperature - current.temperature_2m);
      assert.ok(gap <= 1.5, `temperature is off by ${gap}`);
    },
  },
  '4-long-file': {
    prompt:
      'Dans server.log, un paiement du client c-4120 a été refusé. ' +
      "Donne-moi l'identifiant de la requête et la raison du refus.",
    async check(_folder, reply) {
      assert.match(reply, /req-7k2xq/);
      assert.match(reply, /insufficient_funds|insuffisan/i);
    },
  },
};
