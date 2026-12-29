"""
train_embedder.py — teaches the SEARCH model to recognise YOUR questions.

Why: the search model (all-MiniLM-L6-v2) knows English in general, but not that
"circle the kaaba" means the Tawaf entry, or that "can a lady go alone" means the
mahram entry. Here we fine-tune it on your own knowledge base so that differently
worded questions land next to the right entry.

How: for every entry we make many differently-worded questions (dataset.py) and pair
each one with the entry text. Training pulls each pair together and pushes other
entries away (MultipleNegativesRankingLoss). Entry text is formatted EXACTLY like
server/src/lib/semanticSearch.js formats it (qText / aText).

Colab steps (GPU not required, but use T4 if you like):
  1. Upload: train_embedder.py, dataset.py, prompt_format.py, kb.json
  2. !pip install -q -U sentence-transformers datasets
  3. !python train_embedder.py
  4. Download embed-model.zip, unzip it as the folder  pilgrim-model/embed-model
"""
import json, random, shutil, sys

import dataset

ANSWER_CHARS = 300  # must equal ANSWER_CHARS in semanticSearch.js

# Everyday words pilgrims use that are NOT in the knowledge base wording.
# Used only to make extra training questions for the search model.
EXTRA_SWAPS = {
    "women": ["ladies", "females", "girls"], "woman": ["lady", "female", "girl", "wife"],
    "men": ["gents", "males", "boys"], "man": ["gent", "male", "husband"],
    "alone": ["by myself", "by herself", "solo", "without a group", "unaccompanied"],
    "travel": ["go", "journey", "trip"], "mahram": ["male guardian", "male relative"],
    "wear": ["put on", "dress in", "clothes to wear"], "clothes": ["dress", "outfit", "clothing"],
    "allowed": ["permitted", "ok", "okay", "halal"], "forbidden": ["not allowed", "haram", "prohibited"],
    "cut": ["trim", "clip", "shorten"], "hair": ["haircut", "hair cutting"],
    "period": ["menstruation", "haidh", "monthly cycle"], "pregnant": ["expecting a baby"],
    "child": ["kid", "baby"], "children": ["kids"], "elderly": ["old people", "seniors", "old"],
    "sick": ["ill", "unwell", "not feeling well"], "prayer": ["salah", "namaz"], "pray": ["namaz", "salah"],
    "cost": ["price", "fees", "money"], "tawaf": ["circle the kaaba", "walk around the kaaba", "go around the kaaba"],
"mistake": ["error", "wrong"], "forget": ["forgot", "miss", "skip"],
    "break": ["rest", "pause", "stop"], "bag": ["luggage", "suitcase"], "phone": ["mobile", "cell phone"],
    "stay": ["remain", "spend the night"], "leave": ["go out", "exit", "depart"],
}
for _k, _v in EXTRA_SWAPS.items():
    dataset.SWAPS[_k] = dataset.SWAPS.get(_k, []) + _v



def q_text(e):   # == qText() in semanticSearch.js
    return ". ".join(x for x in [e["question"], e.get("topic", ""), " ".join(e.get("tags", []))] if x)


def a_text(e):   # == aText() in semanticSearch.js
    return f"{e['question']}. {str(e.get('answer', ''))[:ANSWER_CHARS]}"


def build_pairs(kb, entry_ids, variants_per_entry=14):
    """(anchor question, positive entry text) pairs for the given entries."""
    dataset.VARIANTS_PER_ENTRY = variants_per_entry
    pairs = []
    for i in entry_ids:
        e = kb[i]
        for v in dataset.question_variants(e):
            pairs.append((v, q_text(e)))
            pairs.append((v, a_text(e)))
    return pairs


def accuracy(model, kb, tests):
    """Top-1 / top-3 retrieval accuracy of `model` on held-out (question, entry index) tests."""
    import numpy as np
    docs = model.encode([q_text(e) for e in kb], normalize_embeddings=True, show_progress_bar=False)
    docs_a = model.encode([a_text(e) for e in kb], normalize_embeddings=True, show_progress_bar=False)
    qs = model.encode([t for t, _ in tests], normalize_embeddings=True, show_progress_bar=False)
    sims = np.maximum(qs @ docs.T, 0.85 * (qs @ docs_a.T))
    order = np.argsort(-sims, axis=1)
    top1 = np.mean([order[k][0] == idx for k, (_, idx) in enumerate(tests)])
    top3 = np.mean([idx in order[k][:3] for k, (_, idx) in enumerate(tests)])
    return top1, top3


if __name__ == "__main__":
    from sentence_transformers import (SentenceTransformer, SentenceTransformerTrainer,
                                       SentenceTransformerTrainingArguments, losses)
    from sentence_transformers.training_args import BatchSamplers
    from datasets import Dataset

    random.seed(7)
    kb = json.load(open("kb.json", encoding="utf-8"))
    print(f"Knowledge base entries: {len(kb)}")

    # Hold out 15% of the entries' questions to MEASURE how well the search generalises.
    # (Their worded-differently questions are never used for training.)
    ids = list(range(len(kb)))
    random.shuffle(ids)
    cut = int(len(ids) * 0.15)
    held_ids, train_ids = ids[:cut], ids[cut:]
    dataset.VARIANTS_PER_ENTRY = 8
    tests = [(v, i) for i in held_ids for v in dataset.question_variants(kb[i])[1:]]

    BASE = "sentence-transformers/all-MiniLM-L6-v2"
    model = SentenceTransformer(BASE)
    # Evaluate on the held-out entries only, but search among ALL entries (like the real app)
    b1, b3 = accuracy(model, kb, tests)
    print(f"BEFORE training  (held-out questions)  top-1: {b1:.1%}   top-3: {b3:.1%}")

    # Train on ALL entries for the final model (the held-out numbers above/below are only a
    # check that fine-tuning helps on questions it has not seen).
    check_pairs = build_pairs(kb, train_ids)
    check_ds = Dataset.from_dict({"anchor": [a for a, _ in check_pairs], "positive": [p for _, p in check_pairs]})

    def make_args():
        return SentenceTransformerTrainingArguments(
            output_dir="embed-checkpoints",
            num_train_epochs=3,
            per_device_train_batch_size=64,
            learning_rate=3e-5,
            warmup_steps=20,
            batch_sampler=BatchSamplers.NO_DUPLICATES,  # same entry twice in a batch would confuse the loss
            save_strategy="no",
            logging_steps=20,
            report_to="none",
        )

    # Round 1: train without the held-out entries, to measure honestly
    SentenceTransformerTrainer(model=model, args=make_args(), train_dataset=check_ds,
                               loss=losses.MultipleNegativesRankingLoss(model)).train()
    a1, a3 = accuracy(model, kb, tests)
    print(f"AFTER  training  (held-out questions)  top-1: {a1:.1%}   top-3: {a3:.1%}")

    # Round 2: the real model, trained from the base on every entry
    model = SentenceTransformer(BASE)
    full_pairs = build_pairs(kb, list(range(len(kb))))
    full_ds = Dataset.from_dict({"anchor": [a for a, _ in full_pairs], "positive": [p for _, p in full_pairs]})
    SentenceTransformerTrainer(model=model, args=make_args(), train_dataset=full_ds,
                               loss=losses.MultipleNegativesRankingLoss(model)).train()
    model.save("embed-model")
    shutil.make_archive("embed-model", "zip", "embed-model")
    print("Done. Download embed-model.zip and unzip it as the folder  pilgrim-model/embed-model")
