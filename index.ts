import OpenAI from 'openai';
import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from 'openai/resources/index.mjs';
const client = new OpenAI({
  baseURL: 'http://127.0.0.1:8000/v1',
  apiKey: 'local',
});

export enum ModelName {
  QWEN3_4B = 'Qwen3-4B-Instruct-2507-4bit',
  QWEN3_30B = 'Qwen3-30B-A3B-Instruct-2507-4bit',
}
export enum ToolsName {
  GET_CURRENT_WEATHER = 'get_current_weather',
}

const messages: ChatCompletionMessageParam[] = [
  {
    role: 'developer',
    content:
      'tu es un expert dans la traduction. Répond en coréen et en français',
  },
  {
    role: 'user',
    content: [
      {
        type: 'text',
        text: 'comment vas tu ?',
      },
    ],
  },
  {
    role: 'user',
    content: [
      {
        type: 'text',
        text: 'tu peux quand même m"aider pour trouvé la météo à Moutiers en Savoie ?',
      },
    ],
  },
];

const tools: ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: ToolsName.GET_CURRENT_WEATHER,
      description: 'Get the current weather in a given location',
      parameters: {
        type: 'object',
        properties: {
          location: {
            type: 'string',
            description: 'The city and state, e.g. San Francisco, CA',
          },
          unit: { type: 'string', enum: ['celsius', 'fahrenheit'] },
        },
        required: ['location'],
      },
    },
  },
];

const response = await client.chat.completions.create({
  model: ModelName.QWEN3_30B,
  messages: messages,
  tools: tools,
  tool_choice: 'auto',
  reasoning_effort: 'none',
});

response.choices.forEach((choice) => {
  messages.push(choice.message);
  choice.message.tool_calls?.forEach((tool) => {
    let result: unknown;
    if (tool.type == 'function') {
      try {
        const params = JSON.parse(tool.function.arguments);
        switch (tool.function.name) {
          case ToolsName.GET_CURRENT_WEATHER:
            result = getCurrentWeather(params);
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
      console.log(JSON.stringify(messages));
    }
  });
});

const finalResponse = await client.chat.completions.create({
  model: ModelName.QWEN3_30B,
  messages,
  tools,
});
finalResponse.choices.forEach((choice) => {
  console.log(choice.message);
});

function getCurrentWeather(params: { location: string; unit?: string }) {
  return {
    location: params.location,
    temperature: -2,
    unit: params.unit ?? 'celsius',
  };
}
