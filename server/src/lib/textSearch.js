/**
 * textSearch — Dependency-free TF-IDF + cosine similarity search.
 *
 * Tokenizes text (lowercase, strips punctuation, removes stopwords),
 * supports Arabic (Unicode range \u0600-\u06FF) and Latin text,
 * weights question fields higher than answer fields, and returns
 * the top K entries ranked by cosine similarity score (0 to 1).
 *
 * Usage:
 *   const { search } = require("./textSearch");
 *   const results = search("What is Tawaf?", entries, 3);
 *   // results → [{ entry, score }, ...]
 */

// ── Stopwords (English + Common Arabic) ──

const STOPWORDS = new Set([
  // English
  "the","a","an","is","are","was","were","be","been","being","have","has","had",
  "do","does","did","will","would","shall","should","may","might","must","can",
  "could","i","me","my","you","your","he","him","his","she","her","it","its",
  "we","us","our","they","them","their","what","which","who","whom","this",
  "that","these","those","am","at","by","for","with","about","against","between",
  "into","through","during","before","after","above","below","from","up","down",
  "in","out","on","off","over","under","again","further","then","once","here",
  "there","when","where","why","how","all","each","every","both","few","more",
  "most","other","some","such","no","nor","not","only","own","same","so","than",
  "too","very","just","because","as","until","while","of","to","and","but","or",
  "if","also","please","tell","like","get","know","need","want","would","should",
  "could","does","doing","make","made","take","took","use","used","using",
  "say","said","see","saw","go","went","gone","come","came","give","gave","given",
  "find","found","think","thought","ask","asked","calling","called","someone","somebody","anyone",
  // Arabic
  "في","من","على","إلى","عن","مع","كان","هذا","هذه","ذلك","تلك","هو","هي",
  "هم","هن","أن","إن","ما","لم","لن","لا","هل","أو","ثم","قد","كل","كانت",
  "كانوا","يكون","تكون","يكونوا","لقد","حتى","بعد","قبل","بين","خلال",
  "تحت","فوق","دون","خارج","داخل","أمام","وراء","حول","إذ","إذا","لو",
  "لما","ولكن","لكن","أي","أيها","أيتها","الذي","التي","الذين","اللواتي",
  "اللائي","مما","ممن","فيه","فيها","منها","منه","عليه","عليها","إليه",
  "إليها","بينما","حيث","أين","كيف","متى","كم","لماذا",
]);

// ── Spelling variants → one standard spelling ──
const ALIASES = {
  kabah: "kaaba", kaba: "kaaba", kabba: "kaaba", kaabah: "kaaba",
  umra: "umrah", umrahs: "umrah", haj: "hajj", hadj: "hajj",
  tawaaf: "tawaf", tawwaf: "tawaf", tawaff: "tawaf",
  ihraam: "ihram", ehram: "ihram", ihrams: "ihram",
  mecca: "makkah", makka: "makkah", mekka: "makkah",
  medina: "madinah", madina: "madinah",
  arafah: "arafat", muzdelifa: "muzdalifah", muzdalifa: "muzdalifah",
  safa: "safa", marwah: "marwa",
  zamzam: "zamzam", zam: "zamzam",
  lady: "woman", ladies: "women", female: "woman", females: "women", girl: "woman", girls: "women",
  gents: "men", gent: "man", male: "man", males: "men", wife: "woman", wives: "women",
};

/** Very light English stemmer: circling / circled / circles / circle → "circl". */
function stem(word) {
  if (!/^[a-z]+$/.test(word) || word.length <= 4) return word;
  let w = word;
  if (w.endsWith("ing") && w.length > 5) w = w.slice(0, -3);
  else if (w.endsWith("ed") && w.length > 4) w = w.slice(0, -2);
  else if (w.endsWith("es") && w.length > 4) w = w.slice(0, -2);
  else if (w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  if (w.endsWith("e") && w.length > 3) w = w.slice(0, -1);
  return w;
}

/**
 * Extra words added to the QUERY only, so everyday wording finds the right
 * ritual. Keys are stemmed words, values are standard terms.
 */
const EXPANSIONS = {
  circl: ["tawaf", "tawaf", "tawaf"], circumambulat: ["tawaf", "tawaf", "tawaf"], round: ["tawaf", "sai"], around: ["tawaf"], orbit: ["tawaf"],
  haircut: ["halq", "taqsir"], shav: ["halq"], trim: ["taqsir"], hair: ["halq", "taqsir"],
  ston: ["jamarat", "rami"], pebbl: ["jamarat", "rami"], throw: ["jamarat", "rami"],
  sacrific: ["qurbani", "hady"], anim: ["qurbani", "hady"],
  cloth: ["ihram"], dress: ["ihram"], wear: ["ihram"], garment: ["ihram"],
  water: ["zamzam"], walk: ["sai"], run: ["sai"], hill: ["safa", "marwa"],
  bath: ["ghusl"], intent: ["niyyah"], farewel: ["wada"], goodby: ["wada"],
  herself: ["mahram"], myself: ["mahram"], themselv: ["mahram"], withoutmahram: ["mahram"],
  alon: ["mahram"], solo: ["mahram"], unaccompani: ["mahram"], husband: ["mahram"], companion: ["mahram"],
  argument: ["argu", "temper"], quarrel: ["argu", "temper"], fight: ["argu", "temper"], fought: ["argu", "temper"],
  angry: ["temper", "argu"], anger: ["temper", "argu"], shout: ["temper", "argu"], rude: ["temper", "argu"], dispute: ["argu", "temper"],
  talbiy: ["talbiyah"], pilgrimag: ["hajj", "umrah"],
};

// ── Tokenizer ──

/**
 * Tokenize a string: lowercase, split on non-alphanumeric (preserving
 * Arabic Unicode), remove stopwords and single-character tokens.
 *
 * @param {string} text
 * @returns {string[]}
 */
function tokenize(text) {
  if (!text) return [];

  // Normalize: lowercase for Latin, preserve Arabic
  const normalized = text
    .toLowerCase()
    // sa'i -> sai, ta'if -> taif (apostrophes must not split a word)
    .replace(/['\u2019\u2018`\u02BF\u02BB]/g, "")
    // Remove diacritics (tashkeel) from Arabic text
    .replace(/[\u064B-\u065F\u0670]/g, "")
    // Normalize Arabic alef variants to bare alef
    .replace(/[إأآٱ]/g, "ا")
    // Normalize teh marbuta to heh
    .replace(/ة/g, "ه")
    // Normalize waw with hamza
    .replace(/ؤ/g, "و")
    // Normalize yeh with hamza
    .replace(/ئ/g, "ي");

  // Split on non-word characters (handles both Latin and Arabic)
  const raw = normalized.split(/[^a-zA-Z0-9\u0600-\u06FF]+/).filter(Boolean);

  // Filter stopwords and single chars, then standardise spelling and stem
  return raw
    .filter((word) => word.length > 1 && !STOPWORDS.has(word))
    .map((word) => stem(ALIASES[word] || word));
}

/**
 * Compute term frequency for a token list.
 * Returns a Map<term, count>.
 */
function termFrequency(tokens) {
  const tf = new Map();
  for (const token of tokens) {
    tf.set(token, (tf.get(token) || 0) + 1);
  }
  // Normalize by document length
  const len = tokens.length || 1;
  for (const [key, val] of tf) {
    tf.set(key, val / len);
  }
  return tf;
}

/**
 * Compute inverse document frequency for a set of document token vectors.
 * Uses additive (Laplace) smoothing so that even with a single document
 * IDF values remain positive (avoiding log(1) = 0 and zero-vector scores).
 *
 * idf(t) = log(1 + N / (1 + df(t)))   where N = total docs, df(t) = docs containing t.
 */
function inverseDocumentFrequency(documentVectors) {
  const N = documentVectors.length;
  const df = new Map(); // doc frequency per term

  for (const vec of documentVectors) {
    // vec.tf is a Map<term, value>
    const seen = new Set();
    for (const term of vec.tf.keys()) {
      if (!seen.has(term)) {
        seen.add(term);
        df.set(term, (df.get(term) || 0) + 1);
      }
    }
  }

  const idf = new Map();
  for (const [term, docCount] of df) {
    // Additive smoothing: ensures idf > 0 even with 1 document
    idf.set(term, Math.log(1 + N / (1 + docCount)));
  }
  return idf;
}

/**
 * Compute the L2 (Euclidean) norm of a TF-IDF vector.
 */
function l2Norm(vector) {
  let sum = 0;
  for (const val of vector.values()) {
    sum += val * val;
  }
  return Math.sqrt(sum);
}

/**
 * Compute cosine similarity between two TF-IDF vectors.
 * Returns 0 if either vector has no magnitude.
 */
function cosineSimilarity(vecA, vecB) {
  const normA = l2Norm(vecA);
  const normB = l2Norm(vecB);

  if (normA === 0 || normB === 0) return 0;

  let dotProduct = 0;
  // Iterate over the smaller vector's keys
  const [small, large] = vecA.size <= vecB.size ? [vecA, vecB] : [vecB, vecA];

  for (const [term, valA] of small) {
    const valB = large.get(term);
    if (valB !== undefined) {
      dotProduct += valA * valB;
    }
  }

  return dotProduct / (normA * normB);
}

/**
 * Build a TF-IDF vector for a single document given the global IDF map.
 * tf-idf(t, d) = tf(t, d) * idf(t)
 *
 * @param {Map<string, number>} tf - Term frequency map for this document
 * @param {Map<string, number>} idf - Inverse document frequency map (global)
 * @returns {Map<string, number>} TF-IDF vector
 */
function computeTfIdf(tf, idf) {
  const vector = new Map();
  for (const [term, tfVal] of tf) {
    const idfVal = idf.get(term) || 0;
    if (idfVal > 0) {
      vector.set(term, tfVal * idfVal);
    }
  }
  return vector;
}

// ── Public API ──

/**
 * Search a set of entries for the most relevant matches to a query.
 *
 * Fields are weighted: question text gets 3× the weight of answer text,
 * topic and tags contribute at 2×.
 *
 * @param {string} query    - The search query string
 * @param {Array}  entries  - Array of objects with { topic?, question, answer?, tags? }
 * @param {number} [topK=5] - Maximum number of results to return
 * @returns {Array<{ entry: Object, score: number }>} Ranked results, highest score first
 */
function search(query, entries, topK = 5) {
  if (!query || !entries || entries.length === 0) return [];

  let baseTokens = tokenize(query);
  // "how do I / how to / steps of X" asks for the procedure. Entries phrase that as
  // "How is X done?" or "How do I perform X?", so add that word to the query.
  if (/\b(how\s+(do|to|can|should|is|are)|steps?\s+(of|for|to)|way\s+to|method|procedure)\b/i.test(query)) {
    baseTokens = [...baseTokens, "done"].filter((t, i, arr) => arr.indexOf(t) === i);
  }
  // "umrah"/"hajj" appear in almost every entry, so they carry little meaning
  // when the question is clearly about a specific topic we have synonyms for
  // ("what should I wear on umrah"), so drop them in that case.
  const GENERIC = new Set(["umrah", "hajj", "umra"].map(stem));
  const specific = baseTokens.filter((t) => !GENERIC.has(t));
  if (specific.some((t) => EXPANSIONS[t])) baseTokens = specific;
  const queryTokens = [...baseTokens];
  for (const tok of baseTokens) {
    for (const extra of EXPANSIONS[tok] || []) queryTokens.push(stem(extra));
  }

  // Build document vectors (each entry becomes a weighted TF vector)
  const documentVectors = entries.map((entry) => {
    const questionTokens = tokenize(entry.question || "");
    const answerTokens = tokenize(entry.answer || "");
    const topicTokens = tokenize(entry.topic || "");
    const tagTokens = (entry.tags || [])
      .flatMap((tag) => tokenize(tag));

    // Weighted concatenation: question 3x, answer 1x, topic 2x, tags 2x
    const weighted = [
      ...questionTokens,
      ...questionTokens,
      ...questionTokens,
      ...answerTokens,
      ...topicTokens,
      ...topicTokens,
      ...tagTokens,
      ...tagTokens,
    ];

    const tf = termFrequency(weighted);
    return { entry, tf };
  });

  // Compute global IDF across all document vectors
  const idf = inverseDocumentFrequency(documentVectors);

  // Also add the query into the IDF mix so query-specific rare terms
  // aren't penalized (query IDF is computed separately)
  const queryTf = termFrequency(queryTokens);
  const queryVector = computeTfIdf(queryTf, idf);

  // Compute TF-IDF vectors for all documents
  const docVectors = documentVectors.map(({ entry, tf }) => ({
    entry,
    vector: computeTfIdf(tf, idf),
  }));

  // Score each document against the query
  // Bonus for entries whose QUESTION uses (almost) the same words as the pilgrim's question,
  // so "how do I perform umrah" prefers "How do I perform Umrah?" over longer look-alikes.
  const askedWords = new Set(tokenize(query));
  const scored = docVectors.map(({ entry, vector }) => {
    let score = cosineSimilarity(queryVector, vector);
    if (score > 0 && askedWords.size > 0) {
      const qWords = new Set(tokenize(entry.question || ""));
      let shared = 0;
      for (const w of askedWords) if (qWords.has(w)) shared++;
      const union = askedWords.size + qWords.size - shared;
      score += 0.3 * (union > 0 ? shared / union : 0);
    }
    return { entry, score };
  });

  // Sort descending by score, take top K
  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map((s) => ({
      entry: s.entry,
      score: Math.round(s.score * 10000) / 10000, // 4 decimal places
    }));
}

/** Synonym tokens (stemmed) that a query token also stands for, e.g. circl -> tawaf */
function expansionsOf(token) {
  return (EXPANSIONS[token] || []).map(stem);
}

module.exports = { search, tokenize, cosineSimilarity, expansionsOf };