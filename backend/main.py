from typing import Optional
import io
import os

import numpy as np
import soundfile as sf
import scipy.signal
import torch
from fastapi import FastAPI, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from peft import PeftModel
from transformers import Wav2Vec2Model, Wav2Vec2Processor

from speech_models_utils import PhraseClassifier

app = FastAPI()

# lets frontend (running on a different URL) actually call this API
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # fine for a hackathon/demo; restrict later if needed
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Settings
# ---------------------------------------------------------------------------
BASE_DIR = os.path.dirname(os.path.abspath(__file__))   # so paths work no matter where uvicorn is started

# one frozen LoRA adapter per voice type. EDIT the male folder name if yours is different.
ADAPTER_PATHS = {
    "female": os.path.join(BASE_DIR, "saved_models", "chosen_adapter"),
    "male": os.path.join(BASE_DIR, "saved_models", "chosen_adapter_male"),
}
DEFAULT_VOICE = "female"   # used when the frontend does not send a voice

# classifier-head training (match the notebook test that chose 50 epochs)
EPOCHS = 50
BATCH_SIZE = 16            # set this to the batch size of your notebook's train_loader
LEARNING_RATE = 1e-3
WEIGHT_DECAY = 1e-4
HEAD_DROPOUT = 0.3

MIN_SAMPLES = 3200         # zero-pad very short/silent clips (0.2 s) so wav2vec2 does not crash

device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
processor = Wav2Vec2Processor.from_pretrained("facebook/wav2vec2-base-960h")


def load_encoder(adapter_path):
    # each adapter needs its OWN fresh base model: PeftModel.from_pretrained modifies
    # the base model in place, so sharing one base would stack the adapters
    base = Wav2Vec2Model.from_pretrained("facebook/wav2vec2-base-960h")
    base.config.apply_spec_augment = False
    enc = PeftModel.from_pretrained(base, adapter_path).to(device)
    enc.eval()
    return enc


# load the FROZEN encoders ONCE at startup (not per-request, too slow)
encoders = {}
for _voice, _path in ADAPTER_PATHS.items():
    if os.path.isdir(_path):
        encoders[_voice] = load_encoder(_path)
        print(f"loaded '{_voice}' adapter from {_path}")
    else:
        print(f"WARNING: no adapter folder for '{_voice}' at {_path}; that voice is disabled")
if DEFAULT_VOICE not in encoders:
    raise RuntimeError(f"default voice '{DEFAULT_VOICE}' adapter is missing: {ADAPTER_PATHS[DEFAULT_VOICE]}")

# in-memory storage of each user's enrollment data + trained classifier
# (fine for a demo; a real product would use a database)
user_data = {}       # { user_id: [ {phrase, audio_array}, ... ] }
user_models = {}     # { user_id: trained classifier }
user_voice = {}      # { user_id: "female" | "male" }  (which adapter this user's classifier was trained on)
all_transcripts_per_user = {}  # { user_id: [phrase1, phrase2, ...] }


def load_audio_from_upload(file_bytes):
    audio, sr = sf.read(io.BytesIO(file_bytes))

    # soundfile doesn't resample automatically like librosa.load(sr=16000) did,
    # so if the incoming audio isn't already 16kHz, resample it manually
    if sr != 16000:
        num_samples = int(len(audio) * 16000 / sr)
        audio = scipy.signal.resample(audio, num_samples)

    # soundfile can return stereo (2D) audio; wav2vec2 expects mono
    if audio.ndim > 1:
        audio = audio.mean(axis=1)

    return audio.astype(np.float32)


def get_hidden_states(audio_array, voice):
    """Run audio through the frozen encoder for this voice. Returns (1, time, 768).
    Used by BOTH /train and /predict so they preprocess identically."""
    if len(audio_array) < MIN_SAMPLES:
        audio_array = np.pad(audio_array, (0, MIN_SAMPLES - len(audio_array)))
    inputs = processor(audio_array, sampling_rate=16000, return_tensors="pt")
    input_values = inputs.input_values.to(device)
    with torch.no_grad():
        return encoders[voice](input_values).last_hidden_state


def collate(items):
    """items: list of (hidden_states[time, 768], label). Pads to the longest and returns a mask."""
    max_t = max(h.shape[0] for h, _ in items)
    dim = items[0][0].shape[1]
    x = torch.zeros(len(items), max_t, dim)
    mask = torch.zeros(len(items), max_t)
    for i, (h, _) in enumerate(items):
        x[i, :h.shape[0]] = h
        mask[i, :h.shape[0]] = 1
    labels = torch.tensor([label for _, label in items])
    return x, mask, labels


@app.get("/voices")
async def voices():
    return {"voices": sorted(encoders), "default": DEFAULT_VOICE}


@app.post("/enroll")
async def enroll(user_id: str = Form(...), phrase: str = Form(...), audio: UploadFile = File(...),
                 voice: Optional[str] = Form(None)):
    if voice is not None and voice not in encoders:
        return {"status": "error", "message": f"unknown voice '{voice}'. Available: {sorted(encoders)}"}
    if user_id in user_voice and voice is not None and voice != user_voice[user_id]:
        return {"status": "error",
                "message": f"profile '{user_id}' uses the '{user_voice[user_id]}' voice. Create a new profile to switch."}

    audio_bytes = await audio.read()
    audio_array = load_audio_from_upload(audio_bytes)

    if user_id not in user_voice:
        user_voice[user_id] = voice or DEFAULT_VOICE
    if user_id not in user_data:
        user_data[user_id] = []
    user_data[user_id].append({"phrase": phrase, "audio": audio_array})

    return {"status": "recorded", "phrase": phrase, "voice": user_voice[user_id],
            "total_recordings_for_phrase": sum(1 for e in user_data[user_id] if e["phrase"] == phrase)}


@app.post("/train")
async def train(user_id: str = Form(...)):
    if user_id not in user_data or len(user_data[user_id]) == 0:
        return {"status": "error", "message": "no enrollment data found"}

    voice = user_voice[user_id]
    entries = user_data[user_id]
    transcripts = sorted(set(e["phrase"] for e in entries))
    label_to_idx = {t: i for i, t in enumerate(transcripts)}
    all_transcripts_per_user[user_id] = transcripts

    # get embeddings for every enrolled recording using this user's frozen encoder
    embeddings = []
    for entry in entries:
        hidden_states = get_hidden_states(entry["audio"], voice).squeeze(0).cpu()
        embeddings.append((hidden_states, label_to_idx[entry["phrase"]]))

    # train small classifier (mini-batches with padding + mask)
    model_head = PhraseClassifier(num_classes=len(transcripts), dropout=HEAD_DROPOUT).to(device)
    optimizer = torch.optim.Adam(model_head.parameters(), lr=LEARNING_RATE, weight_decay=WEIGHT_DECAY)
    criterion = torch.nn.CrossEntropyLoss()

    model_head.train()
    for epoch in range(EPOCHS):
        order = np.random.permutation(len(embeddings))
        for i in range(0, len(order), BATCH_SIZE):
            batch = [embeddings[j] for j in order[i:i + BATCH_SIZE]]
            x, mask, labels = collate(batch)
            x, mask, labels = x.to(device), mask.to(device), labels.to(device)
            optimizer.zero_grad()
            loss = criterion(model_head(x, mask), labels)
            loss.backward()
            optimizer.step()

    model_head.eval()   # turn dropout OFF for prediction
    user_models[user_id] = model_head
    return {"status": "trained", "voice": voice, "num_phrases": len(transcripts),
            "num_recordings": len(entries), "epochs": EPOCHS}


@app.post("/predict")
async def predict(user_id: str = Form(...), audio: UploadFile = File(...)):
    if user_id not in user_models:
        return {"status": "error", "message": "user not trained yet"}

    audio_bytes = await audio.read()
    audio_array = load_audio_from_upload(audio_bytes)

    # must use the same adapter this user's classifier was trained with
    hidden_states = get_hidden_states(audio_array, user_voice[user_id]).to(device)
    with torch.no_grad():
        logits = user_models[user_id](hidden_states)
        probs = torch.softmax(logits, dim=1)
        top5 = probs.topk(min(5, probs.shape[1]), dim=1)

    transcripts = all_transcripts_per_user[user_id]
    predictions = [
        {"phrase": transcripts[idx], "confidence": float(conf)}
        for conf, idx in zip(top5.values[0].tolist(), top5.indices[0].tolist())
    ]
    return {"predictions": predictions}
