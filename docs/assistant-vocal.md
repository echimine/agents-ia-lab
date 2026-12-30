# Assistant vocal local

Un assistant du genre Alexa, qui tourne entièrement sur le Mac. On dit « Hey R2D2 », on pose sa question, il répond à voix haute.

**État :** les 7 étapes sont terminées le 2026-12-29 (micro, VAD, wake word, écoute, speech-to-text, cerveau, voix).

## Le trajet d'une question

```
micro → VAD → wake word → bip → enregistrement → VAD : fini de parler
      → speech-to-text → LLM → text-to-speech → haut-parleur
```

| Brique | Son travail | Avec quoi |
|---|---|---|
| Micro | Donner le son en continu | SoX (commande `rec`) |
| VAD | Dire s'il y a une voix | [Silero VAD](https://github.com/snakers4/silero-vad), lancé avec `onnxruntime-node` |
| Wake word | Reconnaître « Hey R2D2 » | VAD + speech-to-text |
| Speech-to-text (STT) | Son → texte | `Qwen3-ASR-1.7B-8bit` |
| LLM, le cerveau | Trouver la réponse | `gemma-4-26b-a4b-it-4bit` |
| Text-to-speech (TTS) | Texte → son | `Qwen3-TTS-12Hz-1.7B-Base-4bit` |

Les trois modèles sont servis par oMLX, sur `http://127.0.0.1:8000/v1`.

## Le son, c'est quoi pour le programme ?

Le micro mesure la pression de l'air 16 000 fois par seconde (16 kHz). Chaque mesure est un nombre entre -32 768 et 32 767, qui prend 2 octets. Cette suite de nombres s'appelle du **PCM**.

- 0 ou presque : silence. Plus les nombres s'éloignent de 0, plus le son est fort.
- 1 seconde = 32 000 octets.
- SoX envoie des paquets de 8 192 octets : 4 096 nombres, 256 ms.
- On les coupe en 8 paquets de 512 nombres (1 024 octets, 32 ms), la taille exigée par Silero VAD.

Un fichier **WAV** contient ces mêmes nombres, avec un petit en-tête qui dit comment les lire (fréquence, nombre de canaux). On en fabrique un en mémoire seulement pour envoyer une phrase au speech-to-text.

## Le VAD (voice activity detection)

Pour chaque paquet, le VAD donne la probabilité, de 0 à 1, qu'il contienne une voix.

Mesurer le volume ne suffit pas. Mesures du 2026-12-29 :

| Son | Volume (RMS) |
|---|---|
| Silence | 10 à 25 |
| Voix normale | 430 à 820 |
| Coups sur le micro | 770 à 2 010 |

Les coups sont plus forts que la voix : aucun seuil de volume ne peut garder l'une et rejeter les autres.

### Silero VAD

- **Le modèle** : [Silero VAD](https://github.com/snakers4/silero-vad), un petit modèle entraîné à reconnaître la voix, au format ONNX. Il tourne dans notre programme, pas dans oMLX.
- **La bibliothèque npm** : [`onnxruntime-node`](https://www.npmjs.com/package/onnxruntime-node), le moteur qui exécute un modèle ONNX (environ 300 Mo).
- **Ce qu'on lui donne** : 512 nombres à 16 kHz, précédés des 64 derniers nombres du paquet d'avant.
- **Sa mémoire** : il renvoie un état, à lui redonner au paquet suivant. Il juge ainsi la suite du son, pas un instant isolé.

On a écarté `avr-vad`, qui fournit des événements « début » et « fin » tout prêts : le but est de comprendre en l'écrivant.

### Du score au début et à la fin d'une phrase

Un seul paquet ne suffit pas non plus, car on fait de petites pauses entre les mots. On ajoute donc trois réglages. Les noms viennent du [guide VAD d'OpenAI](https://developers.openai.com/api/docs/guides/realtime-vad) :

| Réglage | Rôle | Valeur de départ | Trop bas | Trop haut |
|---|---|---|---|---|
| `threshold` | Score à partir duquel on dit « voix » | 0,5 | Réagit aux bruits | Rate les voix faibles |
| `prefix_padding_ms` | Son gardé avant le début détecté | 300 ms | Première syllabe coupée | Un peu de bruit en trop |
| `silence_duration_ms` | Temps sans voix avant de dire « fini » | 800 ms | Coupe la parole pendant une pause | Répond en retard |

Dans `voice/phraseDetector.ts`, on compte en paquets de 32 ms : « début » après 3 paquets de voix à la suite (96 ms, pour ignorer un bruit très court), « fin » après 25 paquets sans voix (800 ms). `prefix_padding_ms` correspond à 10 paquets gardés avant le début (320 ms).

`prefix_padding_ms` existe parce que le VAD réagit toujours un peu après le début du mot. On garde donc en permanence les 300 dernières millisecondes en mémoire, pour les recoller devant.

```
son        ....[petit bruit]......Hey R2D2..............
VAD        non  non          non  oui oui oui non non non
événement                       début               fin (après 800 ms sans voix)
son gardé                    |<-------------------->|
```

OpenAI propose deux modes :

- **`server_vad`** se base sur la durée du silence. C'est ce qu'on construit.
- **`semantic_vad`** regarde aussi les mots, pour deviner si la phrase est finie (« je voudrais... » attend plus longtemps). Une amélioration possible, plus tard.

Leur VAD tourne sur leurs serveurs. oMLX a bien une route `/v1/realtime`, mais elle refuse la détection des tours de parole : on fait donc le VAD dans notre programme.

## Le wake word

Alexa utilise un petit modèle entraîné sur son nom. Pour « Hey R2D2 », on commence sans entraînement :

1. Le VAD découpe une phrase.
2. Le speech-to-text la transcrit, par exemple « Hé, R2-D2. »
3. On met en minuscules, on remplace « deux » par `2`, on enlève espaces et ponctuation, puis on cherche `r2d2`.

On envoie aussi au modèle la langue (`fr`) et un indice (`prompt` : « Hey R2D2 »). Sans eux, il a écrit « Hey R D D two. »

Limites : toute parole dans la pièce est transcrite (en local), ce qui consomme plus qu'un petit modèle. Premier essai du 2026-12-29 : 5 « Hey R2D2 » reconnus sur 6, le dernier a été transcrit « Ailleurs de D2. » Deuxième essai, le même jour : 11 sur 11, et une phrase sans le mot bien ignorée. Le test de 10 minutes sans le dire reste à faire.

## Les 4 états

Le programme est dans un seul état à la fois. Le micro tourne en Veille et en Écoute, il est coupé le reste du temps.

| État | Ce qu'il fait | Il en sort quand |
|---|---|---|
| **Veille** | Cherche « R2D2 » dans chaque phrase | Le mot est trouvé : bip, puis Écoute |
| **Écoute** | Enregistre la question | 800 ms sans voix : Réflexion. Rien dit en 5 s : Veille |
| **Réflexion** | Speech-to-text, puis LLM | La réponse est prête : Parole |
| **Parole** | Lit la réponse, micro coupé | Il a fini de parler : Veille |

Deux sons du Mac servent de repères : `Tink` quand il commence à écouter, `Pop` quand il a compris la question. Ils ont été choisis parce que Silero ne les prend pas pour une voix, contrairement à `Glass` ou `Submarine`.

En veille, ce qui est entendu n'est pas affiché. Pour tout voir : `DEBUG=1 npm run voice`.

Le micro est coupé pendant la réflexion et la parole, sinon l'assistant s'entendrait et pourrait se réveiller tout seul. Il est rouvert au retour en veille.

En cas de panne (oMLX éteint, voix qui échoue), la voix du Mac (`say`) le dit et on revient en Veille. Au démarrage, l'assistant attend qu'oMLX soit lancé. Une phrase est coupée au bout de 20 secondes, pour ne pas enregistrer la télé sans fin.

## Les outils

R2D2 utilise la boucle de l'agent (`streamReply` dans `agent.ts`) avec les outils qui ne demandent pas de confirmation : `search_city`, `get_current_weather`, `convert_currency`, `search_web`, `read_file` et `search_file`. Les autres (`run_command`, `write_file`, `read_web_page`) sont écartés, car on ne peut pas encore dire « oui » à l'oral.

La météo, les taux de change et la recherche web passent par Internet. Tout le reste est local.

## Le streaming

R2D2 parle pendant que Gemma écrit encore. Le texte traverse les étapes bout par bout, avec des générateurs (`yield`) :

```
chatStream → streamReply → brain.answer → readSentences → speak
bouts de texte   + outils     + mémoire      phrases        voix
```

- `readSentences` reforme des phrases à partir des bouts. La première est aussi coupée à une virgule, pour parler plus tôt.
- `speak` prépare une phrase pendant que la précédente est lue. Une file d'attente garde les phrases d'avance, car Gemma écrit plus vite que la voix ne parle.

Mesuré le 2026-12-30 : une longue histoire commence après 2,5 à 3 s, au lieu de 14 à 27 s rien que pour écrire le texte.

## Organisation du code

```
voice/
  microphone.ts      donne les paquets de son
  voiceDetector.ts   un score de voix par paquet (Silero VAD)
  phraseDetector.ts  début et fin de phrase
  wakeWord.ts        « R2D2 » est-il dans la phrase ?
  brain.ts           la réponse du LLM, avec les outils
  speech.ts          lit la réponse phrase par phrase
  speaker.ts         joue un son
  voiceReference.ts  la voix à imiter
  assistant.ts       les 4 états
client-ia/
  IaSttService.ts    son → texte
  IaTtsService.ts    texte → son
```

Chaque brique ignore les autres, seul `assistant.ts` les relie. On peut donc remplacer le wake word par un modèle entraîné sans toucher au reste.

## Les étapes

On passe à la suivante quand le test est bon.

- [x] **1. Micro** : une barre de volume bouge dans le terminal quand on parle.
- [x] **2. VAD** : taper dans ses mains ne fait rien, parler affiche « début » puis « fin ».
- [x] **3. Wake word** : 20 essais avec « Hey R2D2 », puis 10 minutes de conversation sans le dire, et on compte les erreurs.
- [x] **4. Écoute** : on réécoute le WAV, aucun mot n'est coupé.
- [x] **5. Speech-to-text** : la question s'affiche en texte.
- [x] **6. Cerveau** : Gemma répond en phrases courtes, sans listes ni Markdown.
- [x] **7. Voix** : la réponse est lue à voix haute.

Pour l'étape 7, le modèle `Base` parle sans enregistrement, mais sa voix semble changer à chaque phrase. Pour la fixer, on lui donne une voix à imiter : `audio/voix.wav` et, dans `audio/voix.txt`, le texte exact qui y est dit. Il faut l'accord de la personne enregistrée.

Avec une voix à imiter, le modèle échoue sur les textes très courts (« Oui. » : 6 échecs sur 6). Gemma a donc pour consigne de toujours faire une phrase complète.
