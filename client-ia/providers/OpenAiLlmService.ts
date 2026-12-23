import type OpenAI from 'openai';
import type { ChatCompletionMessageParam } from 'openai/resources/index.mjs';
import type {
  IaLlmService,
  LlmMessage,
  LlmReply,
  LlmTool,
} from '../IaLlmService.js';

// adapter : traduit nos types vers l'API OpenAI, et sa réponse vers nos types.
// Marche avec tout serveur compatible OpenAI (oMLX, OpenAI...)
export class OpenAiLlmService implements IaLlmService {
  constructor(
    private readonly client: OpenAI,
    private readonly model: string,
  ) {}

  async chat(messages: LlmMessage[], tools: LlmTool[] = []): Promise<LlmReply> {
    const response = await this.client.chat.completions.create({
      model: this.model,
      messages: messages.map(toOpenAiMessage),
      reasoning_effort: 'none',
      ...(tools.length
        ? {
            tools: tools.map(({ name, description, parameters }) => ({
              type: 'function' as const,
              function: { name, description, parameters },
            })),
            tool_choice: 'auto' as const,
          }
        : {}),
    });

    const message = response.choices[0]?.message;
    return {
      text: message?.content ?? '',
      toolCalls: (message?.tool_calls ?? []).flatMap((call) =>
        call.type === 'function'
          ? [
              {
                id: call.id,
                name: call.function.name,
                arguments: call.function.arguments,
              },
            ]
          : [],
      ),
      tokens: response.usage?.total_tokens ?? 0,
    };
  }
}

function toOpenAiMessage(message: LlmMessage): ChatCompletionMessageParam {
  if (message.role === 'tool')
    return {
      role: 'tool',
      tool_call_id: message.toolCallId,
      content: message.content,
    };

  if (message.role === 'assistant' && message.toolCalls?.length)
    return {
      role: 'assistant',
      content: message.content || null,
      tool_calls: message.toolCalls.map((call) => ({
        id: call.id,
        type: 'function',
        function: { name: call.name, arguments: call.arguments },
      })),
    };

  return { role: message.role, content: message.content };
}
