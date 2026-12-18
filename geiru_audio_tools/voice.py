# The ChatterBox voice changer, built into Geiru Audio Splitter.
# The model code in chatterbox/models comes from TTS Audio Suite by diodiogod (Shmuel Ronen), MIT,
# https://github.com/diodiogod/TTS-Audio-Suite , which carries ChatterBox by Resemble AI (MIT) and parts of
# CosyVoice (Apache-2.0, headers kept in those files). This file follows TTS Audio Suite's engines/chatterbox/vc.py.
# Licenses: THIRD_PARTY_LICENSES.md.
import os
import warnings

import torch

REPO_ID = "ResembleAI/chatterbox"
_model = {"vc": None, "device": None}


def _files():
    """s3gen weights (and conds) for the English model: TTS Audio Suite's folder if it's there, else the Hugging Face cache."""
    import folder_paths
    local = os.path.join(folder_paths.models_dir, "TTS", "chatterbox", "English")
    for nm in ("s3gen.safetensors", "s3gen.pt"):
        p = os.path.join(local, nm)
        if os.path.isfile(p):
            return p
    from huggingface_hub import hf_hub_download
    for nm in ("s3gen.safetensors", "s3gen.pt"):
        try:
            return hf_hub_download(REPO_ID, nm)
        except Exception as e:
            last = e
    raise RuntimeError(f"Couldn't get the ChatterBox voice model from {REPO_ID}: {last}")


def load(device=None):
    if device in (None, "auto"):
        device = "cuda" if torch.cuda.is_available() else "cpu"
    if _model["vc"] is not None and _model["device"] == device:
        return _model["vc"]
    from .chatterbox.models.s3gen import S3Gen
    path = _files()
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        if path.endswith(".safetensors"):
            from safetensors.torch import load_file
            state = load_file(path, device="cpu")
        else:
            state = torch.load(path, map_location="cpu", weights_only=True)
        s3 = S3Gen()
        s3.load_state_dict(state, strict=False)
        s3.to(device).eval()
    _model.update(vc=s3, device=device)
    return s3


def unload():
    _model.update(vc=None, device=None)
    import gc
    gc.collect()
    if torch.cuda.is_available():
        torch.cuda.empty_cache()


def _mono(w, sr, to_sr):
    import torchaudio
    w = w.float()
    if w.dim() == 2:
        w = w.mean(0)
    if sr != to_sr:
        w = torchaudio.functional.resample(w, sr, to_sr)
    return w


def convert(src, src_sr, tgt, tgt_sr, device=None):
    """Convert one stretch of audio (tensor [C, N]) to the target voice. Returns (mono tensor [1, N], sample rate)."""
    from .chatterbox.models.s3tokenizer import S3_SR
    from .chatterbox.models.s3gen import S3GEN_SR
    s3 = load(device)
    dev = next(s3.parameters()).device
    ref = _mono(tgt, tgt_sr, S3GEN_SR)[: 10 * S3GEN_SR]          # ChatterBox listens to 10 s of the target voice
    with torch.inference_mode():
        ref_dict = s3.embed_ref(ref.numpy(), S3GEN_SR, device=dev)
        a16 = _mono(src, src_sr, S3_SR).to(dev)[None]
        tokens, _ = s3.tokenizer(a16)
        wav, _ = s3.inference(speech_tokens=tokens, ref_dict=ref_dict)
    return wav.squeeze(0).detach().cpu().unsqueeze(0), S3GEN_SR
