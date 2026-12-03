// One place that talks to the AI model, so the rest of the app doesn't care
// which provider writes the answers.
//
// Pick the provider in .env:
//   AI_PROVIDER=claude   -> Anthropic Claude (needs ANTHROPIC_API_KEY)
//   AI_PROVIDER=gemini   -> Google Gemini   (needs GOOGLE_API_KEY)
// and the model with AI_MODEL (e.g. claude-haiku-5-5 or gemini-2.5-flash).
//
// Messages use one simple shape for both providers:
//   [{ role: 'user' | 'assistant', content: 'text' }]
import { config } from './config.js';

// "effort" = how much the model thinks before answering.
// Claude has an effort setting; Gemini has a "thinking level". Same idea.
const GEMINI_THINKING = { low: 'LOW', medium: 'MEDIUM', high: 'HIGH' };
// Gemini counts thinking inside its output limit, so give it room on top of the answer.
const GEMINI_THINKING_ROOM = 4000;
// Busy servers (HTTP 429/503) are usually fine a little later. The free Gemini tier
// allows only ~15 requests a minute and says how long to wait ("retry in 53s").
const RETRIES = 3;
const MAX_WAIT_MS = 65_000;

export const providerName = () => (config.aiProvider === 'gemini' ? 'Gemini' : 'Claude');
export const keyName = () => (config.aiProvider === 'gemini' ? 'GOOGLE_API_KEY' : 'ANTHROPIC_API_KEY');

// Clients are created on first use, so modules can be imported (e.g. by tests) without a key.
let claudeClient = null;
let geminiClient = null;
async function claude() {
  if (!claudeClient) {
    const { default: Anthropic } = await import('@anthropic-ai/sdk');
    claudeClient = new Anthropic(); // reads ANTHROPIC_API_KEY from .env
  }
  return claudeClient;
}
async function gemini() {
  if (!geminiClient) {
    if (!process.env.GOOGLE_API_KEY) throw new Error('Could not resolve authentication method: GOOGLE_API_KEY is not set');
    const { GoogleGenAI } = await import('@google/genai');
    geminiClient = new GoogleGenAI({ apiKey: process.env.GOOGLE_API_KEY });
  }
  return geminiClient;
}

const busy = (err) => /\b(429|503|overloaded|high demand|UNAVAILABLE|RESOURCE_EXHAUSTED)\b/i.test(String(err?.message ?? err));
async function withRetry(fn) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= RETRIES || !busy(err)) throw err;
      // Wait as long as the server asks, else 2 s, 4 s, 6 s
      const asked = String(err?.message ?? '').match(/retry(?:Delay"?\s*:\s*"| in )(\d+(?:\.\d+)?)s/i);
      const waitMs = asked ? Math.min(MAX_WAIT_MS, Number(asked[1]) * 1000 + 1000) : 2000 * (attempt + 1);
      if (waitMs > 5000) console.warn(`  (rate limit: waiting ${Math.round(waitMs / 1000)} s, then retrying)`);
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
}

function geminiRequest({ system, messages, maxTokens, effort }) {
  return {
    model: config.aiModel,
    contents: messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user', // Gemini calls the assistant "model"
      parts: [{ text: m.content }],
    })),
    config: {
      systemInstruction: system,
      maxOutputTokens: maxTokens + GEMINI_THINKING_ROOM,
      thinkingConfig: { thinkingLevel: GEMINI_THINKING[effort] ?? 'LOW' },
    },
  };
}

const BLOCKED = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION']);

// Ask once and get the whole reply as text.
export async function complete({ system, messages, maxTokens = 1000, effort = 'low' }) {
  if (config.aiProvider === 'gemini') {
    const ai = await gemini();
    const res = await withRetry(() => ai.models.generateContent(geminiRequest({ system, messages, maxTokens, effort })));
    return (res.text ?? '').trim();
  }
  const client = await claude();
  const msg = await withRetry(() => client.beta.messages.create({
    model: config.aiModel,
    max_tokens: maxTokens,
    output_config: { effort },
    // If the main model declines a request, the API retries on a fallback model automatically.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system,
    messages,
  }));
  return msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
}

// Ask and receive the reply piece by piece: onText(piece) is called as words arrive.
// Returns { text, usage: { input, output }, refused }.
export async function streamText({ system, messages, maxTokens = 16000, effort = 'low', onText = () => {} }) {
  let text = '';

  if (config.aiProvider === 'gemini') {
    const ai = await gemini();
    // Retry only the connection: once words have been shown, a retry would repeat them.
    const stream = await withRetry(() => ai.models.generateContentStream(geminiRequest({ system, messages, maxTokens, effort })));
    let usage = {};
    let finish = null;
    for await (const chunk of stream) {
      const piece = chunk.text;
      if (piece) {
        text += piece;
        onText(piece);
      }
      if (chunk.usageMetadata) usage = chunk.usageMetadata;
      finish = chunk.candidates?.[0]?.finishReason ?? finish;
    }
    return {
      text,
      usage: { input: usage.promptTokenCount ?? null, output: usage.candidatesTokenCount ?? null },
      refused: BLOCKED.has(finish) || (!text && finish == null),
    };
  }

  const client = await claude();
  const stream = client.beta.messages.stream({
    model: config.aiModel,
    max_tokens: maxTokens,
    output_config: { effort },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system,
    messages,
  });
  for await (const event of stream) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      text += event.delta.text;
      onText(event.delta.text);
    }
  }
  const final = await stream.finalMessage();
  return {
    text,
    usage: { input: final.usage.input_tokens, output: final.usage.output_tokens },
    refused: final.stop_reason === 'refusal',
  };
}
