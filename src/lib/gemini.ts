import { File } from 'expo-file-system';
import { getSecret } from './secrets';

// Google Gemini, called with the user's own free key. The key's Flash models are tried in order (stable before
// preview, Lite first: it has the most free quota); one that refuses is skipped and the one that answered is kept.

const API = 'https://generativelanguage.googleapis.com/v1beta';
let candidates: string[] | null = null;
let model: string | null = null;

export type AiFailure = 'no-key' | 'bad-key' | 'busy' | 'offline' | 'failed';
export type AiResult = { ok: true; text: string } | { ok: false; reason: AiFailure };

export const AI_MESSAGES: Record<AiFailure, string> = {
  'no-key': 'Add your free Gemini key in Settings to use AI.',
  'bad-key': "The Gemini key in Settings doesn't work. Check it and try again.",
  busy: 'The AI is busy right now. Try again in a minute.',
  offline: "You're offline. AI needs an internet connection.",
  failed: "Couldn't get an answer from the AI right now. Try again later.",
};

async function request(url: string, init: RequestInit): Promise<Response> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 45000);
  try {
    return await fetch(url, { ...init, signal: stop.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function models(key: string): Promise<string[]> {
  const res = await request(`${API}/models?pageSize=1000`, { headers: { 'x-goog-api-key': key } });
  if (!res.ok) throw new Error(String(res.status));
  const { models: list = [] } = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
  const version = (n: string) => Number(n.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0);
  const score = (n: string) => (n.includes('preview') ? 0 : 1000) + (n.includes('lite') ? 100 : 0) + version(n) * 10 - (/-\d{3}$/.test(n) ? 1 : 0);
  return list
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''))
    .filter((n) => /^gemini-.*flash/.test(n) && !/image|tts|audio|live|thinking|exp|embed|robotics|computer/.test(n))
    .sort((x, y) => score(y) - score(x));
}

export async function askGemini(prompt: string, opts: { temperature: number; json?: boolean; photo?: string }): Promise<AiResult> {
  const key = await getSecret('gemini_key');
  if (!key) return { ok: false, reason: 'no-key' };
  try {
    const parts: unknown[] = [{ text: prompt }];
    if (opts.photo) parts.push({ inline_data: { mime_type: 'image/jpeg', data: await new File(opts.photo).base64() } });
    const body = JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature: opts.temperature, ...(opts.json ? { responseMimeType: 'application/json' } : {}) },
    });
    if (!candidates) candidates = await models(key);
    let status = 404;
    for (const m of [...new Set([model, ...candidates].filter((x): x is string => Boolean(x)))].slice(0, 5)) {
      const res = await request(`${API}/models/${m}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body,
      });
      if (res.ok) {
        const answer = (await res.json()) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
        const text = (answer.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('').trim();
        if (text) {
          model = m;
          return { ok: true, text };
        }
        status = 500;
        continue;
      }
      status = res.status;
      if (![404, 429, 500, 503].includes(status)) break;
    }
    return { ok: false, reason: reasonOf(status) };
  } catch (e) {
    const status = Number((e as Error)?.message);
    return { ok: false, reason: status ? reasonOf(status) : 'offline' };
  }
}

function reasonOf(status: number): AiFailure {
  if (status === 429 || status === 503) return 'busy';
  if ([400, 401, 403].includes(status)) {
    candidates = null;
    return 'bad-key';
  }
  return 'failed';
}

/** A changed key can have access to other models. */
export function forgetModels(): void {
  candidates = null;
  model = null;
}
