import OpenAI from 'openai';
const client = new OpenAI({
  baseURL: 'http://127.0.0.1:8000/v1',
  apiKey: 'local',
});

const response = await client.responses.create({
  model: 'qwen3-4B-instruct-2507-4bit',
  input: [
    {
      role: 'user',
      content: [
        {
          type: 'input_text',
          text: 'comment vas tu ?',
        },
      ],
    },
  ],
});

console.log(response.output_text);
