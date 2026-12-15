# Geiru Clown Creator

*Formerly Geiru Audio Splitter. Workflows saved with the old name still load.*

A ComfyUI node for making long MiniMax H3 videos with one long audio track. Load or record the audio, edit it, and split it into H3-length clips. Each run gives out the clip for the current shot, as plain audio and as a masked audio latent that's ready for the sampler.

It's a panel that sits in your workflow and works with buttons.

## Why I made it
I made this to help others create videos like the ones I make of Geiru Toneido, the character I regularly post with, using MiniMax H3. H3 makes short clips, so a long video with one continuous voice or song has to be built shot by shot, and each shot needs the right piece of the audio, cut to H3's frame lengths.

I was doing that with my own [audio splitter workflow](https://github.com/roycho87/workflows/tree/main/workflows/minimax_continuous_audio_splitter). This node is based on that workflow and uses the same clip math.

I made it so that anybody can do the same thing, by putting a voice recorder, a voice changer, an audio editor, transcription and the clip splitting all into one node that you can download for free.

---

## Install

Clone into `ComfyUI/custom_nodes` and restart ComfyUI:

```
cd ComfyUI/custom_nodes
git clone https://github.com/roycho87/geiru_audio_splitter
```

No extra Python packages are needed.

**Optional**
- **[TTS Audio Suite](https://github.com/diodiogod/TTS-Audio-Suite)** by diodiogod, for the voice changer.
- **[TrentNodes](https://github.com/TrentHunter82/TrentNodes)** by Trent, for the Transcribe button.
- **[Geiru Context Suite](https://github.com/roycho87/geiru_context_suite)**, so the node can read the shot number from the Geiru Shot Counter by itself.

Without them, those buttons tell you what's missing. Everything else works.

---

## How it works
1. Load an audio file or a video from your input folder (a video's sound is pulled out for you), or record from your mic. Click the file name to search your input folder.
2. Set the clip length and overlap. Both snap to H3's frame grid (5 + 17n frames at 24 fps).
3. The timeline shows where every clip falls. The last clip is padded with silence.
4. Press **Run** in ComfyUI. The node finds the shot number from the **Geiru Shot Counter** and gives out that shot's clip. You can also wire a number into `shot_number`.

**Split and save** writes every clip to `output/geiru_clips/<split name>/` as FLAC files. Audio is always made stereo, since H3 is stereo.

**Open clips folder** opens that folder once the clips have been saved.

**Export** saves the whole edited track as one file, not split, to `output/geiru_audio_exports/`.

**Save edit** and **Load edit** keep an edit under a name so you can come back to it later: the audio file, every cut, track and clip, the unlocked stretches and the voice changer settings. Load edit works on an empty node. Saved edits live in `input/geiru_audio/sessions/` and point at the audio files in your input folder, so leave those where they are. Each time you press Done, an autosave is also kept, and loading that file again offers to restore it.

---

## Inputs

| Input | What it's for |
|---|---|
| shot_number (optional) | Which shot's clip to give out. Leave it empty to use the Geiru Shot Counter. |
| latent (optional) | The latent on its way to the sampler, from your video latent node (for example MiniMax H3 Reference To Video). |

## Outputs

| Output | What it is | Connect to |
|---|---|---|
| audio | This shot's clip, stereo | Preview Audio, Save Audio, a video save node |
| audio_latent | The clip as an H3 audio latent, locked except the parts you unlocked | LTXVConcatAVLatent, if you join picture and sound yourself |
| frame_count | The clip's length in frames | The length input of your video latent node |
| text | The words spoken in this shot's clip, after Transcribe | A prompt box or a find-and-replace text node |
| latent | Your incoming latent with its sound swapped for this clip | The sampler's latent input |

**The easy way:** wire your video latent into `latent` and take `latent` out to the sampler. The node encodes the clip with the audio VAE (MiniMax H3 audio VAE by default), masks it, and joins it for you.

**Bypass:** tick Bypass to switch the node off. The latent passes straight through, so the rest of the workflow runs as normal.

---

## The editor (✂ Edit)
A small multi-track audio editor:
- Tracks with mute and solo. Only the tracks you can hear get split.
- Add a track, record onto a new track, or drop a file onto a track.
- **Razor** cuts a clip, **Duplicate track** copies a track.
- Drag a clip to move it, drag its edges to trim, and drag its top corners to fade. The mouse pointer shows what a click will do.
- **Alt+drag** copies a clip, **Ctrl+drag** slips the sound inside it.
- Ripple delete, Insert space and Trim to selection work on the main track. **Silence** works on the track you're working in (click a track's name to pick it).
- Drag across a track to select a stretch on it. On a clip, hold Shift and drag.
- **Clip volume** makes the selected clip louder or quieter in dB. The waveform grows and shrinks with it, and turns red where it's too loud.
- **Unlock** a stretch to have MiniMax remake just that part of the sound. It shows pink on the timeline. Everything else stays locked.
- **Crossfade all** sets the fade at every edit point.
- Undo and redo.
- **Voice changer** sidebar converts a voice with ChatterBox, onto a new track or in place. It converts the selected clip, or else the track you picked, or else Main. Drop a file on the sidebar to use it as the target voice. While it runs, Convert becomes a Stop button.

**Keys:** Space play · Ctrl+Z / Ctrl+Y undo / redo · Ctrl+X / C / V cut, copy, paste · Delete · W razor · I / O mark in / out · F fit · Home start · hold Shift while scrubbing to snap

Press **Done** to keep your edits. The split uses the edited version.

---

## Transcribe
Runs Whisper on the full audio and on each clip by itself. It runs in the background and shows its progress, so long audio doesn't time out. The words show as captions on the timeline, and the `text` output gives the current shot's words. Split and save also writes a `.txt` file for each clip, plus `transcript_timed.txt` with timings.

**Chunk transcript at silence** (recommended when the audio is longer than 3 minutes): the full audio is transcribed in pieces of up to 28 seconds, cut at its quiet spots so no word is cut, then put back together with the right times. Each clip still gets its own transcript either way.

---

## Credits
- **[Nekodificador](https://github.com/Nekodificador/ComfyUI-NKD-Preview-Tools)**: the editor's layout follows his NKD Audio Timeline (GPL-3.0).
- **[diodiogod](https://github.com/diodiogod/TTS-Audio-Suite)**: the ChatterBox voice changer comes from TTS Audio Suite.
- **[Trent](https://github.com/TrentHunter82/TrentNodes)**: Transcribe runs TrentNodes' Transcribe Lyrics (Whisper) node.
- **[Adudeguyman](https://github.com/Adudeguyman/ComfyUI-Fantastic-MiniMaxH3-PromptBuilder)**: the file loader ideas come from Fantastic MiniMax H3 Prompt Builder.

Made by roycho87 with Claude.

## License
GPL-3.0
