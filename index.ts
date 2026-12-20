import OpenAI from 'openai';
import type {
  ChatCompletion,
  ChatCompletionMessage,
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from 'openai/resources/index.mjs';
import * as readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const client = new OpenAI({
  baseURL: 'http://127.0.0.1:8000/v1',
  apiKey: 'local',
});

const rl = readline.createInterface({ input, output });

export enum ModelName {
  QWEN3_4B = 'Qwen3-4B-Instruct-2507-4bit',
  QWEN3_30B = 'Qwen3-30B-A3B-Instruct-2507-4bit',
}
export enum ToolsName {
  GET_CURRENT_WEATHER = 'get_current_weather',
  SEARCH_CITY = 'search_city',
}

const messages: ChatCompletionMessageParam[] = [
  {
    role: 'developer',
    content: 'tu es un assistant qui répond en français',
  },
];

const tools: ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: ToolsName.SEARCH_CITY,
      description:
        'Cherche une ville par son nom et renvoie les correspondances avec leurs coordonnées. ' +
        'À appeler AVANT get_current_weather. Si plusieurs villes correspondent, choisis grâce à la région/département.',
      parameters: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            description: 'Nom de la ville seul, ex. "Moutiers"',
          },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: ToolsName.GET_CURRENT_WEATHER,
      description:
        'Météo actuelle à des coordonnées GPS (obtenues via search_city).',
      parameters: {
        type: 'object',
        properties: {
          latitude: { type: 'number' },
          longitude: { type: 'number' },
          unit: { type: 'string', enum: ['celsius', 'fahrenheit'] },
        },
        required: ['latitude', 'longitude'],
      },
    },
  },
];

async function getCurrentWeather(params: {
  latitude: number;
  longitude: number;
  unit?: string;
}) {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', String(params.latitude));
  url.searchParams.set('longitude', String(params.longitude));
  url.searchParams.set(
    'current',
    'temperature_2m,apparent_temperature,weather_code,wind_speed_10m',
  );
  url.searchParams.set('timezone', 'auto');
  if (params.unit === 'fahrenheit')
    url.searchParams.set('temperature_unit', 'fahrenheit');

  const res = await fetch(url);
  if (!res.ok) return { error: `météo HTTP ${res.status}` };
  const data = await res.json();
  return { current: data.current, units: data.current_units };
}

async function searchCity(params: { name: string }) {
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.searchParams.set('name', params.name);
  url.searchParams.set('count', '5');
  url.searchParams.set('language', 'fr');

  const res = await fetch(url);
  if (!res.ok) return { error: `geocoding HTTP ${res.status}` };
  const data = await res.json();

  if (!data.results?.length)
    return { error: `aucune ville trouvée pour "${params.name}"` };

  return data.results.map((r: any) => ({
    name: r.name,
    region: r.admin1,
    departement: r.admin2,
    country: r.country_code,
    latitude: r.latitude,
    longitude: r.longitude,
  }));
}

const accueil = "Bonjour ! Comment je peux t'aider ?";
console.log(accueil);
messages.push({ role: 'assistant', content: accueil });

while (true) {
  const texte = await rl.question('');
  if (texte.trim() === 'exit') break;

  messages.push({
    role: 'user',
    content: [
      {
        type: 'text',
        text: `${texte}`,
      },
    ],
  });

  const response: ChatCompletion = await client.chat.completions.create({
    model: ModelName.QWEN3_30B,
    messages: messages,
    tools: tools,
    tool_choice: 'auto',
    reasoning_effort: 'none',
  });

  let message = response.choices[0]?.message;
  if (!message) {
    break;
  }
  messages.push(message);

  // tant que le modèle demande des outils, on les exécute et on le rappelle
  while (message.tool_calls?.length) {
    for (let tool of message.tool_calls) {
      let result: unknown;
      if (tool.type == 'function') {
        try {
          const params = JSON.parse(tool.function.arguments);
          switch (tool.function.name) {
            case ToolsName.GET_CURRENT_WEATHER:
              result = await getCurrentWeather(params);
              break;
            case ToolsName.SEARCH_CITY:
              result = await searchCity(params);
              break;
            default:
              result = { error: `outil inconnu : ${tool.function.name}` };
              break;
          }
        } catch (e) {
          result = { error: `arguments invalides : ${String(e)}` };
        }
        messages.push({
          role: 'tool',
          tool_call_id: tool.id,
          content: JSON.stringify(result),
        });
      }
    }

    // tous les outils ont tourné : on rappelle le modèle avec leurs résultats
    const finalResponse = await client.chat.completions.create({
      model: ModelName.QWEN3_30B,
      messages,
      tools,
    });

    const nextMessage = finalResponse.choices[0]?.message;
    if (!nextMessage) {
      break;
    }
    message = nextMessage;
    messages.push(message);
  }

  // plus d'outil demandé : le modèle a répondu avec du texte
  process.stdout.write('\n');
  process.stdout.write(`${message.content}`);
  process.stdout.write('\n');
}

rl.close();
