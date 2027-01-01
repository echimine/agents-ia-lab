# agents-ia-lab

Labo perso pour apprendre comment fonctionnent les agents IA, en les construisant soi-même brique par brique plutôt qu'en empilant des frameworks.

Le principe : chaque étape s'appuie sur la précédente. On commence par une boucle d'agent minimale, puis on ajoute les outils, la mémoire, les déclencheurs et enfin la coordination de plusieurs agents.

## Assistant vocal

On dit « Hey R2D2 », on pose une question, il répond à voix haute. Les modèles tournent en local sur le Mac, et il utilise une partie des outils de l'agent (météo, monnaies, recherche web, lecture de fichiers).

- Micro : SoX
- Détection de voix : Silero VAD
- Speech-to-text : Qwen3-ASR-1.7B
- LLM : Gemma 4 26B
- Text-to-speech : Qwen3-TTS-1.7B

Il faut un Mac, SoX (`brew install sox`) et les trois modèles Qwen et Gemma dans oMLX, puis `npm run voice`. Détails dans [docs/assistant-vocal.md](docs/assistant-vocal.md).

## Lancer l'agent

Il faut Node.js 24 et un serveur compatible OpenAI sur `http://127.0.0.1:8000` (ici oMLX).

```bash
npm install
npm run dev     # discuter avec l'agent, « exit » pour quitter
npm run voice   # parler avec « Hey R2D2 »
npm run build   # vérifier les types
npm test        # lancer les tests, sans modèle
```

La recherche web demande une clé [Tavily](https://tavily.com) dans un fichier `.env` : `TAVILY_API_KEY=...`

| Dossier | Contenu |
|---|---|
| `index.ts`, `agent.ts` | La conversation dans le terminal, et la boucle d'agent |
| `client-ia/` | L'interface `IaLlmService` et ses implémentations (`providers/`) |
| `tools/` | Un fichier par outil |
| `voice/` | L'assistant vocal « Hey R2D2 » |
| `bench/` | Comparatif de modèles : `npm run bench -- QWEN4_35B 1-fix-bug high` (macOS), le dernier mot règle la réflexion (`none` par défaut) |
| `tests/` | Les tests |

---

## 1. Mini agent from scratch (sans framework)

**Objectif :** comprendre le « harness », la couche autour du modèle qui fait vraiment le travail.

- Une boucle : `message → modèle → appel d'outil (ou non) → continuer ou s'arrêter`
- 9 outils : lire, écrire et fouiller un fichier, exécuter une commande, chercher sur le web, lire une page, trouver une ville, météo, convertir des monnaies
- Validation des arguments avant d'exécuter un outil
- Condition d'arrêt + limite de tours / de tokens (sinon l'agent peut répéter une erreur en boucle)
- Gestion des erreurs d'outils renvoyées au modèle

**Stack :** TypeScript + SDK OpenAI, avec un modèle local (Qwen4-35B-A3B, avec réflexion) servi par oMLX.

**Ce que ça apprend :** la boucle agentique, le tool calling, le contrôle des coûts.

---

## 2. Serveur MCP pour une de mes apps

**Objectif :** voir le tool calling « de l'autre côté » : c'est moi qui expose des outils à un agent.

- Exposer une app existante via MCP (ex. Supabase du VPS, ou les articles d'echimine.fr)
- Outils en lecture d'abord, puis en écriture avec garde-fous
- Brancher le serveur sur Claude Code / Claude Desktop et le tester

**Ce que ça apprend :** le protocole MCP, la conception d'outils clairs pour un modèle, les permissions.

---

## 3. Agent avec mémoire et déclencheur, sur le VPS

**Objectif :** passer d'un agent qu'on lance à la main à un agent qui tourne tout seul.

- Déclenchement via n8n (cron chaque matin ou webhook)
- Mémoire persistante dans Supabase (Postgres + pgvector)
- Cas d'usage : veille quotidienne sur les nouveaux repos GitHub d'agents IA, résumés et filtrés selon mes centres d'intérêt, envoyés par mail ou Telegram
- Déployé sur le VPS (Docker)

**Ce que ça apprend :** la mémoire long terme, la planification, l'intégration dans une infra réelle.

---

## 4. Multi-agents : orchestrateur + sous-agents

**Objectif :** comprendre pourquoi « un agent qui fait tout se trompe partout ».

- Un agent orchestrateur qui découpe la tâche et délègue
- 2–3 sous-agents spécialisés, chacun avec son contexte et ses outils limités
- Passage de relais et synthèse des résultats

**Ce que ça apprend :** la gestion du contexte, la délégation, les limites des systèmes multi-agents.

---

## Ressources

- [AI Agents for Beginners](https://github.com/microsoft/ai-agents-for-beginners) (Microsoft)
- [MCP for Beginners](https://github.com/microsoft/mcp-for-beginners) (Microsoft)
- [Anthropic Skills](https://github.com/anthropics/skills)
- [Documentation Claude : tool use](https://docs.claude.com/en/docs/agents-and-tools/tool-use/overview)
- [Model Context Protocol](https://modelcontextprotocol.io)

## Avancement

- [x] 1. Mini agent from scratch
- [x] Assistant vocal « Hey R2D2 »
- [ ] 2. Serveur MCP
- [ ] 3. Agent avec mémoire et déclencheur
- [ ] 4. Multi-agents
