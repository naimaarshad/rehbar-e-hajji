/**
 * aiClient — connects the backend to the project's own TRAINED AI model.
 *
 * The model is a pretrained language model (Qwen2.5-0.5B-Instruct) that we
 * fine-tuned on the Hajj/Umrah knowledge base (see the pilgrim-ai folder:
 * train.py). It is served by pilgrim-ai/model_server.py.
 *
 * How an answer is produced:
 *   1. botService finds the most relevant knowledge-base entries.
 *   2. This file sends them + the question to our fine-tuned model.
 *   3. The model writes the answer from them.
 *
 * Setting (optional, server/.env):   MODEL_URL=http://localhost:8000
 *
 * If the model server is not running, this returns null and botService
 * falls back to the best knowledge-base answer, so the chat never breaks.
 *
 * IMPORTANT: SYSTEM and buildUserMessage() must stay identical to
 * pilgrim-ai/prompt_format.py, because the model was trained on that format.
 */

const MODEL_URL = (process.env.MODEL_URL || "http://localhost:8000").replace(/\/$/, "");
const TIMEOUT_MS = 60000;

const SYSTEM =
  "You are Ask Pilgrim, an assistant for Hajj and Umrah. " +
  "Answer in the user's language, using the knowledge base excerpts. " +
  "If the excerpts do not contain the answer, say you do not have a verified answer " +
  "and advise asking a qualified scholar. " +
  "If the question is not about Hajj or Umrah, politely decline.";

function buildUserMessage(question, matchedContext) {
  const ctx = (matchedContext || [])
    .map((m, i) => `[${i + 1}] Q: ${m.question}\nA: ${m.answer}`)
    .join("\n\n");
  return `KNOWLEDGE BASE:\n${ctx || "(no matching entries)"}\n\nQUESTION: ${question}`;
}

/**
 * Ask our trained model to answer using the retrieved knowledge-base entries.
 * Returns the answer text, or null if the model server is unavailable.
 */
async function naturalizeAnswer({ temperature, question, matchedContext }) {
  if (typeof fetch !== "function") {
    console.error("[aiClient] global fetch missing — use Node 18 or newer.");
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(`${MODEL_URL}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        system: SYSTEM,
        user: buildUserMessage(question, matchedContext),
        temperature: typeof temperature === "number" ? Math.min(temperature, 0.5) : 0.3,
      }),
    });

    if (!res.ok) {
      console.error("[aiClient] model server error", res.status, (await res.text()).slice(0, 300));
      return null;
    }

    const data = await res.json();
    return data?.answer?.trim() || null;
  } catch (err) {
    const why = err.name === "AbortError" ? "timeout" : err.cause?.code || err.message;
    console.error(`[aiClient] trained model unavailable (${why}). Is model_server.py running? Using knowledge-base fallback.`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { naturalizeAnswer, SYSTEM, buildUserMessage };
