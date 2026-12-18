# Third-party licenses

Geiru Audio Splitter builds in code from these projects. Thank you to all of them.

## Whisper code, from TrentNodes by Trent
https://github.com/TrentHunter82/TrentNodes (geiru_audio_tools/whisper.py)

```
MIT License

Copyright (c) 2025 Trent

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## ChatterBox voice changer code, from TTS Audio Suite by diodiogod
https://github.com/diodiogod/TTS-Audio-Suite (geiru_audio_tools/chatterbox/, geiru_audio_tools/voice.py)

```
MIT License

Copyright (c) 2025 Shmuel Ronen

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

The ChatterBox model and code are by Resemble AI (MIT): https://github.com/resemble-ai/chatterbox .
Some files in geiru_audio_tools/chatterbox/models/s3gen are modified from CosyVoice
(https://github.com/FunAudioLLM/CosyVoice) and keep their Apache-2.0 headers.

## Demucs, by Meta (MIT)
https://github.com/facebookresearch/demucs . Installed as a library (requirements.txt), not copied.
The way Separate runs it follows christian-byrne's audio-separation-nodes-comfyui:
https://github.com/christian-byrne/audio-separation-nodes-comfyui
