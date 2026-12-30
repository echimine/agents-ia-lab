import type OpenAI from 'openai';
import type {
  ChatCompletionChunk,
  ChatCompletionMessageParam,
  ReasoningEffort,
} from 'openai/resources/index.mjs';
import {
  InvalidToolCallError,
  type IaLlmService,
  type LlmMessage,
  type LlmReply,
  type LlmTool,
} from '../IaLlmService.js';

// longueur maximale d'une réponse : arrête un modèle qui se répète sans fin
const maxReplyTokens = 8_192;

// adapter : traduit nos types vers l'API OpenAI, et sa réponse vers nos types.
// Marche avec tout serveur compatible OpenAI (oMLX, OpenAI...)
export class OpenAiLlmService implements IaLlmService {
  constructor(
    private readonly client: OpenAI,
    private readonly model: string,
    private readonly reasoningEffort: ReasoningEffort = 'none',
  ) {}

  async chat(messages: LlmMessage[], tools: LlmTool[] = []): Promise<LlmReply> {
    const response = await this.client.chat.completions.create(
      this.buildRequest(messages, tools),
    );

    // oMLX peut répondre « 200 OK » avec une erreur à la place de la réponse
    const { error } = response as {
      error?: { message?: string; code?: string };
    };
    if (error?.code === 'invalid_tool_call')
      throw new InvalidToolCallError(error.message);
    if (error) throw new Error(error.message ?? 'unknown server error');

    const choice = response.choices[0];
    const message = choice?.message;
    // champ ajouté par oMLX, absent des types d'OpenAI
    const reasoning = (
      message as { reasoning_content?: string | null } | undefined
    )?.reasoning_content;
    return {
      text: message?.content ?? '',
      ...(reasoning ? { reasoning } : {}),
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
      truncated: choice?.finish_reason === 'length',
    };
  }

  // comme chat, mais donne le texte au fur et à mesure (yield),
  // puis la réponse complète à la fin (return)
  async *chatStream(
    messages: LlmMessage[],
    tools: LlmTool[] = [],
  ): AsyncGenerator<string, LlmReply> {
    const reply: LlmReply = {
      text: '',
      toolCalls: [],
      tokens: 0,
      truncated: false,
    };

    try {
      const stream = await this.client.chat.completions.create({
        ...this.buildRequest(messages, tools),
        stream: true,
        stream_options: { include_usage: true }, // le nombre de tokens, à la fin
      });

      for await (const chunk of stream) {
        addToReply(reply, chunk);
        const text = chunk.choices[0]?.delta.content;
        if (text) {
          reply.text += text;
          yield text;
        }
      }
    } catch (error) {
      if ((error as { code?: string }).code === 'invalid_tool_call')
        throw new InvalidToolCallError(String(error));
      throw error;
    }

    return reply;
  }

  // la même demande, avec ou sans streaming
  private buildRequest(messages: LlmMessage[], tools: LlmTool[]) {
    return {
      model: this.model,
      messages: messages.map(toOpenAiMessage),
      reasoning_effort: this.reasoningEffort,
      max_tokens: maxReplyTokens,
      ...(tools.length
        ? {
            tools: tools.map(({ name, description, parameters }) => ({
              type: 'function' as const,
              function: { name, description, parameters },
            })),
            tool_choice: 'auto' as const,
          }
        : {}),
    };
  }
}

// range dans reply tout ce qui n'est pas du texte : outils, réflexion, tokens
function addToReply(reply: LlmReply, chunk: ChatCompletionChunk): void {
  if (chunk.usage) reply.tokens = chunk.usage.total_tokens;

  const choice = chunk.choices[0];
  if (!choice) return; // le dernier morceau ne contient que les tokens
  if (choice.finish_reason === 'length') reply.truncated = true;

  // champ ajouté par oMLX, absent des types d'OpenAI
  const { reasoning_content: reasoning } = choice.delta as {
    reasoning_content?: string | null;
  };
  if (reasoning) reply.reasoning = (reply.reasoning ?? '') + reasoning;

  // un appel d'outil peut arriver en plusieurs morceaux, reliés par leur index
  for (const part of choice.delta.tool_calls ?? []) {
    const call = (reply.toolCalls[part.index] ??= {
      id: '',
      name: '',
      arguments: '',
    });
    if (part.id) call.id = part.id;
    if (part.function?.name) call.name = part.function.name;
    call.arguments += part.function?.arguments ?? '';
  }
}

function toOpenAiMessage(message: LlmMessage): ChatCompletionMessageParam {
  if (message.role === 'tool')
    return {
      role: 'tool',
      tool_call_id: message.toolCallId,
      content: message.content,
    };

  const reasoning =
    message.role === 'assistant' && message.reasoning
      ? { reasoning_content: message.reasoning }
      : {};

  if (message.role === 'assistant' && message.toolCalls?.length)
    return {
      role: 'assistant',
      content: message.content || null,
      ...reasoning,
      tool_calls: message.toolCalls.map((call) => ({
        id: call.id,
        type: 'function',
        function: { name: call.name, arguments: call.arguments },
      })),
    };

  return { role: message.role, content: message.content, ...reasoning };
}
