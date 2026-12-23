import OpenAI from 'openai';
import type {
  ChatCompletionMessageParam,
  ChatCompletionMessageToolCall,
  ChatCompletionTool,
} from 'openai/resources/index.mjs';
import * as readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { readFile } from './readFile.js';
import { validateArgs } from './validateArgs.js';

const client = new OpenAI({
  baseURL: 'http://127.0.0.1:8000/v1',
  apiKey: 'local',
});

// garde-fous, comptés pour chaque message de l'utilisateur
const maxTurns = 5; // nombre de séries d'appels d'outils
const maxTokens = 20_000; // total consommé (entrée + sortie), vérifié entre deux appels

const rl = readline.createInterface({ input, output });

export enum ModelName {
  QWEN3_4B = 'Qwen3-4B-Instruct-2507-4bit',
  QWEN3_30B = 'Qwen3-30B-A3B-Instruct-2507-4bit',
}
export enum ToolsName {
  GET_CURRENT_WEATHER = 'get_current_weather',
  SEARCH_CITY = 'search_city',
  READ_FILE = 'read_file',
}

const messages: ChatCompletionMessageParam[] = [
  {
    role: 'developer',
    content: 'You are an assistant that always answers in French.',
  },
];

const tools: ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: ToolsName.SEARCH_CITY,
      description:
        'Search for a city by name and return the matches with their coordinates. ' +
        'Call this BEFORE get_current_weather. If several cities match, pick one using the region/department.',
      parameters: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            description: 'City name only, e.g. "Moutiers"',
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
        'Current weather at GPS coordinates (obtained via search_city).',
      parameters: {
        type: 'object',
        properties: {
          latitude: { type: 'number', minimum: -90, maximum: 90 },
          longitude: { type: 'number', minimum: -180, maximum: 180 },
          unit: { type: 'string', enum: ['celsius', 'fahrenheit'] },
        },
        required: ['latitude', 'longitude'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: ToolsName.READ_FILE,
      description:
        'Read a text file of the current project. Long files are returned in parts: ' +
        'if next_start_line is present, call again with start_line set to it to read more.',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'Path relative to the project folder, e.g. "README.md"',
          },
          start_line: {
            type: 'integer',
            minimum: 1,
            description: 'First line to read (default: 1)',
          },
        },
        required: ['path'],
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
  if (!res.ok) return { error: `weather HTTP ${res.status}` };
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
    return { error: `no city found for "${params.name}"` };

  return data.results.map((r: any) => ({
    name: r.name,
    region: r.admin1,
    department: r.admin2,
    country: r.country_code,
    latitude: r.latitude,
    longitude: r.longitude,
  }));
}

async function executeTool(
  tool: ChatCompletionMessageToolCall,
): Promise<unknown> {
  if (tool.type !== 'function')
    return { error: `unsupported tool type: ${tool.type}` };

  const definition = tools.find(
    (t) => t.type === 'function' && t.function.name === tool.function.name,
  );
  if (definition?.type !== 'function')
    return { error: `unknown tool: ${tool.function.name}` };

  let params: any;
  try {
    params = JSON.parse(tool.function.arguments);
  } catch (e) {
    return { error: `invalid arguments: ${String(e)}` };
  }

  const errors = validateArgs(definition.function.parameters, params);
  if (errors.length)
    return { error: `invalid arguments: ${errors.join('; ')}` };

  try {
    switch (tool.function.name) {
      case ToolsName.GET_CURRENT_WEATHER:
        return await getCurrentWeather(params);
      case ToolsName.SEARCH_CITY:
        return await searchCity(params);
      case ToolsName.READ_FILE:
        return await readFile(params);
      default:
        return { error: `tool not implemented: ${tool.function.name}` };
    }
  } catch (e) {
    return { error: `tool ${tool.function.name} failed: ${String(e)}` };
  }
}

// envoyée seulement au dernier tour, jamais gardée dans l'historique :
// sans elle, le modèle invente les données qu'il n'a pas pu récupérer
const limitInstruction: ChatCompletionMessageParam = {
  role: 'system',
  content:
    'Tool call limit reached: you can no longer use any tools. ' +
    'Answer only with the information already obtained. If some is missing, ' +
    'clearly say that you could not retrieve it. Never make up data.',
};

// message → modèle → outils → modèle → ... jusqu'à une réponse en texte
async function generateReply(): Promise<string> {
  let tokens = 0;

  for (let turns = 0; ; turns++) {
    // limite atteinte : on ne propose plus d'outils, le modèle doit conclure
    const isLastTurn = turns >= maxTurns || tokens >= maxTokens;

    const response = await client.chat.completions.create({
      model: ModelName.QWEN3_30B,
      messages: isLastTurn ? [...messages, limitInstruction] : messages,
      reasoning_effort: 'none',
      ...(isLastTurn ? {} : { tools, tool_choice: 'auto' as const }),
    });
    tokens += response.usage?.total_tokens ?? 0;

    const message = response.choices[0]?.message;

    if (message?.tool_calls?.length && !isLastTurn) {
      messages.push(message);
      for (const tool of message.tool_calls) {
        messages.push({
          role: 'tool',
          tool_call_id: tool.id,
          content: JSON.stringify(await executeTool(tool)),
        });
      }
      continue;
    }

    // on n'ajoute que le texte : un appel d'outil sans résultat
    // rendrait l'historique invalide
    const reply =
      message?.content ||
      (isLastTurn
        ? '(limit reached: the agent stopped without an answer)'
        : '(the model returned an empty answer)');
    messages.push({ role: 'assistant', content: reply });
    return reply;
  }
}

const greeting = 'Hi! How can I help you?';
console.log(greeting);
messages.push({ role: 'assistant', content: greeting });

while (true) {
  const userInput = await rl.question('');
  if (userInput.trim() === 'exit') break;

  const historyLength = messages.length;
  messages.push({ role: 'user', content: userInput });

  try {
    console.log(`\n${await generateReply()}`);
  } catch (e) {
    // modèle injoignable : on retire l'échange raté pour garder un historique propre
    messages.length = historyLength;
    console.error(`\nError while calling the model: ${String(e)}`);
  }
}

rl.close();
