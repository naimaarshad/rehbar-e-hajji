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
const { tokenize, expansionsOf } = require("../lib/textSearch");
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



// ── Unknown-word check ──
// "What is the meaning of laaraib" matched the Talbiyah entry only because of the word
// "meaning". When most of the meaningful words in a question do not exist anywhere in the
// knowledge base (and are not close misspellings of words that do), the question is about
// something we have no entry for, so no entry should be used as its answer.
const NO_ANSWER_TEXT =
  "I don't have a verified answer for that in my knowledge base. " +
  "Please ask a qualified scholar, or check the Ritual Guide in this app.";

function editDistanceAtMost2(a, b) {
  if (Math.abs(a.length - b.length) > 2) return false;
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length] <= 2;
}

function isUnrelated(question, entries, topResult) {
  const tokens = tokenize(question);
  const content = tokens.filter((t) => t.length >= 3);
  if (content.length === 0) return false;
  const vocab = new Set();
  for (const e of entries) {
    for (const t of tokenize(`${e.question} ${e.answer} ${e.topic || ""} ${(e.tags || []).join(" ")}`)) vocab.add(t);
  }
  const unknown = tokens.filter(
    (t) => t.length >= 5 && !vocab.has(t) && expansionsOf(t).length === 0 && ![...vocab].some((v) => v.length >= 4 && editDistanceAtMost2(t, v))
  );
  if (unknown.length === 0 || unknown.length / content.length < 0.5) return false;
  // a really strong match for the other words wins
  const strong = topResult && ((topResult.lexical ?? topResult.score) >= 0.8 || (topResult.semantic ?? 0) >= 0.75);
  return !strong;
}



// ── Inappropriate language and unsupported languages ──
// Handled first, before any search or AI call, with a short professional reply.
const MSG_PROFANITY =
  "Please keep the conversation respectful. I'm here to help with questions about Hajj and Umrah, " +
  "and I'm not able to respond to inappropriate language.";
const MSG_LANGUAGE =
  "I can currently understand questions written in English only. " +
  "Please type your question about Hajj or Umrah in English.";

// Abusive words only (English and common Roman-Urdu/Hindi). Words that can appear in a genuine
// religious question (for example about intimacy during ihram) are deliberately NOT listed.
const PROFANE_WORDS = new Set([
  "fuck", "fucking", "fucker", "fucked", "motherfucker", "shit", "shitty", "bullshit", "bitch", "bitches",
  "bastard", "asshole", "arsehole", "dick", "dickhead", "pussy", "cunt", "slut", "whore", "wanker", "retard",
  "chutiya", "chutiye", "chutia", "madarchod", "madarchod", "behenchod", "bhenchod", "bhenchodd", "bsdk",
  "gandu", "gaandu", "lund", "lauda", "lode", "randi", "bhosdi", "bhosdike", "bhosadi", "harami", "haramzada",
  "haramzadi", "kamina", "kameena", "kutiya", "gaand", "choot", "chut", "teri maa", "tatti",
]);

function normalizeForProfanity(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[@]/g, "a").replace(/\$/g, "s").replace(/0/g, "o").replace(/1/g, "i")
    .replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/!/g, "i")
    .replace(/[^a-z\s]/g, " ");
}

function containsProfanity(text) {
  const clean = normalizeForProfanity(text);
  // also catch stretched spellings such as "fuuuuck" or "shiiiit" (3+ repeats -> 1)
  const variants = [clean, clean.replace(/(.)\1{2,}/g, "$1"), clean.replace(/(.)\1+/g, "$1")];
  const squashed = new Set([...PROFANE_WORDS].map((w) => w.replace(/(.)\1+/g, "$1")));
  for (const v of variants) {
    const words = v.split(/\s+/).filter(Boolean);
    for (let i = 0; i < words.length; i++) {
      if (PROFANE_WORDS.has(words[i]) || squashed.has(words[i])) return true;
      if (i + 1 < words.length && (PROFANE_WORDS.has(`${words[i]} ${words[i + 1]}`))) return true;
    }
  }
  // letters typed apart to dodge filters: "f u c k"
  const joined = clean.replace(/\s+/g, "");
  if (/(?:^|\s)(?:f\s?u\s?c\s?k|s\s?h\s?i\s?t)(?:\s|$)/.test(clean) && joined.length < 40) return true;
  return false;
}

// True when most of the letters are not Latin letters (Arabic/Urdu script, Chinese, Cyrillic,
// Devanagari, ...). The assistant answers in English only. To also allow Arabic-script questions
// later, remove the Arabic range from NON_LATIN.
const NON_LATIN = /[\u0370-\u03FF\u0400-\u04FF\u0590-\u08FF\u0900-\u0DFF\u0E00-\u0EFF\u1000-\u109F\u10A0-\u10FF\u1100-\u11FF\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF\uFB1D-\uFDFF\uFE70-\uFEFF]/g;
function isUnsupportedLanguage(text) {
  const s = String(text || "");
  const nonLatin = (s.match(NON_LATIN) || []).length;
  const latin = (s.match(/[A-Za-z]/g) || []).length;
  return nonLatin > 0 && nonLatin >= latin; // mostly non-English letters
}

// ── Small talk and questions about the assistant itself ──
// A panel will say hello, thank the bot, or ask what it is. These are answered directly
// (they are about the app, not about Hajj rulings, so no knowledge entry is needed).
const SMALL_TALK = [
  {
    test: /^\s*(hi+|hello+|hey+|hola|salam+|salaam|assalam\S*|as-?salam\S*|a\.?o\.?a|good (morning|evening|afternoon))\b/i,
    reply:
      "Assalamu alaikum! I'm Ask Pilgrim, your Hajj and Umrah assistant. " +
      "Ask me about ihram, Tawaf, Sa'i, duas, the steps of Hajj and Umrah, and more.",
  },
  {
    test: /^\s*(thanks|thank you|thx|shukriya|jazak\S*|jazaak\S*)\b/i,
    reply: "Wa iyyakum! May Allah accept your worship. Ask me anything else about Hajj or Umrah.",
  },
  {
    test: /\b(who are you|what are you|what is your name|your name|are you (an? )?(ai|bot|robot|human|real|chat ?gpt|gpt)|which (ai |language )?model|what model|who (made|built|created|trained|developed) you|how do you work)\b/i,
    reply:
      "I'm Ask Pilgrim, the assistant inside Rehbar-e-Hajji. I'm a small language model (Qwen2.5-0.5B) " +
      "that was fine-tuned with LoRA on this app's own Hajj and Umrah knowledge base, and I run locally, " +
      "not through ChatGPT or any outside service. I find the most relevant verified entries and answer " +
      "from them. I can make mistakes, so for a personal ruling please ask a qualified scholar.",
  },
  {
    test: /\b(what can you (do|help)|how can you help|what do you know|what (can|should) i ask)\b/i,
    reply:
      "I can answer questions about Hajj and Umrah: ihram and what to wear, Tawaf and Sa'i, Arafah, Muzdalifah, " +
      "Mina and the Jamarat, halq/taqsir, penalties like dam, Madinah visits, duas and practical travel tips. " +
      "Try: \"How do I perform Umrah?\"",
  },
];

function smallTalkReply(question) {
  const q = String(question || "").trim();
  if (q.length > 120) return null; // long questions are real questions
  const hit = SMALL_TALK.find((s) => s.test.test(q));
  return hit ? hit.reply : null;
}

// ── Coverage check ──
// How much of the question's meaningful words does the entry itself contain (directly or via a
// synonym such as circle -> tawaf)? "Capital of Pakistan" vs "Can I give the dam in Pakistan?"
// shares only one of two words, so it is not a strong match even though "Pakistan" scores high.
function coverage(question, entry) {
  const q = tokenize(question).filter((t) => t.length >= 3);
  if (q.length === 0) return 0;
  const e = new Set(tokenize(`${entry.question} ${entry.topic || ""} ${(entry.tags || []).join(" ")}`));
  const covered = q.filter((t) => e.has(t) || expansionsOf(t).some((x) => e.has(x))).length;
  return covered / q.length;
}

// ── Faithfulness check ──
// The model is trained to copy/derive its answer from the entry it is given. If most of
// its words do NOT appear in that entry, it has drifted (or invented something), so the
// verified stored answer is shown instead.
function isFaithful(modelAnswer, entryAnswer) {
  const a = tokenize(modelAnswer);
  if (a.length === 0) return false;
  const b = new Set(tokenize(entryAnswer));
  const inside = a.filter((t) => b.has(t)).length;
  return inside / a.length >= 0.6;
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
  // Inappropriate language, or a language the assistant does not support: professional reply
  const blockedReply = containsProfanity(question)
    ? MSG_PROFANITY
    : isUnsupportedLanguage(question)
    ? MSG_LANGUAGE
    : null;
  if (blockedReply) {
    ChatLog.create({
      userId: userId && /^[a-f0-9]{24}$/i.test(String(userId)) ? userId : null,
      question,
      answer: blockedReply,
      matchedIds: [],
      usedFallback: false,
    }).catch(() => {});
    return { answer: blockedReply, matched: [], usedFallback: false, mode: "blocked" };
  }

  // Small talk / questions about the assistant: answer directly
  const talk = smallTalkReply(question);
  if (talk) {
    ChatLog.create({
      userId: userId && /^[a-f0-9]{24}$/i.test(String(userId)) ? userId : null,
      question,
      answer: talk,
      matchedIds: [],
      usedFallback: false,
    }).catch(() => {});
    return { answer: talk, matched: [], usedFallback: false, mode: "smalltalk" };
  }

  // ── 1. Load active entries + config ──
  const [entries, config] = await Promise.all([
    KnowledgeEntry.find({ isActive: true }).select("topic question answer category tags").lean(),
    getConfig(),
  ]);

  // ── 2. Retrieval ──
  // Meaning-based + word-based search (falls back to word-based if the embedding model is off)
  const results = await hybridSearch(question, entries, 5);
  const threshold = config.matchThreshold ?? 0.12;
  const unrelated = isUnrelated(question, entries, results[0]);
  const aboveThreshold = unrelated ? [] : results.filter((r) => r.semantic !== undefined || r.score >= threshold);

  // Context for the AI: ONLY the single best entry. A small model easily picks the wrong
  // one when it is shown three, so retrieval decides WHICH entry; the model writes the answer.
  const contextHits = aboveThreshold.slice(0, 1);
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
  const modelDeclined = llmResult !== null && /verified answer|designed to answer questions about hajj/i.test(llmResult);

  // A stored answer is only shown instead of the model's "no verified answer" when the
  // search match is very strong, so an unrelated entry is never presented as the answer.
  const STRONG_MATCH = 0.5;
  const top = aboveThreshold[0];
  const cov = top ? coverage(question, top.entry) : 0;
  const second = aboveThreshold[1];
  // One entry clearly ahead of all the others is a confident match even if its wording
  // differs from the question ("argument with someone" vs "I lost my temper or argued").
  const dominant = !!top && top.score >= 0.35 && (!second || top.score >= 2.5 * second.score);
  const strongMatch =
    !!top &&
    (dominant ||
      (top.semantic !== undefined
        ? top.semantic >= 0.6 || (top.lexical >= STRONG_MATCH && cov >= 0.6)
        : top.score >= STRONG_MATCH && cov >= 0.6));
  // "I only answer Hajj/Umrah questions" is never overridden by a stored answer
  const offTopicRefusal = llmResult !== null && /designed to answer questions about hajj/i.test(llmResult);

  if (llmResult !== null && !modelDeclined) {
    if (!top) {
      // Nothing in the knowledge base matched, so there is nothing to answer from.
      // Never show an answer the model made up from memory.
      finalAnswer = NO_ANSWER_TEXT;
      mode = "fallback";
      usedFallback = true;
    } else if (isFaithful(llmResult, top.entry.answer)) {
      finalAnswer = llmResult;
      mode = "llm-grounded";
    } else {
      // The model drifted away from the verified entry → show the verified answer itself
      finalAnswer = top.entry.answer;
      mode = "extractive";
    }
  } else if ((strongMatch && !offTopicRefusal) || (llmResult === null && top)) {
    // AI unavailable, OR the model declined although search found a strong match:
    // show the best knowledge-base answer instead.
    finalAnswer = top.entry.answer;
    mode = "extractive";
  } else if (llmResult !== null) {
    // The model says it has no verified answer and the match is weak: believe it
    finalAnswer = llmResult;
    mode = "llm-grounded";
    usedFallback = true;
  } else {
    finalAnswer =
      config.fallbackMessage ||
      "I don't have a trained answer for that yet. Please try rephrasing your question.";
    mode = "fallback";
    usedFallback = true;
  }

  // If the match is not clear-cut, also offer the next closest questions so the pilgrim
  // can pick the right one with a single tap/copy.
  const related = aboveThreshold
    .slice(top && mode !== "llm-general" ? 1 : 0, 4)
    .filter((r) => (!top || r.entry.question !== top.entry.question) && r.score >= 0.25);
  const unsure = !top || !strongMatch || (aboveThreshold[1] && aboveThreshold[1].score >= 0.85 * top.score);
  if (related.length > 0 && unsure && mode !== "llm-general" && !offTopicRefusal) {
    finalAnswer += `\n\nRelated questions you can ask:\n${related.slice(0, 3).map((r) => `• ${r.entry.question}`).join("\n")}`;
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
  MSG_PROFANITY,
  MSG_LANGUAGE,
  NO_ANSWER_TEXT,
};