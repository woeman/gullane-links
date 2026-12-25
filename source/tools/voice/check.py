"""Listen to every recording with speech recognition and list the ones that don't match their text.

  python tools/voice/check.py lines.json clips/ report.json --model path/to/faster-whisper-small.en [--redo 0.8]

Results are kept in report.json, so only new or changed recordings are listened to again. --redo deletes recordings
that score below the given match (0 to 1), or whose length is far from normal, so record.py makes them again with another --seed.
"""
import argparse, difflib, json, os, re

import numpy as np, soundfile as sf, torch, torchaudio.functional as F
from faster_whisper import WhisperModel

from speakable import file_name, speakable

UNITS = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()
TENS = 'x x twenty thirty forty fifty sixty seventy eighty ninety'.split()
ORDINALS = 'zeroth first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth'.split()


def words(n):
    if n < 20:
        return UNITS[n]
    if n < 100:
        return TENS[n // 10] + (' ' + UNITS[n % 10] if n % 10 else '')
    if n < 1000:
        return ('a' if n < 200 else UNITS[n // 100]) + ' hundred' + (' and ' + words(n % 100) if n % 100 else '')
    return str(n)


def plain(s):
    s = re.sub(r'(\d+)(?:st|nd|rd|th)\b', lambda m: ORDINALS[int(m[1])] if int(m[1]) < 19 else m[0], s.lower())
    s = re.sub(r'\d+', lambda m: ' ' + words(int(m[0])) + ' ', s)
    return re.sub(r'[^a-z]', '', s.replace('one hundred', 'a hundred'))


def normal_length(phrase, seconds):
    n = len(speakable(phrase))
    return 0.12 + n * 0.028 < seconds < 1.6 + n * 0.115


def main():
    a = argparse.ArgumentParser()
    a.add_argument('lines'), a.add_argument('clips'), a.add_argument('report'), a.add_argument('--model', required=True)
    a.add_argument('--redo', type=float), a.add_argument('--show', type=int, default=30), a.add_argument('--threads', type=int, default=4)
    a = a.parse_args()
    lines = json.load(open(a.lines))
    done = json.load(open(a.report)) if os.path.exists(a.report) else {}
    model = None
    for l in lines:
        path = os.path.join(a.clips, file_name(l))
        if not os.path.exists(path):
            done.pop(l, None)
            continue
        changed = os.path.getmtime(path)
        if l in done and done[l]['mt'] == changed:
            continue
        x, sr = sf.read(path, dtype='float32')
        r = done[l] = {'mt': changed, 'dur': len(x) / sr, 'hyp': '', 'sim': 0}
        if len(x) > sr * 0.15 and abs(x).max() > 0.05:
            model = model or WhisperModel(a.model, device='cpu', compute_type='int8', cpu_threads=a.threads)
            y = F.resample(torch.tensor(np.concatenate([np.zeros(6000, 'f'), x, np.zeros(9600, 'f')])), sr, 16000).numpy()
            parts = model.transcribe(y, language='en', beam_size=3, condition_on_previous_text=False,
                                     initial_prompt='Hamish, a Scottish golf caddie, talks to Colin at Gullane.')[0]
            r['hyp'] = ' '.join(p.text.strip() for p in parts)
            r['sim'] = difflib.SequenceMatcher(None, plain(speakable(l)), plain(r['hyp'])).ratio()
        if len(done) % 20 == 0:
            json.dump(done, open(a.report, 'w'))
    json.dump(done, open(a.report, 'w'))
    got = sorted(((r['sim'], l, r) for l, r in done.items() if l in set(lines)), key=lambda t: t[0])
    odd = [l for _, l, r in got if not normal_length(l, r['dur'])]
    print(f"{len(got)} of {len(lines)} recorded, average match {np.mean([g[0] for g in got]):.3f}, {sum(g[0] < 0.8 for g in got)} below 0.8, {len(odd)} of odd length")
    for s, l, r in got[:a.show]:
        print(f"{s:.2f} {r['dur']:.1f}s {l!r} -> {r['hyp']!r}")
    for l in odd:
        print(f"length {done[l]['dur']:.1f}s {l!r} -> {done[l]['hyp']!r}")
    if a.redo is not None:
        bad = {l for s, l, _ in got if s < a.redo} | set(odd)
        for l in bad:
            os.remove(os.path.join(a.clips, file_name(l)))
        print(len(bad), 'deleted for another take')


if __name__ == '__main__':
    main()
