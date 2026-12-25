"""Record phrases in Hamish's voice. Skips phrases that already have a file, so it can be stopped and restarted.

  python tools/voice/record.py lines.json clips/ --model path/to/Qwen3-TTS-12Hz-0.6B-Base [--seed 1]

About real time on four CPU cores, needs 8 GB of memory. Phrases are done in batches of similar length.
"""
import argparse, json, os, time

import numpy as np, soundfile as sf, torch
from qwen_tts import Qwen3TTSModel

from speakable import file_name, speakable

HERE = os.path.dirname(os.path.abspath(__file__))
BATCH, DECODE_BATCH, CONTEXT = 16, 4, 24  # CONTEXT: frames (2 s) of the reference kept when decoding


def load(path, threads):
    torch.set_num_threads(threads)
    model = Qwen3TTSModel.from_pretrained(path, device_map='cpu', dtype=torch.bfloat16)
    ref, rate = sf.read(os.path.join(HERE, 'hamish-reference.flac'), dtype='float32')
    text = open(os.path.join(HERE, 'hamish-reference.txt')).read().strip()
    prompt = model.create_voice_clone_prompt(ref_audio=(ref, rate), ref_text=text)
    # The library decodes the whole 25 s reference again for every phrase, which is slow and runs out of memory. Decode only its tail.
    cut = prompt[0].ref_code.shape[0] - CONTEXT
    codec = model.model.speech_tokenizer
    full = codec.decode

    def decode(items):
        items, out, sr = [{'audio_codes': i['audio_codes'][cut:]} for i in items], [], None
        for j in range(0, len(items), DECODE_BATCH):
            part = items[j:j + DECODE_BATCH]
            with torch.inference_mode():
                wavs, sr = full(part)
            for it, w in zip(part, wavs):
                per_frame = len(w) / it['audio_codes'].shape[0]
                out.append(np.concatenate([np.zeros(int(round(cut * per_frame)), w.dtype), w]))
        return out, sr

    codec.decode = decode
    return model, prompt


def main():
    a = argparse.ArgumentParser()
    a.add_argument('lines'), a.add_argument('clips'), a.add_argument('--model', required=True)
    a.add_argument('--seed', type=int, default=1), a.add_argument('--threads', type=int, default=4)
    a = a.parse_args()
    os.makedirs(a.clips, exist_ok=True)
    todo = sorted((l for l in json.load(open(a.lines)) if not os.path.exists(os.path.join(a.clips, file_name(l)))), key=len)
    if not todo:
        return print('nothing to record')
    model, prompt = load(a.model, a.threads)
    batches, start = [todo[i:i + BATCH] for i in range(0, len(todo), BATCH)], time.time()
    for k, b in enumerate(batches):
        torch.manual_seed(a.seed + k)
        limit = int(12.5 * (max(map(len, b)) / 8 + 2.5))  # stops a phrase that runs on
        wavs, sr = model.generate_voice_clone(text=[speakable(x) for x in b], language=['English'] * len(b), voice_clone_prompt=prompt, max_new_tokens=limit)
        for phrase, w in zip(b, wavs):
            sf.write(os.path.join(a.clips, file_name(phrase)), w, sr)
        print(f'{k + 1}/{len(batches)} batches, {time.time() - start:.0f} s', flush=True)


if __name__ == '__main__':
    main()
