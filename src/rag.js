// STEP 5 of RAG: GENERATE — give Claude the retrieved chunks and the question.
//
// Claude only sees the chunks we found, so it answers from YOUR documents,
// and we ask it to cite the chunk ids it used.
import Anthropic from '@anthropic-ai/sdk';
import { config } from './config.js';
import { search } from './vector-store.js';

const client = new Anthropic(); // reads ANTHROPIC_API_KEY from .env

const SYSTEM_PROMPT = `You are TestDocs GPT, an assistant for a software QA team.
Answer questions using ONLY the document excerpts provided inside <documents>.
Rules:
- Cite the excerpts you used inline, like [SRS-ecommerce.md#3].
- If the excerpts do not contain the answer, say so plainly and suggest which kind of document might have it. Do not invent requirements, test cases or bug ids.
- When listing test cases or bugs, use their ids exactly as written.
- Keep answers short and practical; use bullet points or tables when that helps a tester.`;

function buildPrompt(question, chunks) {
  const docs = chunks
    .map((c) => `<document id="${c.id}">\n${c.text}\n</document>`)
    .join('\n');
  return `<documents>\n${docs}\n</documents>\n\nQuestion: ${question}`;
}

// Streams the answer. onText(textPiece) is called as Claude writes.
// Returns { answer, sources }.
export async function ask(question, onText = () => {}) {
  const sources = await search(question);

  const stream = client.beta.messages.stream({
    model: config.claudeModel,
    max_tokens: 16000,
    output_config: { effort: 'low' }, // simple Q&A over given text: low effort is fast and cheap
    // If the main model declines a request, the API retries on a fallback model automatically.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: buildPrompt(question, sources) }],
  });

  let answer = '';
  for await (const event of stream) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      answer += event.delta.text;
      onText(event.delta.text);
    }
  }

  const final = await stream.finalMessage();
  if (final.stop_reason === 'refusal') {
    const msg = '\n[Claude declined to answer this question.]';
    answer += msg;
    onText(msg);
  }

  return {
    answer,
    sources: sources.map((s) => ({ id: s.id, source: s.source, score: Number(s.score.toFixed(3)), text: s.text })),
  };
}
