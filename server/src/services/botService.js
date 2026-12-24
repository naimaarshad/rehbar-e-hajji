/**
 * botService — Core business logic for the custom-trainable chatbot.
 *
 * This is the single service that both the admin training API and the
 * public chat API call.  It depends on:
 *   - KnowledgeEntry model  (the training data)
 *   - BotConfig model       (system prompt, thresholds, etc.)
 *   - ChatLog model         (conversation logging)
 *   - semanticSearch library (meaning-based + TF-IDF retrieval)
 *   - aiClient              (our fine-tuned model; returns null on failure)
 *
 * The key function is `answerQuestion()` which implements the retrieval-
 * (RAG) pipeline: retrieve → LLM answers from the retrieved entries (extractive
 * fallback if the AI is unavailable) → log → return.
 */

const KnowledgeEntry = require("../models/KnowledgeEntry");
const BotConfig = require("../models/BotConfig");
const ChatLog = require("../models/ChatLog");
const { hybridSearch } = require("../lib/semanticSearch");
const { naturalizeAnswer } = require("./aiClient");


// ── Men/women pairs ──
// Some entries come as a men + women pair ("What should men wear in ihram?" /
// "What should women wear in ihram?"). If the pilgrim did not say which one they
// are, the answer must cover both instead of silently picking one.
const GENDER_WORDS = /\b(men|man|male|brother|brothers|women|woman|female|lady|ladies|sister|sisters|girl|boy)\b/i;

function genderPairAnswer(question, hits) {
  if (GENDER_WORDS.test(question) || hits.length < 2) return null;
  const norm = (q) => String(q).toLowerCase().replace(/\b(women|woman|men|man)\b/g, "X").replace(/\s+/g, " ").trim();
  const isWomen = (q) => /\b(women|woman)\b/i.test(q);
  const isMen = (q) => /\b(men|man)\b/i.test(q);
  const top = hits[0].entry;
  if (!isWomen(top.question) && !isMen(top.question)) return null;
  const partner = hits.slice(1).find(
    (h) => norm(h.entry.question) === norm(top.question) && isWomen(h.entry.question) !== isWomen(top.question)
  );
  if (!partner) return null;
  const men = isMen(top.question) ? top : partner.entry;
  const women = isWomen(top.question) ? top : partner.entry;
  return `For men: ${men.answer}\n\nFor women: ${women.answer}`;
}

// ── CRUD for Knowledge Entries ──

/**
 * Create a single knowledge entry.
 * Validates that question and answer are present.
 *
 * @param {{ topic, question, answer, category, tags, createdBy }} data
 * @returns {Promise<Object>} The saved document
 */
async function trainEntry({ topic, question, answer, category, tags, createdBy }) {
  if (!question || !answer) {
    throw new Error("question and answer are required.");
  }

  return KnowledgeEntry.create({
    topic: topic || "",
    question: question.trim(),
    answer,
    category: category || "other",
    tags: tags || [],
    isActive: true,
    createdBy: createdBy || null,
  });
}

/**
 * Bulk-create knowledge entries.
 * Each entry must have at least question and answer.
 *
 * @param {Array<{ topic, question, answer, category, tags }>} entries
 * @returns {Promise<{ inserted: number, errors: Array<{ index, message }> }>}
 */
async function bulkTrain(entries) {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new Error("entries array is required with at least one item.");
  }

  const docs = [];
  const errors = [];

  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (!e.question || !e.answer) {
      errors.push({ index: i, message: "Missing required 'question' or 'answer'." });
      continue;
    }
    docs.push({
      topic: e.topic || "",
      question: e.question.trim(),
      answer: e.answer,
      category: e.category || "other",
      tags: e.tags || [],
      isActive: e.isActive !== undefined ? e.isActive : true,
      createdBy: e.createdBy || null,
    });
  }

  let inserted = 0;
  if (docs.length > 0) {
    const created = await KnowledgeEntry.insertMany(docs);
    inserted = created.length;
  }

  return { inserted, errors };
}

/**
 * Update a knowledge entry by ID.
 *
 * @param {string} id
 * @param {Object} updates - Fields to update (question, answer, topic, category, tags, isActive)
 * @returns {Promise<Object>} The updated document
 */
async function updateEntry(id, updates) {
  const entry = await KnowledgeEntry.findById(id);
  if (!entry) {
    throw new Error("Knowledge entry not found.");
  }

  const allowed = ["topic", "question", "answer", "category", "tags", "isActive"];
  for (const field of allowed) {
    if (updates[field] !== undefined) {
      entry[field] = field === "question" ? updates[field].trim() : updates[field];
    }
  }

  return entry.save();
}

/**
 * Delete a knowledge entry by ID.
 *
 * @param {string} id
 * @returns {Promise<Object>} The deleted document
 */
async function deleteEntry(id) {
  const entry = await KnowledgeEntry.findByIdAndDelete(id);
  if (!entry) {
    throw new Error("Knowledge entry not found.");
  }
  return entry;
}

/**
 * List knowledge entries with optional filters.
 *
 * @param {{ category?: string, search?: string, isActive?: boolean, page?: number, limit?: number }} opts
 * @returns {Promise<{ entries: Object[], total: number }>}
 */
async function listEntries(opts = {}) {
  const { category, search: searchText, isActive, page = 1, limit = 50 } = opts;
  const filter = {};

  if (category && ["ritual", "ihram", "dua", "logistics", "emergency", "other"].includes(category)) {
    filter.category = category;
  }
  if (isActive !== undefined) {
    filter.isActive = isActive;
  }

  let query = KnowledgeEntry.find(filter).sort({ createdAt: -1 });

  let countFilter = filter;

  if (searchText) {
    const textFilter = { $text: { $search: searchText } };
    query = KnowledgeEntry.find(
      { ...filter, ...textFilter },
      { score: { $meta: "textScore" } }
    ).sort({ score: { $meta: "textScore" } });
    countFilter = { ...filter, ...textFilter };
  }

  const skip = (page - 1) * limit;
  const [entries, total] = await Promise.all([
    query.skip(skip).limit(limit).lean(),
    KnowledgeEntry.countDocuments(countFilter),
  ]);

  return { entries, total };
}

// ── Config ──

/**
 * Get the singleton BotConfig document (creates default if none exists).
 *
 * @returns {Promise<Object>}
 */
async function getConfig() {
  return BotConfig.getSingleton();
}

/**
 * Update BotConfig fields.
 * Only updates the fields that are provided.
 *
 * @param {{ systemPrompt?, model?, temperature?, fallbackMessage?, matchThreshold? }} updates
 * @returns {Promise<Object>} The updated config
 */
async function updateConfig(updates) {
  const config = await BotConfig.getSingleton();
  const allowed = ["systemPrompt", "model", "temperature", "fallbackMessage", "matchThreshold"];

  for (const field of allowed) {
    if (updates[field] !== undefined) {
      config[field] = updates[field];
    }
  }

  await config.save();
  return config;
}

// ── Core Pipeline ──

/**
 * Answer a question using the AI (RAG) pipeline.
 *
 *   1. Load all active KnowledgeEntry documents + BotConfig.
 *   2. Retrieve the most relevant entries (TF-IDF + cosine similarity).
 *   3. Send the question + those entries to the LLM (aiClient), which
 *      understands the question and writes the answer from them.
 *        - strong matches (score >= matchThreshold) → mode "llm-grounded"
 *        - only weak/no matches → the LLM still answers, but only from
 *          well-established knowledge and its scope rules → mode "llm-general"
 *   4. If the AI is unavailable (no key / error / timeout):
 *        - strong match  → return the best entry verbatim → mode "extractive"
 *        - no match      → return the configured fallbackMessage
 *   5. Log the interaction in ChatLog and return.
 */
async function answerQuestion({ question, userId }) {
  // ── 1. Load active entries + config ──
  const [entries, config] = await Promise.all([
    KnowledgeEntry.find({ isActive: true }).select("topic question answer category tags").lean(),
    getConfig(),
  ]);

  // ── 2. Retrieval ──
  // Meaning-based + word-based search (falls back to word-based if the embedding model is off)
  const results = await hybridSearch(question, entries, 5);
  const threshold = config.matchThreshold ?? 0.12;
  const aboveThreshold = results.filter((r) => r.semantic !== undefined || r.score >= threshold);

  // Context for the AI: strong matches, otherwise the 3 closest weak ones
  const contextHits = (aboveThreshold.length > 0 ? aboveThreshold : results).slice(0, 3);
  const matchedContext = contextHits.map((r) => ({
    question: r.entry.question,
    answer: r.entry.answer,
  }));

  // Men/women pair and the pilgrim did not say which → answer for both
  const pairAnswer = genderPairAnswer(question, aboveThreshold.slice(0, 4));
  if (pairAnswer) {
    ChatLog.create({
      userId: userId && /^[a-f0-9]{24}$/i.test(String(userId)) ? userId : null,
      question,
      answer: pairAnswer,
      matchedIds: aboveThreshold.map((r) => r.entry._id),
      usedFallback: false,
    }).catch(() => {});
    return {
      answer: pairAnswer,
      matched: aboveThreshold.map((r) => ({ id: r.entry._id, question: r.entry.question, score: r.score })),
      usedFallback: false,
      mode: "llm-grounded",
    };
  }

  // ── 3. Ask the AI model ──
  const llmResult = await naturalizeAnswer({
    systemPrompt: config.systemPrompt,
    model: config.model,
    temperature: config.temperature,
    question,
    matchedContext,
  });

  let finalAnswer;
  let mode;
  let usedFallback = false;

  // The model says this when it thinks the entries do not answer the question
  const modelDeclined = llmResult !== null && /verified answer/i.test(llmResult);

  // A stored answer is only shown instead of the model's "no verified answer" when the
  // search match is very strong, so an unrelated entry is never presented as the answer.
  const STRONG_MATCH = 0.5;
  const top = aboveThreshold[0];
  const strongMatch =
    !!top && (top.semantic !== undefined ? top.semantic >= 0.6 || top.lexical >= STRONG_MATCH : top.score >= STRONG_MATCH);

  if (llmResult !== null && !(modelDeclined && strongMatch)) {
    finalAnswer = llmResult;
    mode = aboveThreshold.length > 0 ? "llm-grounded" : "llm-general";
    usedFallback = modelDeclined; // shows the "rephrase" hint when the model had no answer
  } else if (strongMatch || (llmResult === null && aboveThreshold.length > 0)) {
    // AI unavailable, OR the model declined although search found a strong match:
    // show the best knowledge-base answer instead.
    // ── 4a. AI unavailable → best knowledge-base answer verbatim ──
    finalAnswer = aboveThreshold[0].entry.answer;
    mode = "extractive";
  } else {
    // ── 4b. AI unavailable and nothing matched → configured fallback ──
    finalAnswer =
      config.fallbackMessage ||
      "I don't have a trained answer for that yet. Please try rephrasing your question.";
    mode = "fallback";
    usedFallback = true;
  }

  const matched = aboveThreshold.map((r) => ({
    id: r.entry._id,
    question: r.entry.question,
    score: r.score,
  }));

  // ── 5. Log (non-blocking) ──
  ChatLog.create({
    userId: userId && /^[a-f0-9]{24}$/i.test(String(userId)) ? userId : null,
    question,
    answer: finalAnswer,
    matchedIds: matched.map((m) => m.id),
    usedFallback,
  }).catch(() => {});

  return { answer: finalAnswer, matched, usedFallback, mode };
}

module.exports = {
  trainEntry,
  bulkTrain,
  updateEntry,
  deleteEntry,
  listEntries,
  getConfig,
  updateConfig,
  answerQuestion,
};