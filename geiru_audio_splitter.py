"""Geiru Audio Splitter.

Load one long audio file (or record it), edit it, split it into overlapping H3-length clips, and send out the clip
for the current shot, as plain audio and as an encoded audio latent with a noise mask (unlocked stretches are re-made
by MiniMax, the rest is locked). The clip length uses the same MiniMax H3 math as Roy's splitter workflows: 5 + 17k frames at 24 fps.
Clip N starts (N - 1) x (clip frames - overlap frames) frames in. A short last clip is padded with silence.

The node is run by its buttons (Split, Edit, Save to folder, Clear, Convert), like Geiru Window Director. ComfyUI's
Run only sends out the clip for the current shot. With nothing wired to shot_number it finds the Geiru Shot Counter
in the workflow and uses its number.

Edits (ripple delete, silence, inserted audio, crossfades) are made in the node's Edit screen. The browser renders
the edited audio to its own wav in input/geiru_audio/edited/; the file you loaded is never changed.

Loader ideas (drag and drop, preview, record) follow Adudeguyman's Fantastic H3 Prompt Builder media loader (MIT).
The voice changer is ChatterBox (Resemble AI, MIT), built in from TTS Audio Suite by diodiogod (Shmuel Ronen, MIT);
Transcribe is Whisper, built in from TrentNodes by Trent (MIT); Separate is Demucs (Meta, MIT), run the way
christian-byrne's audio separation nodes do. No other node pack is needed. Licenses: THIRD_PARTY_LICENSES.md.
"""
import hashlib
import json
import math
import os
import time
import shutil
import threading
import wave

import numpy as np
import torch

import folder_paths

FPS = 24
WHO = "Geiru Audio Splitter"
ROUTE = "/geiru_audio_splitter"
SUBFOLDER = "geiru_audio"            # uploads, recordings and converted voices live in input/geiru_audio/
SESS_DIR = "geiru_audio/sessions"     # input/geiru_audio/sessions/<name>.json: saved edit sessions (Save edit / Load edit)
EXPORT_DIR = "geiru_audio_exports"   # output/geiru_audio_exports/: the whole edited track as one file (Export), apart from the split clips
CLIPS_DIR = "geiru_clips"            # temp/geiru_clips/<split_name>/ and output/geiru_clips/<split_name>/

DEFAULT_VC = {
    "use": "original", "source": "", "target": "", "converted": "",
    "language": "English", "device": "auto", "exaggeration": 0.5, "temperature": 0.8, "cfg_weight": 0.5,
    "passes": 1, "chunk": 30, "chunk_method": "smart",
}


# ---------------------------------------------------------------- the H3 math (same as the splitter workflows)
def clip_frames(seconds):
    f = max(5, round(float(seconds) * FPS))
    return 5 + 17 * math.ceil((f - 5) / 17)


def layout(duration, seconds, overlap, count):
    """Clip list for a file of `duration` seconds: [(start_s, end_s, pad_s)], plus frames per clip."""
    L = clip_frames(seconds)
    step = L - int(overlap)
    if step <= 0:
        raise ValueError(f"{WHO}: overlap_frames ({overlap}) must be smaller than the clip ({L} frames).")
    total = round(duration * FPS)
    n = int(count) if int(count) > 0 else max(1, math.ceil(max(0, total - L) / step) + 1)
    clips = []
    for i in range(n):
        s = i * step / FPS
        e = s + L / FPS
        clips.append((s, e, max(0.0, e - duration)))
    return clips, L


# ---------------------------------------------------------------- files
def safe_name(n):
    s = "".join(c if (c.isalnum() or c in "-_.") else "_" for c in str(n).strip()).strip("._")
    return s or "clips"


def input_path(rel):
    if not rel:
        return None
    base = os.path.realpath(folder_paths.get_input_directory())
    p = os.path.realpath(os.path.join(base, rel))
    if not p.startswith(base + os.sep) or not os.path.isfile(p):
        return None
    return p


VIDEO_EXT = (".mp4", ".mov", ".mkv", ".webm", ".m4v", ".avi")


def extract_audio(rel):
    """A video in the input folder -> its sound as a wav in input/geiru_audio/extracted/ (made once, then reused).
    An audio file comes back unchanged."""
    p = input_path(rel)
    if not p:
        raise ValueError(f"{rel} isn't a file in ComfyUI's input folder.")
    if not p.lower().endswith(VIDEO_EXT):
        return rel
    key = hashlib.sha1(f"{rel}|{os.path.getmtime(p)}|{os.path.getsize(p)}".encode()).hexdigest()[:10]
    out_rel = f"{SUBFOLDER}/extracted/{os.path.splitext(os.path.basename(rel))[0][:60]}_{key}.wav"
    out = os.path.join(folder_paths.get_input_directory(), out_rel)
    if not os.path.isfile(out):
        try:
            w, sr = load_audio(p)
        except Exception as e:
            raise ValueError(f"Couldn't read the sound in {os.path.basename(rel)}: {e}")
        if w.numel() == 0:
            raise ValueError(f"{os.path.basename(rel)} has no sound.")
        save_wav(out, w, sr)
    return out_rel


def to_stereo(w):
    """H3 is stereo native: mono is copied to both sides; more than two channels keep the first two."""
    if w.dim() == 1:
        w = w.unsqueeze(0)
    if w.shape[0] == 1:
        return w.repeat(2, 1)
    return w[:2]


def load_audio(path):
    """-> (waveform [2, T] float32 tensor, sample_rate). Always stereo."""
    w, sr = _load_audio_any(path)
    return to_stereo(w), sr


_dur_cache = {}


def durations(rels):
    """Length in seconds of each file in the input folder (read from its header, cached). None if unreadable."""
    import av
    out = {}
    for rel in rels[:400]:
        p = input_path(str(rel))
        if not p:
            out[rel] = None
            continue
        key = (p, os.path.getmtime(p))
        if key not in _dur_cache:
            d = None
            try:
                with av.open(p) as c:
                    st = c.streams.audio[0] if c.streams.audio else None
                    if st is not None and st.duration and st.time_base:
                        d = float(st.duration * st.time_base)
                    elif c.duration:
                        d = c.duration / 1e6
            except Exception:
                d = None
            _dur_cache[key] = d
        out[rel] = None if _dur_cache[key] is None else round(_dur_cache[key], 2)
    return out


def _load_audio_any(path):
    try:
        import torchaudio
        w, sr = torchaudio.load(path)
        return w.float(), int(sr)
    except Exception:
        pass
    import av                                   # ComfyUI itself needs PyAV, so it's always there
    with av.open(path) as c:
        st = c.streams.audio[0]
        sr = st.rate or 44100
        layout_name = "stereo" if (st.channels or 1) >= 2 else "mono"
        rs = av.AudioResampler(format="fltp", layout=layout_name, rate=sr)
        parts = []
        for frame in c.decode(st):
            for f in rs.resample(frame):
                parts.append(f.to_ndarray())
        for f in rs.resample(None):
            parts.append(f.to_ndarray())
    if not parts:
        raise ValueError(f"{WHO}: no sound found in {os.path.basename(path)}")
    return torch.from_numpy(np.concatenate(parts, axis=1).astype(np.float32)), int(sr)


def save_wav(path, waveform, sr):
    w = waveform.detach().cpu().float().clamp(-1, 1).numpy()      # [C, T]
    pcm = (w.T * 32767.0).astype("<i2")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with wave.open(path, "wb") as f:
        f.setnchannels(w.shape[0])
        f.setsampwidth(2)
        f.setframerate(int(sr))
        f.writeframes(pcm.tobytes())


def save_clip(path_no_ext, waveform, sr):
    """A split clip as FLAC (lossless, about half the size of a wav, exact timing). Falls back to wav. -> file name."""
    try:
        import av
        w = waveform.detach().cpu().float().clamp(-1, 1).numpy()
        pcm = (w * 32767.0).astype("<i2")                         # [C, T]
        layout = "mono" if pcm.shape[0] == 1 else "stereo"
        if pcm.shape[0] > 2:
            pcm = pcm[:2]
        path = path_no_ext + ".flac"
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with av.open(path, "w", format="flac") as c:
            st = c.add_stream("flac", rate=int(sr), layout=layout)
            st.format = "s16"
            frame = av.AudioFrame.from_ndarray(pcm.T.reshape(1, -1).copy(), format="s16", layout=layout)
            frame.sample_rate = int(sr)
            for pkt in st.encode(frame):
                c.mux(pkt)
            for pkt in st.encode(None):
                c.mux(pkt)
        return os.path.basename(path)
    except Exception as e:
        print(f"[{WHO}] couldn't write FLAC ({e}), writing wav instead")
        save_wav(path_no_ext + ".wav", waveform, sr)
        return os.path.basename(path_no_ext) + ".wav"


def cut(waveform, sr, s, e):
    """Samples from s to e seconds; past the end of the file is silence."""
    a, b = round(s * sr), round(e * sr)
    part = waveform[:, a:min(b, waveform.shape[1])]
    need = b - a
    if part.shape[1] < need:
        part = torch.cat([part, torch.zeros(waveform.shape[0], need - part.shape[1])], dim=1)
    return part


def parse_vc(vc_state):
    try:
        d = json.loads(vc_state or "{}")
    except Exception:
        d = {}
    out = dict(DEFAULT_VC)
    if isinstance(d, dict):
        out.update({k: v for k, v in d.items() if k in DEFAULT_VC})
    return out


def parse_edit(edit_state):
    try:
        d = json.loads(edit_state or "{}")
    except Exception:
        d = {}
    return d if isinstance(d, dict) else {}


def unlock_ranges(edit):
    out = []
    for r in edit.get("unlocks") or []:
        try:
            a, b = float(r[0]), float(r[1])
            if b > a:
                out.append((a, b))
        except Exception:
            pass
    return out


def split_source(audio_file, vc, edit=None):
    """The file the clips come from: the converted voice when 'Converted' is picked, then the edited version of it
    when the Edit screen made one."""
    if vc.get("use") == "converted":
        rel = vc.get("converted")
        p = input_path(rel)
        if not p:
            raise ValueError(f"{WHO}: 'Split from' is set to Converted, but there's no converted voice yet. "
                             "Open the voice changer and press Convert, or switch back to Original.")
    else:
        rel = audio_file
        p = input_path(rel)
        if not p:
            raise ValueError(f"{WHO}: no audio loaded. Load or record a file on the node.")
    edit = edit or {}
    if edit.get("rendered"):
        if edit.get("base") != rel:
            raise ValueError(f"{WHO}: the edits were made on a different file ({os.path.basename(str(edit.get('base')))}). "
                             "Open the node's Edit screen and press Done so it re-makes the edited audio.")
        ep = input_path(edit.get("rendered"))
        if not ep:
            raise ValueError(f"{WHO}: the edited audio file is missing. Open the Edit screen and press Done.")
        return ep
    return p


# ---------------------------------------------------------------- saved edit sessions
def _sess_dir():
    d = os.path.join(folder_paths.get_input_directory(), *SESS_DIR.split("/"))
    os.makedirs(d, exist_ok=True)
    return d


def _sess_path(name):
    """A session's file. The name is cleaned, and the path must stay inside the sessions folder."""
    n = "".join(c if (c.isalnum() or c in " -_.") else "_" for c in str(name or "")).strip(" ._")[:80]
    if not n:
        raise ValueError("Give the edit a name.")
    d = os.path.realpath(_sess_dir())
    p = os.path.realpath(os.path.join(d, n + ".json"))
    if os.path.dirname(p) != d:
        raise ValueError("That name can't be used.")
    return n, p


def session_files(data):
    """Every audio file a session points at: Main, each clip, the target voice."""
    files = [str(data.get("audio_file") or "")]
    files += [str(b.get("rel") or "") for b in (data.get("edit") or {}).get("blocks") or [] if isinstance(b, dict)]
    t = (data.get("vc") or {}).get("target")
    if t:
        files.append(str(t))
    out = []
    for f in files:
        if f and f not in out:
            out.append(f)
    return out


def session_list():
    out = []
    d = _sess_dir()
    for fn in os.listdir(d):
        if not fn.endswith(".json"):
            continue
        p = os.path.join(d, fn)
        try:
            with open(p, "r", encoding="utf-8") as f:
                data = json.load(f)
            e = data.get("edit") or {}
            out.append({"name": fn[:-5], "file": os.path.basename(str(data.get("audio_file") or "")), "auto": bool(data.get("auto")),
                        "tracks": len(e.get("tracks") or []), "clips": len(e.get("blocks") or []), "mtime": os.path.getmtime(p)})
        except Exception:
            continue
    out.sort(key=lambda x: -x["mtime"])
    return out


def session_save(name, data, overwrite=False):
    n, p = _sess_path(name)
    if not isinstance(data, dict) or not data.get("audio_file"):
        raise ValueError("There's nothing to save yet. Load audio first.")
    if os.path.exists(p) and not overwrite:
        return {"ok": False, "exists": True, "name": n, "error": f'There is already a saved edit called "{n}".'}
    data = dict(data)
    data["v"] = 1
    data["saved"] = time.strftime("%Y-%m-%d %H:%M:%S")
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f)
    os.replace(tmp, p)                                       # never leaves a half-written session
    return {"ok": True, "name": n}


def session_load(name):
    n, p = _sess_path(name)
    if not os.path.exists(p):
        return {"ok": False, "error": f'No saved edit called "{n}".'}
    with open(p, "r", encoding="utf-8") as f:
        data = json.load(f)
    missing = [f for f in session_files(data) if not input_path(f)]
    return {"ok": True, "name": n, "data": data, "missing": missing}


def clips_folder(split_name):
    """Where Split and save puts this split's clips: output/geiru_clips/<split name>/. Never anywhere else."""
    return os.path.join(folder_paths.get_output_directory(), CLIPS_DIR, safe_name(split_name or "clips"))


def clips_saved(split_name):
    d = clips_folder(split_name)
    n = len([f for f in os.listdir(d) if f.endswith((".flac", ".wav"))]) if os.path.isdir(d) else 0
    return {"ok": True, "exists": n > 0, "count": n, "folder": f"output/{CLIPS_DIR}/{safe_name(split_name or 'clips')}/"}


def open_clips_folder(split_name):
    """Open the saved clips folder in the file manager of the computer ComfyUI runs on.
    Only ever that one folder: the path is built here from the split name, never taken from the request."""
    import subprocess
    import sys
    d = os.path.realpath(clips_folder(split_name))
    root = os.path.realpath(os.path.join(folder_paths.get_output_directory(), CLIPS_DIR))
    if os.path.dirname(d) != root or not os.path.isdir(d):
        return {"ok": False, "error": "There's no saved clips folder yet. Press Split and save first."}
    if sys.platform.startswith("win"):
        os.startfile(d)                                      # noqa: S606 (a folder we built ourselves, no shell)
    elif sys.platform == "darwin":
        subprocess.Popen(["open", d])
    else:
        subprocess.Popen(["xdg-open", d])
    return {"ok": True, "folder": f"output/{CLIPS_DIR}/{os.path.basename(d)}/"}


def export_track(b):
    """The whole track as it is now (edits and voice changes included) as ONE file, not split.
    Goes to output/geiru_audio_exports/, numbered so nothing is overwritten."""
    audio_file = str(b.get("audio_file") or "")
    vc, edit = b.get("vc"), b.get("edit")                     # the panel sends these as objects; a saved workflow has them as text
    vc = parse_vc(json.dumps(vc) if isinstance(vc, dict) else vc)
    edit = edit if isinstance(edit, dict) else parse_edit(edit)
    src = split_source(audio_file, vc, edit)
    w, sr = load_audio(src)
    name = safe_name(os.path.splitext(os.path.basename(audio_file or "audio"))[0]) or "audio"   # named after the loaded file
    dst = os.path.join(folder_paths.get_output_directory(), EXPORT_DIR)
    os.makedirs(dst, exist_ok=True)
    n = 1
    while any(os.path.exists(os.path.join(dst, f"{name}_{n:05d}{ext}")) for ext in (".flac", ".wav")):
        n += 1
    fn = save_clip(os.path.join(dst, f"{name}_{n:05d}"), w, sr)
    secs = w.shape[1] / sr
    print(f"[{WHO}] exported {fn} ({secs:.2f}s) to output/{EXPORT_DIR}/")
    return {"ok": True, "file": fn, "folder": f"output/{EXPORT_DIR}/", "seconds": round(secs, 2),
            "edited": os.path.realpath(src) != os.path.realpath(input_path(audio_file) or "")}


def temp_dir(name):
    return os.path.join(folder_paths.get_temp_directory(), CLIPS_DIR, safe_name(name))


def run_dir(name, src, L, overlap):
    """Run's temp folder for these settings: <split_name>_<key>. New settings (another file, an edit, a converted voice,
    another clip length or overlap) get a new folder, so earlier clips are never overwritten or mixed up."""
    key = hashlib.sha1(json.dumps([os.path.abspath(src), os.path.getmtime(src), int(L), int(overlap)]).encode()).hexdigest()[:8]
    d = temp_dir(name) + "_" + key
    if not os.path.isdir(d):
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, "settings.json"), "w", encoding="utf-8") as f:
            json.dump({"source": os.path.basename(src), "frames": int(L), "overlap": int(overlap)}, f)
    return d


_audio_cache = {}


def load_audio_cached(path):
    key = (path, os.path.getmtime(path))
    if key not in _audio_cache:
        _audio_cache.clear()                    # one file at a time is plenty
        _audio_cache[key] = load_audio(path)
    return _audio_cache[key]


def write_clips(audio_file, vc, seconds, overlap, count, name, edit=None):
    src = split_source(audio_file, vc, edit)
    w, sr = load_audio(src)
    dur = w.shape[1] / sr
    clips, L = layout(dur, seconds, overlap, count)
    d = temp_dir(name)
    if os.path.isdir(d):
        shutil.rmtree(d, ignore_errors=True)
    out = []
    for i, (s, e, pad) in enumerate(clips, 1):
        fn = save_clip(os.path.join(d, f"audio_{i:03d}"), cut(w, sr, s, e), sr)
        out.append({"i": i, "s": round(s, 4), "e": round(e, 4), "pad": round(pad, 4), "file": fn})
    tr = load_transcript(src, L, overlap)          # transcribed already: the words go next to each clip
    if tr and len(tr.get("clips", [])) == len(clips):
        for i, t in enumerate(tr["clips"], 1):
            with open(os.path.join(d, f"audio_{i:03d}.txt"), "w", encoding="utf-8") as f:
                f.write(t)
        with open(os.path.join(d, "transcript.txt"), "w", encoding="utf-8") as f:
            f.write(tr.get("full", ""))
        if tr.get("chunks"):                       # the same words with their times: start, end, text
            with open(os.path.join(d, "transcript_timed.txt"), "w", encoding="utf-8") as f:
                for a0, b0, t in tr["chunks"]:
                    f.write(f"{'' if a0 is None else round(a0, 2)}\t{'' if b0 is None else round(b0, 2)}\t{t}\n")
    with open(os.path.join(d, "split.json"), "w", encoding="utf-8") as f:
        json.dump({"source": os.path.basename(src), "frames": L, "clips": out}, f)
    return {"ok": True, "frames": L, "duration": round(dur, 4), "sample_rate": sr,
            "subfolder": f"{CLIPS_DIR}/{safe_name(name)}", "clips": out, "source": os.path.basename(src)}


# ---------------------------------------------------------------- shot number, VAE, latent
def find_shot(prompt):
    """The Geiru Shot Counter's number, worked out the way the counter does it. None if there's no counter."""
    try:
        import nodes
        for n in (prompt or {}).values():
            if n.get("class_type") != "H3ClownShotCounter":
                continue
            inp = n.get("inputs", {})
            cls = nodes.NODE_CLASS_MAPPINGS.get("H3ClownShotCounter")
            if inp.get("use_classic_counter", True) or cls is None:
                v = inp.get("shot_number", 1)
                return None if isinstance(v, (list, tuple)) else int(v)
            return int(cls._saved_shot(inp.get("latent_prefix", ""))) + 1
    except Exception as e:
        print(f"[{WHO}] couldn't read the Geiru Shot Counter: {e}")
    return None


def output_wired(prompt, unique_id, slot):
    for n in (prompt or {}).values():
        for v in n.get("inputs", {}).values():
            if isinstance(v, (list, tuple)) and len(v) == 2 and str(v[0]) == str(unique_id) and int(v[1]) == slot:
                return True
    return False


def vae_names():
    try:
        return list(folder_paths.get_filename_list("vae"))
    except Exception:
        return []


def _call_node(name, **kw):
    """Run one of ComfyUI's own nodes (old or new style) and return its first output."""
    import nodes
    cls = nodes.NODE_CLASS_MAPPINGS.get(name)
    if cls is None:
        raise RuntimeError(f"{WHO}: ComfyUI's {name} node wasn't found.")
    fn = getattr(cls, "FUNCTION", None)
    res = getattr(cls(), fn)(**kw) if fn else cls.execute(**kw)
    if isinstance(res, dict):
        res = res.get("result", res)
    res = getattr(res, "result", None) or getattr(res, "args", None) or res
    return res[0]


def _call_node_all(name, **kw):
    """Like _call_node, but every output."""
    import nodes
    cls = nodes.NODE_CLASS_MAPPINGS.get(name)
    if cls is None:
        raise RuntimeError(f"{WHO}: ComfyUI's {name} node wasn't found.")
    fn = getattr(cls, "FUNCTION", None)
    res = getattr(cls(), fn)(**kw) if fn else cls.execute(**kw)
    if isinstance(res, dict):
        res = res.get("result", res)
    return getattr(res, "result", None) or getattr(res, "args", None) or res


def join_av(av_latent, audio_latent):
    """Put this clip's (masked) audio latent into the incoming latent, the way the workflows do it by hand:
    LTXVSeparateAVLatent -> keep the video part -> LTXVConcatAVLatent with the new audio."""
    try:
        video, old_audio = _call_node_all("LTXVSeparateAVLatent", av_latent=av_latent)[:2]
    except RuntimeError:
        raise
    except Exception:
        video, old_audio = av_latent, None          # a plain video latent: nothing to take apart
    try:
        a, b = old_audio["samples"].shape[-1], audio_latent["samples"].shape[-1]
        if a != b:
            print(f"[{WHO}] note: the incoming latent's audio is {a} steps long and this clip's is {b}. "
                  "Check that clip_seconds matches the video length.")
    except Exception:
        pass
    return _call_node("LTXVConcatAVLatent", video_latent=video, audio_latent=audio_latent)


_vae_cache = {}
_latent_cache = {}


def get_vae(name):
    if name not in _vae_cache:
        _vae_cache.clear()
        _vae_cache[name] = _call_node("VAELoader", vae_name=name)     # the same loader the workflows use
    return _vae_cache[name]


def encode_clip(vae_name, part, sr, key):
    k = (vae_name,) + tuple(key)
    if k not in _latent_cache:
        if len(_latent_cache) > 8:
            _latent_cache.clear()
        lat = _call_node("VAEEncodeAudio", vae=get_vae(vae_name), audio={"waveform": part.unsqueeze(0), "sample_rate": sr})
        _latent_cache[k] = lat["samples"]
    return _latent_cache[k]


def clip_mask(samples, s, e, unlocks):
    """Noise mask along time (the last axis): 0 = locked (kept exactly), 1 = unlocked (MiniMax re-makes it)."""
    m = torch.zeros_like(samples)
    T = int(samples.shape[-1])
    n = 0
    for a, b in unlocks:
        a, b = max(a, s), min(b, e)
        if b <= a:
            continue
        i0 = max(0, min(T, int(math.floor((a - s) / (e - s) * T))))
        i1 = max(0, min(T, int(math.ceil((b - s) / (e - s) * T))))
        if i1 > i0:
            m[..., i0:i1] = 1.0
            n += 1
    return m, n


# ---------------------------------------------------------------- the node
class GeiruAudioSplitter:
    CATEGORY = "Geiru Audio Splitter"
    DESCRIPTION = ("Load or record one long audio file, edit it, split it into overlapping H3-length clips, and send out "
                   "the clip for the current shot: as plain audio (for a reference) and as an encoded audio latent whose "
                   "unlocked stretches MiniMax re-makes. Use the node's buttons to split, edit, save and clear; "
                   "ComfyUI's Run only sends out the current shot's clip. With nothing wired to shot_number it uses the "
                   "Geiru Shot Counter in the workflow. Built-in ChatterBox voice changer (from TTS Audio Suite by diodiogod), Whisper (from TrentNodes by Trent) and Demucs.")
    RETURN_TYPES = ("AUDIO", "LATENT", "INT", "STRING", "LATENT")
    RETURN_NAMES = ("audio", "audio_latent", "frame_count", "text", "latent")
    OUTPUT_TOOLTIPS = (
        "What it is: this shot's audio clip (stereo). The last clip is padded with silence to the full length. Silence when Bypass is on.\n"
        "Connect to: anything that takes AUDIO, like Preview Audio, Save Audio, or the audio input of a video save node.",
        "What it is: this shot's clip as an audio latent, made with the audio VAE picked on the node. It is locked (kept) except the "
        "stretches you unlocked in the editor, which get re-made. Empty when Bypass is on.\n"
        "Connect to: the audio_latent input of LTXVConcatAVLatent, if you join picture and sound yourself. "
        "You don't need it when you use the latent input and latent output.",
        "What it is: the clip's length in frames (5 + 17n at 24 fps).\n"
        "Connect to: the length (frames) input of the node that makes the video latent, so picture and sound are the same length.",
        "What it is: the words spoken in this shot's clip, after you press Transcribe. Empty until then, and when Bypass is on.\n"
        "Connect to: a text input, like a prompt box or a find-and-replace text node, to put the spoken line into the prompt.",
        "What it is: the latent from the latent input with its sound swapped for this shot's clip (locked the same way). "
        "With Bypass on, the latent input passes straight through unchanged.\n"
        "Connect to: the latent input of the sampler (SamplerCustomAdvanced's latent_image). "
        "Feed the latent input from the node that makes the video latent (MiniMax H3 Reference To Video).",
    )
    FUNCTION = "run"
    OUTPUT_NODE = False

    @classmethod
    def INPUT_TYPES(cls):
        vaes = vae_names()
        prefer = ("minimax_h3_audio_vae_fp32.safetensors",)          # Roy's H3 audio VAE; then any MiniMax audio VAE
        default_vae = next((v for v in prefer if v in vaes), None) or next(
            (v for v in vaes if "minimax" in v.lower() and "audio" in v.lower()), None) or next(
            (v for v in vaes if "h3" in v.lower() and "audio" in v.lower()), "none")
        return {
            "required": {
                "audio_file": ("STRING", {"socketless": True, "default": "", "tooltip": "Set by the node's loader."}),
                "audio_vae": (["none"] + vaes, {"socketless": True, "default": default_vae,
                                                "tooltip": "The H3 audio VAE, loaded inside the node for the audio_latent "
                                                           "output. none = only the audio output works."}),
                "clip_seconds": ("FLOAT", {"socketless": True, "default": 10.125, "min": 0.2, "max": 30.0, "step": 0.001, "round": 0.001,
                                           "tooltip": "Clip length in seconds. Snapped up to an H3 length "
                                                      "(5 + 17k frames at 24 fps): 10 s = 243 frames."}),
                "overlap_frames": ("INT", {"socketless": True, "default": 39, "min": 0, "max": 340, "step": 17,
                                           "tooltip": "Frames each clip shares with the clip before it "
                                                      "(5, 22, 39, 56...). Use the same overlap as Geiru Context."}),
                "number_of_clips": ("INT", {"socketless": True, "default": 0, "min": 0, "max": 999, "step": 1,
                                            "tooltip": "0 = auto: as many clips as the file fills."}),
                "split_name": ("STRING", {"socketless": True, "default": "clips",
                                          "tooltip": "Name of the clips' folder: temp/geiru_clips/<name>/, and "
                                                     "output/geiru_clips/<name>/ when you press Save to folder."}),
                "vc_state": ("STRING", {"socketless": True, "default": json.dumps(DEFAULT_VC), "tooltip": "Set by the voice changer."}),
                "edit_state": ("STRING", {"socketless": True, "default": "{}", "tooltip": "Set by the Edit screen."}),
            },
            "optional": {
                "shot_number": ("INT", {"forceInput": True,
                                        "tooltip": "Optional. Wire a number here to override the Geiru Shot Counter "
                                                   "the node finds by itself."}),
                "latent": ("LATENT", {"tooltip": "Optional. The latent on its way to the sampler (for example from MiniMax H3 "
                                                 "Reference To Video). The node puts this shot's masked audio into it "
                                                 "and sends it out of the latent output."}),
                "bypass": ("BOOLEAN", {"socketless": True, "default": False, "tooltip": "On: the node does nothing. The latent passes straight "
                                                                    "through, audio is silence, text is empty."}),
                "clip_frames": ("INT", {"forceInput": True,
                                        "tooltip": "Optional. The clip length in frames, wired from the same number that sets your video "
                                                   "length, so the two always match. Snapped to an H3 length (5 + 17n). It replaces "
                                                   "clip_seconds; the number arrives when you press Run, so the node's timeline shows it after a run."}),
                "context_overlap": ("INT", {"forceInput": True,
                                              "tooltip": "Optional. The overlap in frames, wired from the same number as Geiru Context's head "
                                                         "frames. It replaces overlap_frames; the number arrives when you press Run."}),
            },
            "hidden": {"prompt": "PROMPT", "unique_id": "UNIQUE_ID"},
        }

    @classmethod
    def IS_CHANGED(cls, **kw):
        return float("nan")          # the shot can change with nothing on this node changing; the node is cheap

    def run(self, audio_file, audio_vae, clip_seconds, overlap_frames, number_of_clips, split_name, vc_state,
            edit_state="{}", shot_number=None, latent=None, bypass=False, prompt=None, unique_id=None,
            clip_frames_in=None, context_overlap=None, **kw):
        if kw.get("clip_frames") is not None:
            clip_frames_in = kw["clip_frames"]
        wired = {}
        if clip_frames_in is not None and int(clip_frames_in) > 0:
            clip_seconds = int(clip_frames_in) / FPS
            wired["frames"] = clip_frames(clip_seconds)
        if context_overlap is not None and int(context_overlap) >= 0:
            overlap_frames = int(context_overlap)
            wired["overlap"] = overlap_frames
        if bypass:                                 # the bypass switch: safe values out, the latent untouched
            L = clip_frames(clip_seconds)
            silence = torch.zeros(1, 2, int(round(L / FPS * 44100)))
            print(f"[{WHO}] bypassed: latent passed through, audio is silence, text is empty")
            return {"ui": {"geiru_shot": [int(shot_number or 1)]},
                    "result": ({"waveform": silence, "sample_rate": 44100}, None, L, "", latent)}
        vc, edit = parse_vc(vc_state), parse_edit(edit_state)
        src = split_source(audio_file, vc, edit)
        w, sr = load_audio_cached(src)
        dur = w.shape[1] / sr
        clips, L = layout(dur, clip_seconds, overlap_frames, number_of_clips)
        if shot_number is not None:
            shot, how = int(shot_number), "wired"
        else:
            found = find_shot(prompt)
            shot, how = (found, "Geiru Shot Counter") if found is not None else (1, "no counter found, using 1")
        if shot < 1 or shot > len(clips):
            raise ValueError(f"{WHO}: shot {shot} is past the last clip. This file makes {len(clips)} clips "
                             f"of {L} frames ({clip_seconds} s, overlap {overlap_frames}).")
        s, e, pad = clips[shot - 1]
        part = cut(w, sr, s, e)
        lat_edit, lat_src, lat_part, lat_sr = edit.get("latent") if isinstance(edit.get("latent"), dict) else None, src, part, sr
        if lat_edit and lat_edit.get("rendered"):          # "Separate audio and latent output": the latent gets its own mix
            lp = input_path(lat_edit["rendered"])
            if not lp:
                raise ValueError(f"{WHO}: the latent output's audio is missing. Open the Edit screen and press Done.")
            lw, lsr = load_audio_cached(lp) if lp == src else load_audio(lp)
            lat_src, lat_part, lat_sr = lp, cut(lw, lsr, s, e), lsr   # the latent's mix keeps its own sample rate (the browser saves it at 48 kHz)
        try:                                       # Run keeps this shot's clip in temp too, in a folder for these settings
            d = run_dir(split_name, src, L, overlap_frames)
            save_clip(os.path.join(d, f"audio_{shot:03d}"), part, sr)
        except Exception as ex:
            print(f"[{WHO}] couldn't write the clip to temp: {ex}")
        a_lat, av_out, note = None, None, ""
        if output_wired(prompt, unique_id, 1) or latent is not None:
            if audio_vae == "none":
                raise ValueError(f"{WHO}: a latent is connected, but no audio VAE is picked. "
                                 "Pick the H3 audio VAE in the node's audio_vae box.")
            samples = encode_clip(audio_vae, lat_part, lat_sr, (lat_src, os.path.getmtime(lat_src), round(s, 4), round(e, 4)))
            mask, n = clip_mask(samples, s, e, unlock_ranges(lat_edit if lat_edit else edit))
            a_lat = {"samples": samples, "noise_mask": mask}
            if latent is not None:
                av_out = join_av(latent, a_lat)
            note = f", latent {tuple(samples.shape)} with {n} unlocked stretch(es)"
        print(f"[{WHO}] shot {shot} ({how}) -> clip {shot} of {len(clips)}: {s:.2f}-{e:.2f}s, {L} frames"
              + (f", {pad:.2f}s of silence at the end" if pad > 0.005 else "") + note)
        tr = load_transcript(src, L, overlap_frames)   # the words in this shot's clip, if Transcribe was pressed for these settings
        text = tr["clips"][shot - 1] if tr and shot - 1 < len(tr.get("clips", [])) else ""
        if not tr and output_wired(prompt, unique_id, 3):
            print(f"[{WHO}] the text output is connected, but this audio isn't transcribed at these settings. Press Transcribe on the node.")
        return {"ui": {"geiru_shot": [shot], "geiru_wired": [wired]},
                "result": ({"waveform": part.unsqueeze(0), "sample_rate": sr}, a_lat, L, text, av_out)}


def _tool(name):
    """The built-in tools (geiru_audio_tools/): Whisper from TrentNodes, the ChatterBox voice changer from TTS Audio Suite.
    Imported only when a button needs them, so a missing library never stops the node from loading."""
    import importlib
    if __package__:
        return importlib.import_module(f"{__package__}.geiru_audio_tools.{name}")
    return importlib.import_module(f"geiru_audio_tools.{name}")


# ---------------------------------------------------------------- separating a track into parts (Demucs, built in)
# Demucs by Meta (MIT). The way of running it follows christian-byrne's audio-separation-nodes-comfyui.
SEP_MODELS = ["htdemucs", "htdemucs_ft", "htdemucs_6s", "hdemucs_mmi", "mdx"]
SEP_PARTS = ["vocals", "drums", "bass", "other", "guitar", "piano", "instrumental"]
_sep_lock = threading.Lock()
_sep_job = {"running": False, "label": "", "error": None, "result": None, "started": 0.0, "id": 0}


def _demucs():
    try:
        from demucs.pretrained import get_model
        from demucs.apply import apply_model
    except Exception:
        raise RuntimeError("Demucs isn't installed in ComfyUI's Python. Restart ComfyUI after installing this node "
                           "(its requirements include demucs), or run: python -m pip install demucs")
    return get_model, apply_model


def stem_dir(rel, model):
    p = input_path(rel)
    key = hashlib.sha1(json.dumps([os.path.abspath(p), os.path.getmtime(p), model]).encode()).hexdigest()[:10]
    stem = os.path.splitext(os.path.basename(p))[0][:50]
    return f"{SUBFOLDER}/stems/{stem}_{model}_{key}"


def separate(rel, model="htdemucs", parts=("vocals",), progress=None):
    """Split one audio file into parts with Demucs. Each part is a wav the same length as the file, so it lines up
    with the timeline. Parts made before (same file, same model) are reused. Returns {part: input-relative path}."""
    if model not in SEP_MODELS:
        model = "htdemucs"
    parts = [x for x in parts if x in SEP_PARTS] or ["vocals"]
    if model != "htdemucs_6s":
        parts = [x for x in parts if x not in ("guitar", "piano")] or ["vocals"]
    p = input_path(rel)
    if not p:
        raise ValueError(f"{WHO}: the audio to separate is missing ({os.path.basename(str(rel))}).")
    sub = stem_dir(rel, model)
    outdir = os.path.join(folder_paths.get_input_directory(), sub)
    out = {x: f"{sub}/{x}.wav" for x in parts}
    if all(os.path.isfile(os.path.join(outdir, x + ".wav")) for x in parts):
        return out
    get_model, apply_model = _demucs()
    import comfy.model_management as mm
    w, sr = load_audio(p)
    if progress:
        progress(f"loading {model}")
    net = get_model(model)
    net.eval()
    dev = mm.get_torch_device()
    try:
        msr = int(net.samplerate)
        x = w.float()
        if sr != msr:
            import torchaudio
            x = torchaudio.functional.resample(x, sr, msr)
        ref = x.mean(0)
        mu, sd = ref.mean(), ref.std().clamp_min(1e-8)
        if progress:
            progress("separating")
        with torch.no_grad():
            src = apply_model(net.to(dev), ((x - mu) / sd)[None].to(dev), device=dev, split=True, overlap=0.25, progress=False)[0]
        src = (src * sd + mu).cpu()
        if sr != msr:
            import torchaudio
            src = torchaudio.functional.resample(src, msr, sr)
        src = src[..., : w.shape[1]]
        names = list(net.sources)
        got = {n: src[i] for i, n in enumerate(names)}
        if "instrumental" in parts:
            got["instrumental"] = sum(v for n, v in got.items() if n != "vocals")
        for x_ in parts:
            if x_ in got:
                save_wav(os.path.join(outdir, x_ + ".wav"), got[x_], sr)
        return {k: v for k, v in out.items() if k in got}
    finally:
        del net
        try:
            mm.soft_empty_cache()
        except Exception:
            pass


def separate_start(b):
    if not _sep_lock.acquire(blocking=False):
        return {"ok": True, "started": False, "running": True, "id": _sep_job["id"]}
    rel, model, parts = str(b.get("rel") or ""), str(b.get("model") or "htdemucs"), list(b.get("parts") or ["vocals"])
    _sep_job.update(running=True, label="", error=None, result=None, started=time.time(), id=_sep_job["id"] + 1)

    def work():
        try:
            _sep_job["result"] = {"parts": separate(rel, model, parts, progress=lambda t: _sep_job.update(label=t)), "model": model}
        except Exception as e:
            print(f"[{WHO}] separate failed: {e}")
            _sep_job["error"] = str(e)
        finally:
            _sep_job["running"] = False
            _sep_lock.release()

    threading.Thread(target=work, daemon=True, name="geiru-separate").start()
    return {"ok": True, "started": True, "running": True, "id": _sep_job["id"]}


def separate_status():
    j = _sep_job
    out = {"ok": True, "running": j["running"], "label": j["label"], "id": j["id"], "error": j["error"],
           "seconds": round(time.time() - j["started"], 1) if j["started"] else 0}
    if not j["running"] and j["result"] is not None:
        out["result"] = j["result"]
    return out


# ---------------------------------------------------------------- transcription (Whisper, built in from TrentNodes)
_tr_lock = threading.Lock()
# Transcribing runs in the background, and the panel asks how far it is. One long web request would time out on long audio.
_tr_job = {"running": False, "done": 0, "total": 0, "label": "", "error": None, "result": None, "started": 0.0, "id": 0}


def transcribe_start(b):
    """Start transcribing in the background. Returns straight away."""
    if not _tr_lock.acquire(blocking=False):
        return {"ok": True, "started": False, "running": True, "id": _tr_job["id"]}       # one is already going: follow that one
    try:
        args = (b.get("audio_file", ""), parse_vc(json.dumps(b.get("vc", {}))), parse_edit(json.dumps(b.get("edit", {}))),
                float(b.get("clip_seconds", 10)), int(b.get("overlap_frames", 39)), int(b.get("number_of_clips", 0)),
                str(b.get("model_id") or "openai/whisper-large-v3"), str(b.get("language") or "english"))
        chunk = bool(b.get("chunk"))
        vocals = bool(b.get("vocals"))
    except Exception:
        _tr_lock.release()
        raise
    _tr_job.update(running=True, done=0, total=0, label="", error=None, result=None, started=time.time(), id=_tr_job["id"] + 1)

    def work():
        try:
            _tr_job["result"] = transcribe(*args, progress=lambda i, n, label="": _tr_job.update(done=i, total=n, label=label), chunk=chunk, vocals=vocals)
            _tr_job["done"] = _tr_job["total"]
        except Exception as e:
            print(f"[{WHO}] transcribe failed: {e}")
            _tr_job["error"] = str(e)
        finally:
            _tr_job["running"] = False
            _tr_lock.release()

    threading.Thread(target=work, daemon=True, name="geiru-transcribe").start()
    return {"ok": True, "started": True, "running": True, "id": _tr_job["id"]}


def transcribe_status():
    j = _tr_job
    out = {"ok": True, "running": j["running"], "done": j["done"], "total": j["total"], "label": j["label"], "id": j["id"],
           "seconds": round(time.time() - j["started"], 1) if j["started"] else 0, "error": j["error"]}
    if not j["running"] and j["result"] is not None:
        out["result"] = j["result"]
    return out


def transcript_file(src, L, overlap):
    key = hashlib.sha1(json.dumps([os.path.abspath(src), os.path.getmtime(src), int(L), int(overlap)]).encode()).hexdigest()[:10]
    stem = os.path.splitext(os.path.basename(src))[0][:60]
    return os.path.join(folder_paths.get_input_directory(), SUBFOLDER, "transcripts", f"{stem}_{key}.json")


def load_transcript(src, L, overlap):
    """The saved transcript for this audio at this clip length and overlap, or None."""
    try:
        with open(transcript_file(src, L, overlap), encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None


FULL_CHUNK_OVER = 180.0     # seconds: past this, the panel recommends ticking "Chunk transcript at silence"
FULL_CHUNK_MAX = 28.0       # a piece is never longer than this (Whisper listens 30 s at a time)
FULL_CHUNK_MIN = 12.0       # ... and, except the last one, never shorter than this


def silence_chunks(w, sr, max_s=FULL_CHUNK_MAX, min_s=FULL_CHUNK_MIN):
    """Cut long audio into pieces at its quietest spots, so no word is cut. Returns [(start_s, end_s, has_sound)].
    Each cut is the quietest 0.2 s between min_s and max_s after the cut before it."""
    hop = max(1, int(sr * 0.05))                             # 50 ms steps
    mono = w.abs().amax(dim=0)
    n = mono.shape[0] // hop
    if n < 2:
        return [(0.0, w.shape[1] / sr, True)]
    lv = mono[: n * hop].reshape(n, hop).amax(dim=1)
    smooth = torch.nn.functional.avg_pool1d(lv.view(1, 1, -1), 4, stride=1, padding=2).view(-1)[:n]    # 0.2 s average
    floor = max(0.004, float(lv.max()) * 0.02)               # under this, a piece counts as silent and is skipped
    total, out, pos = w.shape[1] / sr, [], 0
    lo, hi = int(min_s / 0.05), int(max_s / 0.05)
    while n - pos > hi:
        cut_at = pos + lo + int(torch.argmin(smooth[pos + lo: pos + hi]))
        out.append((pos * 0.05, cut_at * 0.05, bool(lv[pos:cut_at].max() > floor)))
        pos = cut_at
    out.append((pos * 0.05, total, bool(lv[pos:].max() > floor)))
    return out


def transcribe(audio_file, vc, edit, seconds, overlap, count, model_id, language, progress=None, chunk=False, vocals=False):
    """Whisper on the full audio and on every clip by itself, with the Whisper code built in from TrentNodes'
    Transcribe Lyrics node (by Trent, MIT). With chunk on (the "Chunk transcript at silence" box), the full audio is transcribed
    in pieces cut at its quiet spots, and the pieces are put back together with their times. It's recommended for
    audio over FULL_CHUNK_OVER seconds. Every clip always gets its own pass.
    The model stays loaded between the calls and is freed after the last one."""
    wh = _tool("whisper")
    src = split_source(audio_file, vc, edit)
    w, sr = load_audio(src)
    if vocals:                                           # "Vocals only": Demucs takes the music out first, Whisper hears just the voice
        if progress:
            progress(0, 1, "taking out the music (Demucs)")
        root = folder_paths.get_input_directory()
        rel = os.path.relpath(src, root).replace(os.sep, "/") if os.path.abspath(src).startswith(os.path.abspath(root)) else None
        if rel is None:
            raise ValueError(f"{WHO}: Vocals only needs the audio in ComfyUI's input folder.")
        vp = input_path(separate(rel, "htdemucs", ["vocals"])["vocals"])
        w, _ = load_audio(vp)
    dur = w.shape[1] / sr
    clips, L = layout(dur, seconds, overlap, count)
    pieces = silence_chunks(w, sr) if chunk else [(0.0, dur, True)]
    pieces = [p for p in pieces if p[2]] or [(0.0, dur, True)]                      # silent pieces aren't sent to Whisper
    jobs = [("full", a, cut(w, sr, a, b) if len(pieces) > 1 else w) for a, b, _ in pieces]
    jobs += [("clip", 0.0, cut(w, sr, a, b)) for a, b, _ in clips]
    full_text, full_segs, clip_text = [], [], []
    done = False
    try:
        for i, (kind, t0, p) in enumerate(jobs):
            if progress:
                progress(i, len(jobs), (f"the full audio, part {i + 1} of {len(pieces)}" if len(pieces) > 1 else "the full audio")
                         if kind == "full" else f"clip {i - len(pieces) + 1} of {len(clips)}")
            last = i == len(jobs) - 1
            out = wh.transcribe_audio({"waveform": p.unsqueeze(0), "sample_rate": sr}, model_id, language, "transcribe", "auto", 1,
                                      not last)              # keep_model_loaded: off on the last call, to free the VRAM
            done = last
            text = str(out[0]).strip()
            if kind == "clip":
                clip_text.append(text)
                continue
            try:
                segs = json.loads(out[1]) if len(out) > 1 and out[1] else []
            except Exception:
                segs = []
            if text:
                full_text.append(text)
            plen = p.shape[1] / sr
            for c in segs:                                   # times inside the piece -> times in the full audio
                a, b = c.get("start"), c.get("end")
                if a is None:
                    continue
                a = min(max(0.0, float(a)), plen)
                b = min(max(a, float(b)), plen) if b is not None else plen
                full_segs.append([round(t0 + a, 3), round(t0 + b, 3), str(c.get("text", "")).strip()])
    finally:
        if not done:                                         # it stopped part way: free Whisper anyway
            try:
                wh.unload_whisper()
            except Exception:
                pass
    data = {"model": model_id, "language": language, "source": os.path.basename(src), "frames": int(L),
            "overlap": int(overlap), "full": " ".join(full_text), "clips": clip_text, "chunks": full_segs,
            "full_parts": len(pieces), "vocals_only": bool(vocals)}
    path = transcript_file(src, L, overlap)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print(f"[{WHO}] transcribed {os.path.basename(src)} with {model_id}: full audio" + (f" in {len(pieces)} parts" if len(pieces) > 1 else "") + f" + {len(clips)} clips")
    return data


# ---------------------------------------------------------------- the voice changer (ChatterBox, built in from TTS Audio Suite)
_vc_lock = threading.Lock()


def vc_check():
    """Can the built-in voice changer run here? -> '' or what's missing."""
    try:
        _tool("voice")
        import importlib
        importlib.import_module((__package__ + "." if __package__ else "") + "geiru_audio_tools.chatterbox.models.s3gen")
        return ""
    except Exception as e:
        return f"{type(e).__name__}: {e}"


def convert_voice(src_rel, tgt_rel, vc):
    """The ChatterBox voice changer, built in (from TTS Audio Suite by diodiogod, MIT). Long audio goes in pieces cut
    at its quiet spots (chunk length in seconds, 0 = all at once); passes > 1 runs the result through again, which
    sounds more like the target."""
    voice = _tool("voice")
    sp, tp = input_path(src_rel), input_path(tgt_rel)
    if not sp:
        raise RuntimeError("Load or record a source first.")
    if not tp:
        raise RuntimeError("Load or record a target voice first.")
    key = hashlib.sha1(json.dumps([src_rel, tgt_rel, os.path.getmtime(sp), os.path.getmtime(tp), "builtin1",
                                   {k: vc[k] for k in ("device", "passes", "chunk", "chunk_method")}],
                                  sort_keys=True).encode()).hexdigest()[:16]
    rel = f"{SUBFOLDER}/converted/{os.path.splitext(os.path.basename(src_rel))[0]}_{key}.wav"
    out = os.path.join(folder_paths.get_input_directory(), rel)
    if os.path.isfile(out):                     # same source, target and settings: reuse it
        return rel, True
    ws, srs = load_audio(sp)
    wt, srt = load_audio(tp)
    dev = None if str(vc.get("device", "auto")) == "auto" else str(vc["device"])
    chunk = float(vc.get("chunk") or 0)
    dur = ws.shape[1] / srs
    if chunk > 0 and dur > chunk:
        if str(vc.get("chunk_method")) == "fixed":
            n = int(math.ceil(dur / chunk))
            pieces = [(i * dur / n, (i + 1) * dur / n) for i in range(n)]
        else:
            pieces = [(a, b) for a, b, _ in silence_chunks(ws, srs, max_s=chunk, min_s=max(1.0, chunk * 0.5))]
    else:
        pieces = [(0.0, dur)]
    parts, osr = [], None
    try:
        for a, b in pieces:
            x, xs = cut(ws, srs, a, b), srs
            for _ in range(max(1, int(vc.get("passes") or 1))):
                x, xs = voice.convert(x, xs, wt, srt, dev)
            want = int(round((b - a) * xs))           # each piece keeps its own length, so the timing doesn't drift
            x = x[:, :want] if x.shape[1] >= want else torch.nn.functional.pad(x, (0, want - x.shape[1]))
            parts.append(x)
            osr = xs
    finally:
        voice.unload()
    w = torch.cat(parts, dim=1)
    save_wav(out, to_stereo(w), osr)
    return rel, False


# The voice changer runs in the background, so the panel can show how long it's been going and stop it.
_vc_job = {"running": False, "tid": None, "cancel": False, "stopped": False, "error": None, "result": None, "started": 0.0, "id": 0}
_vc_job_lock = threading.Lock()


def convert_start(vc):
    if not _vc_lock.acquire(blocking=False):
        return {"ok": False, "error": "A conversion is already running."}
    _vc_job.update(running=True, tid=None, cancel=False, stopped=False, error=None, result=None, started=time.time(), id=_vc_job["id"] + 1)

    def work():
        freed = []

        def free():                                          # exactly once, however the work ends
            if not freed:
                freed.append(1)
                _vc_job["running"] = False
                _vc_job["tid"] = None
                _vc_lock.release()

        try:
            try:
                _vc_job["tid"] = threading.get_ident()
                rel, cached = convert_voice(vc.get("source"), vc.get("target"), vc)
                if _vc_job["cancel"]:
                    _vc_job["stopped"] = True                # it finished just as Stop was pressed: the result isn't used
                else:
                    _vc_job["result"] = {"converted": rel, "cached": cached}
            except BaseException as e:                       # InterruptedError is what Stop sends
                if _vc_job["cancel"]:
                    _vc_job["stopped"] = True
                    print(f"[{WHO}] voice change stopped")
                else:
                    _vc_job["error"] = str(e) or type(e).__name__
                    print(f"[{WHO}] voice change failed: {e}")
            finally:
                with _vc_job_lock:                           # after this, Stop can no longer reach this thread
                    free()
            if _vc_job["stopped"]:
                try:
                    import gc
                    gc.collect()
                    if torch.cuda.is_available():
                        torch.cuda.empty_cache()             # hand back what the half-done pass was holding
                except Exception:
                    pass
        except BaseException:                                # a late Stop landing during the clean-up: nothing left to do
            _vc_job["stopped"] = True
        finally:
            free()

    threading.Thread(target=work, daemon=True, name="geiru-voice-changer").start()
    return {"ok": True, "started": True, "id": _vc_job["id"]}


def convert_stop():
    """Stop the running conversion. The model can't be asked nicely, so this raises InterruptedError inside the
    conversion's own thread (and only that thread); it lands within a moment, between two model steps."""
    import ctypes
    with _vc_job_lock:
        if not _vc_job["running"]:
            return {"ok": True, "running": False}
        _vc_job["cancel"] = True
        tid = _vc_job["tid"]
        if tid is not None:
            ctypes.pythonapi.PyThreadState_SetAsyncExc(ctypes.c_ulong(tid), ctypes.py_object(InterruptedError))
    return {"ok": True, "running": True}


def convert_status():
    j = _vc_job
    out = {"ok": True, "running": j["running"], "stopping": bool(j["running"] and j["cancel"]), "stopped": j["stopped"],
           "error": j["error"], "id": j["id"], "seconds": round(time.time() - j["started"], 1) if j["started"] else 0}
    if not j["running"] and j["result"]:
        out.update(j["result"])
    return out


# ---------------------------------------------------------------- routes for the buttons
try:
    import asyncio
    from aiohttp import web
    from server import PromptServer

    routes = PromptServer.instance.routes

    async def _body(request):
        try:
            return await request.json()
        except Exception:
            return {}

    @routes.post(ROUTE + "/split")
    async def _split(request):
        b = await _body(request)
        try:
            r = await asyncio.to_thread(write_clips, b.get("audio_file", ""), parse_vc(json.dumps(b.get("vc", {}))),
                                        b.get("clip_seconds", 10), b.get("overlap_frames", 39),
                                        b.get("number_of_clips", 0), b.get("split_name", "clips"),
                                        b.get("edit") if isinstance(b.get("edit"), dict) else {})
            return web.json_response(r)
        except Exception as e:
            return web.json_response({"ok": False, "error": str(e)})

    @routes.post(ROUTE + "/save")
    async def _save(request):
        b = await _body(request)
        name = safe_name(b.get("split_name", "clips"))
        src = temp_dir(name)
        if not os.path.isdir(src):
            return web.json_response({"ok": False, "error": "Nothing to save. Press Split first."})
        dst = os.path.join(folder_paths.get_output_directory(), CLIPS_DIR, name)
        os.makedirs(dst, exist_ok=True)
        n = 0
        for fn in sorted(os.listdir(src)):
            if fn.endswith((".flac", ".wav", ".txt")):
                shutil.copy2(os.path.join(src, fn), os.path.join(dst, fn))
                n += 1
        return web.json_response({"ok": True, "count": n, "folder": f"output/{CLIPS_DIR}/{name}/"})

    @routes.post(ROUTE + "/clips_saved")
    async def _clips_saved(request):
        b = await _body(request)
        try:
            return web.json_response(clips_saved(b.get("split_name")))
        except Exception as e:
            return web.json_response({"ok": False, "error": str(e)})

    @routes.post(ROUTE + "/open_clips")
    async def _open_clips(request):
        b = await _body(request)
        try:
            return web.json_response(open_clips_folder(b.get("split_name")))
        except Exception as e:
            return web.json_response({"ok": False, "error": str(e)})

    @routes.get(ROUTE + "/sessions")
    async def _sessions(request):
        try:
            return web.json_response({"ok": True, "sessions": session_list()})
        except Exception as e:
            return web.json_response({"ok": False, "error": str(e)})

    @routes.post(ROUTE + "/session_save")
    async def _session_save(request):
        b = await _body(request)
        try:
            return web.json_response(session_save(b.get("name"), b.get("data"), bool(b.get("overwrite"))))
        except Exception as e:
            return web.json_response({"ok": False, "error": str(e)})

    @routes.post(ROUTE + "/session_load")
    async def _session_load(request):
        b = await _body(request)
        try:
            return web.json_response(session_load(b.get("name")))
        except Exception as e:
            return web.json_response({"ok": False, "error": str(e)})

    @routes.post(ROUTE + "/export")
    async def _export(request):
        try:
            b = await _body(request)
            return web.json_response(await asyncio.to_thread(export_track, b))
        except Exception as e:
            return web.json_response({"ok": False, "error": str(e)})

    @routes.post(ROUTE + "/clear")
    async def _clear(request):
        b = await _body(request)
        base = temp_dir(b.get("split_name", "clips"))
        root, stem, n = os.path.dirname(base), os.path.basename(base), 0
        if os.path.isdir(root):
            for d in os.listdir(root):             # the Split folder and every Run folder for this split_name
                if d == stem or (d.startswith(stem + "_") and len(d) == len(stem) + 9):
                    shutil.rmtree(os.path.join(root, d), ignore_errors=True); n += 1
        return web.json_response({"ok": True, "folders": n})

    @routes.post(ROUTE + "/transcribe")
    async def _transcribe(request):
        b = await _body(request)
        try:
            return web.json_response(transcribe_start(b))
        except Exception as e:
            return web.json_response({"ok": False, "error": str(e)})

    @routes.post(ROUTE + "/separate")
    async def _separate(request):
        try:
            return web.json_response(separate_start(await request.json()))
        except Exception as e:
            return web.json_response({"ok": False, "error": str(e)})

    @routes.get(ROUTE + "/separate_status")
    async def _separate_status(request):
        return web.json_response(separate_status())

    @routes.get(ROUTE + "/transcribe_status")
    async def _transcribe_status(request):
        return web.json_response(transcribe_status())

    @routes.post(ROUTE + "/transcript")
    async def _transcript(request):
        b = await _body(request)
        try:
            src = split_source(b.get("audio_file", ""), parse_vc(json.dumps(b.get("vc", {}))), parse_edit(json.dumps(b.get("edit", {}))))
            data = load_transcript(src, clip_frames(float(b.get("clip_seconds", 10))), int(b.get("overlap_frames", 39)))
            return web.json_response({"ok": bool(data), **(data or {})})
        except Exception as e:
            return web.json_response({"ok": False, "error": str(e)})

    @routes.post(ROUTE + "/durations")
    async def _durations(request):
        b = await _body(request)
        try:
            return web.json_response({"ok": True, "d": await asyncio.to_thread(durations, list(b.get("files") or []))})
        except Exception as e:
            return web.json_response({"ok": False, "error": str(e)})

    @routes.post(ROUTE + "/extract")
    async def _extract(request):
        b = await _body(request)
        try:
            return web.json_response({"ok": True, "file": await asyncio.to_thread(extract_audio, str(b.get("file") or ""))})
        except Exception as e:
            return web.json_response({"ok": False, "error": str(e)})

    @routes.get(ROUTE + "/vc_available")
    async def _avail(request):
        why = await asyncio.to_thread(vc_check)
        return web.json_response({"ok": not why, "error": why})

    @routes.get(ROUTE + "/whisper_options")
    async def _wopts(request):
        try:
            wh = await asyncio.to_thread(_tool, "whisper")
            return web.json_response({"ok": True, "models": wh.model_choices(), "languages": wh.LANGUAGE_CHOICES})
        except Exception as e:
            return web.json_response({"ok": False, "error": str(e)})

    @routes.post(ROUTE + "/convert")
    async def _convert(request):
        b = await _body(request)
        try:
            return web.json_response(convert_start(parse_vc(json.dumps(b.get("vc", {})))))
        except Exception as e:
            return web.json_response({"ok": False, "error": str(e)})

    @routes.get(ROUTE + "/convert_status")
    async def _convert_status(request):
        return web.json_response(convert_status())

    @routes.post(ROUTE + "/convert_stop")
    async def _convert_stop(request):
        try:
            return web.json_response(convert_stop())
        except Exception as e:
            return web.json_response({"ok": False, "error": str(e)})
except Exception as _e:
    print(f"[{WHO}] button routes not loaded: {_e}")


NODE_CLASS_MAPPINGS = {"GeiruAudioSplitter": GeiruAudioSplitter}
NODE_DISPLAY_NAME_MAPPINGS = {"GeiruAudioSplitter": "Geiru Audio Splitter"}
