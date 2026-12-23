const hints: Record<number, string> = {
  401: 'invalid TAVILY_API_KEY',
  429: 'too many requests, try again later',
};

type TavilyReply = { ok: true; data: any } | { ok: false; error: string };

export async function callTavily(
  endpoint: 'search' | 'extract',
  body: Record<string, unknown>,
): Promise<TavilyReply> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) return { ok: false, error: 'TAVILY_API_KEY is missing from .env' };

  const res = await fetch(`https://api.tavily.com/${endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    const hint = hints[res.status];
    return {
      ok: false,
      error: `${endpoint} HTTP ${res.status}${hint ? ` (${hint})` : ''}`,
    };
  }
  return { ok: true, data: await res.json() };
}
