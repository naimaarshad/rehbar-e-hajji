"""
dataset.py — builds the training examples from kb.json.

Kept separate from train.py (no torch needed) so it can be tested on any PC:
    python dataset.py            # prints statistics and a few sample questions

The key idea: pilgrims do NOT type the stored question word for word, so each
entry is turned into many differently-worded questions. The model learns to
recognise the right entry among several, even when the wording is different.
"""
import json, random, re
from prompt_format import NO_ANSWER, OFF_TOPIC

random.seed(42)

VARIANTS_PER_ENTRY = 8

STOP = set("""a an the is are was were be been do does did can could should would will may might i me my we our you your it its
this that these those of to in on at for with about and or if what which who when where how why please tell""".split())

LEADS = [
    "what is the", "what is", "what are the", "what are", "what's the", "what's", "what do i say when", "what do i say",
    "what should i", "what should men", "what should women", "what if i", "what if", "how do i", "how should i", "how to",
    "how is", "how are", "how can i", "can i", "can a woman", "can women", "can men", "can someone", "should i", "do i need",
    "do i have to", "do i", "is it", "is there a", "is there", "where do i", "when do i", "when should i", "which", "who",
]

# everyday wording -> words used in the knowledge base (and a few common misspellings)
SWAPS = {
    "tawaf": ["circling the kaaba", "going around the kaaba", "circumambulation", "tawaaf"],
    "kaaba": ["kabah", "kaba", "holy house"],
    "perform": ["do", "complete", "carry out"],
    "umrah": ["umra", "lesser pilgrimage"],
    "hajj": ["haj", "major pilgrimage"],
    "stone": ["throw stones at", "pelt"],
    "jamarat": ["jamarah", "the pillars", "the devil pillars"],
    "pebbles": ["small stones", "stones"],
    "halq": ["shaving the head"],
    "trim": ["cut", "shorten"],
    "wear": ["dress in", "put on"],
    "zamzam": ["zam zam water", "holy water"],
    "ihram": ["ehram", "pilgrim clothes"],
    "miqat": ["meeqat", "boundary point"],
    "sa'i": ["sai", "walking between safa and marwa", "running between the hills"],
    "dam": ["sacrifice penalty"],
    "wudu": ["ablution", "washing for prayer"],
    "mina": ["the tents"],
    "arafah": ["arafat"],
    "muzdalifah": ["muzdalifa"],
    "makkah": ["mecca"],
    "madinah": ["medina"],
}

OFF_TOPIC_QUESTIONS = [
    "What is the capital of France?", "Give me a recipe for biryani.", "Who won the cricket world cup?",
    "How do I fix my laptop screen?", "Write a poem about the moon.", "What is the price of bitcoin?",
    "How do I learn Python programming?", "Tell me a joke.", "Which phone should I buy?",
    "What is the weather like in London?", "How do I lose weight fast?", "Explain how airplanes fly.",
    "Who is the president of the USA?", "Translate hello into Spanish.", "What movies should I watch tonight?",
    "How do I bake a chocolate cake?", "How do I invest in stocks?", "What is the best football team?",
]


def core_of(question):
    q = question.strip().rstrip("?.!").strip()
    low = q.lower()
    for lead in LEADS:
        if low.startswith(lead + " "):
            return q[len(lead) + 1:]
    return q


def keywords_of(question):
    words = re.findall(r"[A-Za-z']+", question.lower())
    return " ".join(w for w in words if w not in STOP and len(w) > 1)


def swap_words(question):
    low = question.lower()
    keys = [k for k in SWAPS if re.search(r"\b" + re.escape(k) + r"\b", low)]
    if not keys:
        return None
    for k in random.sample(keys, min(len(keys), 2)):
        low = re.sub(r"\b" + re.escape(k) + r"\b", random.choice(SWAPS[k]), low)
    return low


def question_variants(entry):
    q = entry["question"].strip()
    core = core_of(q)
    kw = keywords_of(q)
    tags = " ".join(entry.get("tags", []))
    topic = entry.get("topic", "")

    candidates = [
        q.lower().rstrip("?"),
        core,
        f"tell me about {core.lower()}",
        f"explain {core.lower()}",
        f"I want to know about {core.lower()}",
        f"please help: {q}",
        f"{q} Explain simply.",
        kw,
        f"{topic} {kw}".strip(),
        f"{kw} {tags}".strip(),
    ]
    for _ in range(3):  # several different word swaps
        s = swap_words(q)
        if s:
            candidates.append(s)
            candidates.append(f"how do i {s}" if not s.startswith(("how", "what", "can", "is", "do")) else s)

    seen, out = set(), []
    for c in [q] + candidates:  # the original question is always included
        c = re.sub(r"\s+", " ", c).strip()
        if len(c) > 3 and c.lower() not in seen:
            seen.add(c.lower())
            out.append(c)
    random.shuffle(out[1:])
    return [out[0]] + random.sample(out[1:], min(len(out) - 1, VARIANTS_PER_ENTRY - 1))


def pick_distractors(kb, entry, same_topic):
    others = [e for e in kb if e is not entry and e["question"] != entry["question"]]
    n = random.randint(0, 2)
    if same_topic:
        pool = [e for e in others if e.get("topic") == entry.get("topic")]
        if len(pool) >= n:
            return random.sample(pool, n)
    return random.sample(others, min(len(others), n))


def build_examples(kb):
    examples = []

    def add(question, context, answer):
        examples.append({"question": question, "context": context, "answer": answer})

    for entry in kb:
        for q in question_variants(entry):
            # Half of the time the wrong entries are from the SAME topic (hard negatives),
            # so the model learns to pick the entry that really answers the question.
            ctx = [entry] + pick_distractors(kb, entry, same_topic=random.random() < 0.5)
            random.shuffle(ctx)
            add(q, ctx, entry["answer"])

        # Unanswerable: the right entry is NOT in the context -> say "I don't know"
        others = [e for e in kb if e["question"] != entry["question"]
                  and e.get("topic") != entry.get("topic")]
        if len(others) >= 2:
            add(entry["question"], random.sample(others, 2), NO_ANSWER)

    for q in OFF_TOPIC_QUESTIONS:
        for _ in range(2):
            add(q, random.sample(kb, min(len(kb), random.randint(0, 2))), OFF_TOPIC)

    random.shuffle(examples)
    return examples


if __name__ == "__main__":
    kb = json.load(open("kb.json", encoding="utf-8"))
    ex = build_examples(kb)
    print(f"{len(kb)} entries -> {len(ex)} training examples")
    for e in random.sample(ex, 8):
        print("-", e["question"], "|", len(e["context"]), "ctx |", e["answer"][:40].replace("\n", " "))