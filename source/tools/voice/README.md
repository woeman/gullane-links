# Hamish's voice

The game never synthesises speech. Every phrase Hamish can say is recorded in advance and shipped in `voice/hamish.voice`,
so he sounds the same on every device and works offline.

**You don't need any of this to build the game.** `npm run build` picks up `voice/hamish.voice` by itself. Without that file the
game builds and plays the same, only silent. Use these tools when Hamish's lines change.

## Whose voice is it?

Nobody's. `hamish-reference.flac` is synthetic: it was made with [Piper](https://github.com/OHF-Voice/piper1-gpl) using a mix of
three Scottish speaker settings from its VCTK model, so it matches no single speaker. Qwen3-TTS then speaks each phrase in that voice.

Credits that must stay in the game (Settings screen):
- CSTR VCTK Corpus, Centre for Speech Technology Research, University of Edinburgh, CC BY 4.0.
- Qwen3-TTS (Apache-2.0). The player uses `opus-decoder` (MIT).

## How a line becomes speech

`src/caddie/voice-script.js` splits a bubble into sentences and phrases, and swaps the parts that vary for recorded choices. Spoken distances
are rounded (143 yards is spoken as "about a hundred and forty yards"), while the bubble keeps the exact number. "Colin" is the only recorded name;
for anyone else the name is left out. A phrase with no recording is skipped.

## After changing any of Hamish's lines

```sh
cd source
node src/caddie/voice.test.js                                     # every line the game can produce maps to a listed phrase
node tools/voice/list-lines.mjs > /tmp/all.json
node tools/voice/list-lines.mjs --missing voice/hamish.voice > /tmp/new.json
python tools/voice/record.py /tmp/new.json CLIPS --model MODEL
python tools/voice/check.py  /tmp/new.json CLIPS /tmp/report.json --model WHISPER --redo 0.8
python tools/voice/record.py /tmp/new.json CLIPS --model MODEL --seed 500   # second take of the bad ones, then check again
python tools/voice/build-pack.py /tmp/all.json CLIPS voice/hamish.voice 14  # keeps the recordings that haven't changed
```

- `pip install qwen-tts faster-whisper soundfile`, and `ffmpeg` with libopus.
- MODEL is `Qwen/Qwen3-TTS-12Hz-0.6B-Base` and WHISPER is `Systran/faster-whisper-small.en`, both from Hugging Face.
- CLIPS is a folder of WAV files, one per phrase. It isn't in the repo, and doesn't need to be.
- `check.py` catches wrong or missing words. It can't judge the acting, so listen to anything important.
