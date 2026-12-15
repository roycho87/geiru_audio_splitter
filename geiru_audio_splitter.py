"""Geiru Clown Creator (was Geiru Audio Splitter; the internal name GeiruAudioSplitter is kept so old workflows still load).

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
The voice changer calls TTS Audio Suite's own ChatterBox Engine and Unified Voice Changer nodes, by diodiogod
(Shmuel Ronen, MIT). Nothing from TTS Audio Suite is copied; it has to be installed for the voice changer to work.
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
WHO = "Geiru Clown Creator"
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
    CATEGORY = "Geiru Clown Creator"
    DESCRIPTION = ("Load or record one long audio file, edit it, split it into overlapping H3-length clips, and send out "
                   "the clip for the current shot: as plain audio (for a reference) and as an encoded audio latent whose "
                   "unlocked stretches MiniMax re-makes. Use the node's buttons to split, edit, save and clear; "
                   "ComfyUI's Run only sends out the current shot's clip. With nothing wired to shot_number it uses the "
                   "Geiru Shot Counter in the workflow. Embedded ChatterBox voice changer from TTS Audio Suite by diodiogod.")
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
                "audio_file": ("STRING", {"default": "", "tooltip": "Set by the node's loader."}),
                "audio_vae": (["none"] + vaes, {"default": default_vae,
                                                "tooltip": "The H3 audio VAE, loaded inside the node for the audio_latent "
                                                           "output. none = only the audio output works."}),
                "clip_seconds": ("FLOAT", {"default": 10.125, "min": 0.2, "max": 30.0, "step": 0.001, "round": 0.001,
                                           "tooltip": "Clip length in seconds. Snapped up to an H3 length "
                                                      "(5 + 17k frames at 24 fps): 10 s = 243 frames."}),
                "overlap_frames": ("INT", {"default": 39, "min": 0, "max": 340, "step": 17,
                                           "tooltip": "Frames each clip shares with the clip before it "
                                                      "(5, 22, 39, 56...). Use the same overlap as Geiru Context."}),
                "number_of_clips": ("INT", {"default": 0, "min": 0, "max": 999, "step": 1,
                                            "tooltip": "0 = auto: as many clips as the file fills."}),
                "split_name": ("STRING", {"default": "clips",
                                          "tooltip": "Name of the clips' folder: temp/geiru_clips/<name>/, and "
                                                     "output/geiru_clips/<name>/ when you press Save to folder."}),
                "vc_state": ("STRING", {"default": json.dumps(DEFAULT_VC), "tooltip": "Set by the voice changer."}),
                "edit_state": ("STRING", {"default": "{}", "tooltip": "Set by the Edit screen."}),
            },
            "optional": {
                "shot_number": ("INT", {"forceInput": True,
                                        "tooltip": "Optional. Wire a number here to override the Geiru Shot Counter "
                                                   "the node finds by itself."}),
                "latent": ("LATENT", {"tooltip": "Optional. The latent on its way to the sampler (for example from MiniMax H3 "
                                                 "Reference To Video). The node puts this shot's masked audio into it "
                                                 "and sends it out of the latent output."}),
                "bypass": ("BOOLEAN", {"default": False, "tooltip": "On: the node does nothing. The latent passes straight "
                                                                    "through, audio is silence, text is empty."}),
            },
            "hidden": {"prompt": "PROMPT", "unique_id": "UNIQUE_ID"},
        }

    @classmethod
    def IS_CHANGED(cls, **kw):
        return float("nan")          # the shot can change with nothing on this node changing; the node is cheap

    def run(self, audio_file, audio_vae, clip_seconds, overlap_frames, number_of_clips, split_name, vc_state,
            edit_state="{}", shot_number=None, latent=None, bypass=False, prompt=None, unique_id=None):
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
            samples = encode_clip(audio_vae, part, sr, (src, os.path.getmtime(src), round(s, 4), round(e, 4)))
            mask, n = clip_mask(samples, s, e, unlock_ranges(edit))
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
        return {"ui": {"geiru_shot": [shot]},
                "result": ({"waveform": part.unsqueeze(0), "sample_rate": sr}, a_lat, L, text, av_out)}


# ---------------------------------------------------------------- transcription (Whisper through TrentNodes)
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
    except Exception:
        _tr_lock.release()
        raise
    _tr_job.update(running=True, done=0, total=0, label="", error=None, result=None, started=time.time(), id=_tr_job["id"] + 1)

    def work():
        try:
            _tr_job["result"] = transcribe(*args, progress=lambda i, n, label="": _tr_job.update(done=i, total=n, label=label), chunk=chunk)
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


def transcribe(audio_file, vc, edit, seconds, overlap, count, model_id, language, progress=None, chunk=False):
    """Whisper on the full audio and on every clip by itself, with the Transcribe Lyrics (Whisper) node from
    TrentNodes (by Trent, MIT). With chunk on (the "Chunk transcript at silence" box), the full audio is transcribed
    in pieces cut at its quiet spots, and the pieces are put back together with their times. It's recommended for
    audio over FULL_CHUNK_OVER seconds. Every clip always gets its own pass.
    The model stays loaded between the calls and is freed after the last one."""
    import nodes
    cls = nodes.NODE_CLASS_MAPPINGS.get("TranscribeLyrics")
    if cls is None:
        raise RuntimeError("TrentNodes isn't installed (or didn't load), so Transcribe can't run.")
    src = split_source(audio_file, vc, edit)
    w, sr = load_audio(src)
    dur = w.shape[1] / sr
    clips, L = layout(dur, seconds, overlap, count)
    pieces = silence_chunks(w, sr) if chunk else [(0.0, dur, True)]
    pieces = [p for p in pieces if p[2]] or [(0.0, dur, True)]                      # silent pieces aren't sent to Whisper
    jobs = [("full", a, cut(w, sr, a, b) if len(pieces) > 1 else w) for a, b, _ in pieces]
    jobs += [("clip", 0.0, cut(w, sr, a, b)) for a, b, _ in clips]
    node, fn = cls(), getattr(cls, "FUNCTION", "transcribe")
    full_text, full_segs, clip_text = [], [], []
    done = False
    try:
        for i, (kind, t0, p) in enumerate(jobs):
            if progress:
                progress(i, len(jobs), (f"the full audio, part {i + 1} of {len(pieces)}" if len(pieces) > 1 else "the full audio")
                         if kind == "full" else f"clip {i - len(pieces) + 1} of {len(clips)}")
            last = i == len(jobs) - 1
            out = getattr(node, fn)({"waveform": p.unsqueeze(0), "sample_rate": sr}, model_id, language, "transcribe", "auto", 1,
                                    not last)                # keep_model_loaded: off on the last call, to free the VRAM
            done = last
            text = str(out[0]).strip()
            if kind == "clip":
                clip_text.append(text)
                continue
            try:
                segs = json.loads(out[2]) if len(out) > 2 and out[2] else []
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
                import sys
                unload = getattr(sys.modules.get(cls.__module__), "unload_whisper", None)
                if unload is None:
                    for mname, mod in list(sys.modules.items()):
                        if mname.endswith("whisper_wrapper") and hasattr(mod, "unload_whisper"):
                            unload = mod.unload_whisper
                            break
                if unload:
                    unload()
            except Exception:
                pass
    data = {"model": model_id, "language": language, "source": os.path.basename(src), "frames": int(L),
            "overlap": int(overlap), "full": " ".join(full_text), "clips": clip_text, "chunks": full_segs,
            "full_parts": len(pieces)}
    path = transcript_file(src, L, overlap)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print(f"[{WHO}] transcribed {os.path.basename(src)} with {model_id}: full audio" + (f" in {len(pieces)} parts" if len(pieces) > 1 else "") + f" + {len(clips)} clips")
    return data


# ---------------------------------------------------------------- the voice changer (TTS Audio Suite)
_vc_lock = threading.Lock()


def tts_nodes():
    import nodes
    m = nodes.NODE_CLASS_MAPPINGS
    return m.get("ChatterBoxEngineNode"), m.get("UnifiedVoiceChangerNode")


def convert_voice(src_rel, tgt_rel, vc):
    Eng, VC = tts_nodes()
    if not Eng or not VC:
        raise RuntimeError("TTS Audio Suite isn't installed (or didn't load), so the voice changer can't run.")
    sp, tp = input_path(src_rel), input_path(tgt_rel)
    if not sp:
        raise RuntimeError("Load or record a source first.")
    if not tp:
        raise RuntimeError("Load or record a target voice first.")
    key = hashlib.sha1(json.dumps([src_rel, tgt_rel, os.path.getmtime(sp), os.path.getmtime(tp),
                                   {k: vc[k] for k in ("language", "device", "exaggeration", "temperature",
                                                       "cfg_weight", "passes", "chunk", "chunk_method")}],
                                  sort_keys=True).encode()).hexdigest()[:16]
    rel = f"{SUBFOLDER}/converted/{os.path.splitext(os.path.basename(src_rel))[0]}_{key}.wav"
    out = os.path.join(folder_paths.get_input_directory(), rel)
    if os.path.isfile(out):                     # same source, target and settings: reuse it
        return rel, True
    ws, srs = load_audio(sp)
    wt, srt = load_audio(tp)
    engine = Eng().create_engine_adapter(vc["language"], vc["device"], float(vc["exaggeration"]),
                                         float(vc["temperature"]), float(vc["cfg_weight"]))[0]
    res = VC().convert_voice(engine, {"waveform": ws.unsqueeze(0), "sample_rate": srs},
                             {"waveform": wt.unsqueeze(0), "sample_rate": srt},
                             int(vc["passes"]), int(vc["chunk"]), str(vc["chunk_method"]))[0]
    w = res["waveform"]
    if w.dim() == 3:
        w = w[0]
    save_wav(out, w, res["sample_rate"])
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
        e, v = tts_nodes()
        return web.json_response({"ok": bool(e and v)})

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
NODE_DISPLAY_NAME_MAPPINGS = {"GeiruAudioSplitter": "Geiru Clown Creator"}
