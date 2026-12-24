"""
train.py — fine-tunes a pretrained language model (Qwen2.5-0.5B-Instruct)
on YOUR Hajj/Umrah knowledge base, using LoRA.  Run this in Google Colab
(free GPU: Runtime > Change runtime type > T4 GPU).

Colab steps:
  1. Upload this folder's files: train.py, prompt_format.py, kb.json
  2. In a cell:   !pip install -q transformers peft accelerate
  3. In a cell:   !python train.py
  4. Download the pilgrim-model.zip it creates, unzip it into pilgrim-ai/

What the model learns from the training examples:
  - to answer Hajj/Umrah questions from the knowledge-base excerpts it is given
  - to say "I don't have a verified answer" when the excerpts do not contain it
  - to politely decline questions that are not about Hajj/Umrah
"""
import json, random, os, shutil, torch
from transformers import AutoTokenizer, AutoModelForCausalLM, Trainer, TrainingArguments
from peft import LoraConfig, get_peft_model
from prompt_format import SYSTEM, build_user_message
from dataset import build_examples

BASE_MODEL = "Qwen/Qwen2.5-0.5B-Instruct"
OUT_DIR = "pilgrim-model"
EPOCHS = 2
MAX_LEN = 1024
random.seed(42)

# ── 1. Load the knowledge base ──────────────────────────────────────────
kb = json.load(open("kb.json", encoding="utf-8"))
print(f"Knowledge base entries: {len(kb)}")

# Many differently-worded questions per entry (see dataset.py), so the model
# learns to answer when the pilgrim does NOT use the stored wording.
examples = build_examples(kb)
print(f"Training examples: {len(examples)}")

# ── 3. Tokenize (loss only on the answer, not on the prompt) ────────────
tok = AutoTokenizer.from_pretrained(BASE_MODEL)

def encode(ex):
    messages = [
        {"role": "system", "content": SYSTEM},
        {"role": "user", "content": build_user_message(ex["question"], ex["context"])},
    ]
    prompt_ids = tok.apply_chat_template(messages, add_generation_prompt=True, tokenize=True)
    if not isinstance(prompt_ids, list):
        prompt_ids = prompt_ids["input_ids"]
    answer_ids = tok(ex["answer"] + "<|im_end|>", add_special_tokens=False)["input_ids"]
    ids = (prompt_ids + answer_ids)[:MAX_LEN]
    labels = ([-100] * len(prompt_ids) + answer_ids)[:MAX_LEN]
    return {"input_ids": ids, "labels": labels}

data = [encode(e) for e in examples]

def collate(batch):
    n = max(len(b["input_ids"]) for b in batch)
    pad = tok.pad_token_id
    return {
        "input_ids": torch.tensor([b["input_ids"] + [pad] * (n - len(b["input_ids"])) for b in batch]),
        "attention_mask": torch.tensor([[1] * len(b["input_ids"]) + [0] * (n - len(b["input_ids"])) for b in batch]),
        "labels": torch.tensor([b["labels"] + [-100] * (n - len(b["labels"])) for b in batch]),
    }

# ── 4. Model + LoRA ─────────────────────────────────────────────────────
model = AutoModelForCausalLM.from_pretrained(BASE_MODEL, torch_dtype=torch.float32)
model = get_peft_model(model, LoraConfig(
    r=16, lora_alpha=32, lora_dropout=0.05, task_type="CAUSAL_LM",
    target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
))
model.print_trainable_parameters()

# ── 5. Train ────────────────────────────────────────────────────────────
args = TrainingArguments(
    output_dir="checkpoints",
    num_train_epochs=EPOCHS,
    per_device_train_batch_size=2,
    gradient_accumulation_steps=4,
    learning_rate=2e-4,
    lr_scheduler_type="cosine",
    warmup_steps=20,
    logging_steps=10,
    save_strategy="no",
    fp16=torch.cuda.is_available(),
    report_to="none",
    remove_unused_columns=False,
)
Trainer(model=model, args=args, train_dataset=data, data_collator=collate).train()

# ── 6. Merge the LoRA weights into the model and save ───────────────────
model = model.merge_and_unload()
model.save_pretrained(OUT_DIR)
tok.save_pretrained(OUT_DIR)
shutil.make_archive(OUT_DIR, "zip", OUT_DIR)
print(f"Done. Download {OUT_DIR}.zip and unzip it into your pilgrim-ai folder.")