/**
 * semanticSearch — meaning-based retrieval (hybrid with the word-based search).
 *
 * Problem it solves: word search (TF-IDF) only matches shared words. "Can women
 * travel alone for umrah" shares no useful word with "Do women need a mahram?".
 *
 * How it works:
 *   - A small embedding model (served by pilgrim-ai/model_server.py at /embed)
 *     turns every knowledge-base entry (its question, and the start of its
 *     answer) into a vector of numbers. Similar MEANING => similar vector.
 *   - The pilgrim's question is turned into a vector too.
 *   - semantic score = cosine similarity to the closest of the two entry vectors.
 *   - final score    = 0.6 * semantic + 0.4 * word-search score.
 *
 * Entry vectors are computed once and cached in memory (re-computed only when an
 * entry's text changes). If the embedding model is unavailable, this silently
 * falls back to the word-based search, so the chat never breaks.
 */
const crypto = require("crypto");
const { search } = require("./textSearch");

const MODEL_URL = (process.env.MODEL_URL || "http://localhost:8000").replace(/\/$/, "");

const W_SEM = 0.6;
const W_LEX = 0.4;
const SEM_MIN = 0.35; // a purely semantic match must be at least this similar
const LEX_MIN = 0.12; // a purely word-based match must be at least this strong
const ANSWER_CHARS = 300;
const INDEX_WAIT_MS = 25000; // first request after start-up waits this long for the index

const cache = new Map(); // entry id -> { hash, q: number[], a: number[] }
let buildPromise = null;
let unavailableUntil = 0;

async function embed(texts, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${MODEL_URL}/embed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({ texts }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data.vectors) && data.vectors.length === texts.length ? data.vectors : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const qText = (e) => [e.question, e.topic, (e.tags || []).join(" ")].filter(Boolean).join(". ");
const aText = (e) => `${e.question}. ${String(e.answer || "").slice(0, ANSWER_CHARS)}`;
const hashOf = (e) => crypto.createHash("md5").update(qText(e) + "|" + aText(e)).digest("hex");
const idOf = (e) => String(e._id ?? e.question);

/** Computes vectors for entries that are new or changed. Resolves true when all are ready. */
async function buildIndex(entries) {
  const missing = entries.filter((e) => cache.get(idOf(e))?.hash !== hashOf(e));
  const BATCH = 32;
  for (let i = 0; i < missing.length; i += BATCH) {
    const part = missing.slice(i, i + BATCH);
    const vecs = await embed([...part.map(qText), ...part.map(aText)], 120000);
    if (!vecs) return false;
    part.forEach((e, k) => cache.set(idOf(e), { hash: hashOf(e), q: vecs[k], a: vecs[part.length + k] }));
  }
  return true;
}

async function ensureIndex(entries) {
  if (Date.now() < unavailableUntil) return false;
  if (!buildPromise) {
    buildPromise = buildIndex(entries)
      .catch(() => false)
      .then((ok) => {
        buildPromise = null;
        if (!ok) unavailableUntil = Date.now() + 30000; // do not hammer a server that is down
        return ok;
      });
  }
  const timeout = new Promise((resolve) => setTimeout(() => resolve(false), INDEX_WAIT_MS));
  return Promise.race([buildPromise, timeout]);
}

const dot = (a, b) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};

/**
 * @returns {Promise<Array<{entry, score, semantic?, lexical?}>>}
 * Results from the meaning-based search carry `semantic` and `lexical`;
 * results from the fallback word-based search do not.
 */
async function hybridSearch(question, entries, topK = 5) {
  const lexicalAll = search(question, entries, entries.length);
  const lexicalFallback = () => lexicalAll.slice(0, topK);

  if (!(await ensureIndex(entries))) return lexicalFallback();
  const qv = await embed([question], 10000);
  if (!qv) return lexicalFallback();

  const lexMap = new Map(lexicalAll.map((r) => [idOf(r.entry), r.score]));
  const scored = [];
  for (const entry of entries) {
    const v = cache.get(idOf(entry));
    if (!v) continue;
    const semantic = Math.max(dot(qv[0], v.q), 0.85 * dot(qv[0], v.a));
    const lexical = lexMap.get(idOf(entry)) || 0;
    if (semantic < SEM_MIN && lexical < LEX_MIN) continue;
    scored.push({
      entry,
      semantic: Math.round(semantic * 10000) / 10000,
      lexical,
      score: Math.round((W_SEM * semantic + W_LEX * lexical) * 10000) / 10000,
    });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK);
}

module.exports = { hybridSearch };