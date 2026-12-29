"""
model_server.py — serves YOUR fine-tuned model to the Node backend.

Setup (once):   pip install torch transformers fastapi uvicorn
Run:            uvicorn model_server:app --port 8000
(the folder pilgrim-model/ must be next to this file)
"""
import os, torch
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from transformers import AutoTokenizer, AutoModelForCausalLM

MODEL_DIR = os.environ.get("MODEL_DIR", "pilgrim-model")
device = "cuda" if torch.cuda.is_available() else "cpu"
if device == "cpu":
    torch.set_num_threads(os.cpu_count() or 4)  # use every CPU core

print(f"Loading {MODEL_DIR} on {device} ...")
try:
    tok = AutoTokenizer.from_pretrained(MODEL_DIR)
except Exception as err:
    # The tokenizer is not changed by fine-tuning, so the original one is safe to use.
    print(f"Could not load the tokenizer from {MODEL_DIR} ({type(err).__name__}); using the base Qwen tokenizer.")
    tok = AutoTokenizer.from_pretrained("Qwen/Qwen2.5-0.5B-Instruct")
BASE_MODEL = "Qwen/Qwen2.5-0.5B-Instruct"


def load_model():
    try:
        return AutoModelForCausalLM.from_pretrained(MODEL_DIR, dtype=torch.bfloat16, low_cpu_mem_usage=True)
    except Exception as err:
        # config.json in the model folder is unreadable: build the model from the
        # original Qwen config and load OUR trained weights into it.
        print(f"Could not load {MODEL_DIR} directly ({type(err).__name__}: {err})")
        print("Loading the base Qwen architecture and our trained weights instead ...")
        from safetensors.torch import load_file

        weights_file = os.path.join(MODEL_DIR, "model.safetensors")
        if not os.path.exists(weights_file):
            raise FileNotFoundError(f"{weights_file} not found. Unzip pilgrim-model.zip into {MODEL_DIR}.")
        m = AutoModelForCausalLM.from_pretrained(BASE_MODEL, dtype=torch.bfloat16, low_cpu_mem_usage=True)
        result = m.load_state_dict(load_file(weights_file), strict=False)
        missing = [k for k in result.missing_keys if k != "lm_head.weight"]
        print(f"Weights loaded. Missing: {len(missing)}  Unexpected: {len(result.unexpected_keys)}")
        if missing or result.unexpected_keys:
            raise RuntimeError("The trained weights do not match the model. Send this message to your assistant.")
        return m


model = load_model().to(device)
model.eval()
print("Model ready.")

# ── Meaning-based search model (small: ~90 MB) ──────────────────────────
# Turns a sentence into numbers so that questions with the SAME MEANING end up
# close together, even when they share no words ("travel alone" ~ "mahram").
# If it cannot load, the app silently falls back to word-based search.
# Prefer OUR fine-tuned search model (folder "embed-model" next to this file); otherwise the general one.
EMBED_MODEL = os.environ.get("EMBED_MODEL") or (
    "embed-model" if os.path.isdir("embed-model") else "sentence-transformers/all-MiniLM-L6-v2"
)
embedder = None
try:
    from sentence_transformers import SentenceTransformer
    embedder = SentenceTransformer(EMBED_MODEL, device="cpu")
    print(f"Embedding model ready: {EMBED_MODEL}")
except Exception as err:
    print(f"Embedding model NOT loaded ({type(err).__name__}: {err}). Using word-based search only.")

app = FastAPI()


class EmbedRequest(BaseModel):
    texts: list[str]


@app.post("/embed")
def embed(req: EmbedRequest):
    if embedder is None:
        raise HTTPException(status_code=503, detail="embedding model not loaded")
    vecs = embedder.encode(req.texts, batch_size=32, normalize_embeddings=True, show_progress_bar=False)
    return {"vectors": vecs.tolist()}


class GenerateRequest(BaseModel):
    system: str
    user: str
    temperature: float = 0.3
    max_new_tokens: int = 220


@app.get("/health")
def health():
    return {"ok": True, "model": MODEL_DIR, "device": device, "embeddings": embedder is not None, "dtype": str(next(model.parameters()).dtype)}


@app.post("/generate")
def generate(req: GenerateRequest):
    messages = [
        {"role": "system", "content": req.system},
        {"role": "user", "content": req.user},
    ]
    prompt = tok.apply_chat_template(messages, add_generation_prompt=True, return_tensors="pt", return_dict=True)
    prompt = {k: v.to(device) for k, v in prompt.items()}
    n_prompt = prompt["input_ids"].shape[1]

    with torch.no_grad():
        out = model.generate(
            **prompt,
            max_new_tokens=req.max_new_tokens,
            do_sample=req.temperature > 0.05,
            temperature=max(req.temperature, 0.05),
            top_p=0.9,
            repetition_penalty=1.1,
            pad_token_id=tok.eos_token_id,
        )
    answer = tok.decode(out[0][n_prompt:], skip_special_tokens=True).strip()
    return {"answer": answer}