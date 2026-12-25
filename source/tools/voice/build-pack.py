"""Pack the recorded clips into source/voice/hamish.voice (format: see src/caddie/voice.js).

  python tools/voice/build-pack.py lines.json clips/ voice/hamish.voice [kbps]

Each clip is trimmed, levelled, warmed slightly and encoded as mono Opus. Needs ffmpeg with libopus, numpy and soundfile.
"""
import json, os, struct, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np, soundfile as sf

RATE = 24000


def clip_id(phrase):
    h = 0x811C9DC5
    b = phrase.encode('utf-16-le')
    for i in range(0, len(b), 2):
        h = ((h ^ (b[i] | b[i + 1] << 8)) * 0x01000193) & 0xFFFFFFFF
    return h


def name(phrase):
    return np.base_repr(clip_id(phrase), 36).lower() + '.wav'


def trim(x, lead=0.03, tail=0.09):
    """Cut silence at both ends, leaving a little air, and fade the edges."""
    w = int(RATE * 0.01)
    n = len(x) // w
    if n < 4:
        return x
    rms = np.sqrt((x[:n * w].reshape(n, w) ** 2).mean(1))
    loud = np.where(rms > max(0.004, rms.max() * 0.03))[0]
    x = x[max(0, loud[0] * w - int(lead * RATE)):min(len(x), (loud[-1] + 1) * w + int(tail * RATE))].copy()
    f = int(0.008 * RATE)
    g = int(0.05 * RATE)
    x[:f] *= np.linspace(0, 1, f)
    x[-g:] *= np.linspace(1, 0, g) ** 1.5
    return x


def level(x, target=0.085, ceiling=0.89):
    """Same loudness for every clip: RMS over the voiced parts, with a soft ceiling."""
    w = int(RATE * 0.02)
    n = max(1, len(x) // w)
    rms = np.sqrt((x[:n * w].reshape(n, w) ** 2).mean(1)) if len(x) >= w else np.array([1e-3])
    v = rms[rms > rms.max() * 0.2]
    x = x * (target / max(1e-4, np.sqrt((v ** 2).mean())))
    return np.where(np.abs(x) > 0.6, np.sign(x) * (0.6 + (ceiling - 0.6) * np.tanh((np.abs(x) - 0.6) / (ceiling - 0.6))), x)


def ogg_packets(b):
    out, cur, i = [], b'', 0
    while i < len(b):
        assert b[i:i + 4] == b'OggS'
        n = b[i + 26]
        segs = b[i + 27:i + 27 + n]
        p = i + 27 + n
        for s in segs:
            cur += b[p:p + s]
            p += s
            if s < 255:
                out.append(cur)
                cur = b''
        i = p
    return out[2:]  # skip OpusHead, OpusTags


def encode(path, kbps):
    x, sr = sf.read(path, dtype='float32')
    assert sr == RATE, (path, sr)
    x = level(trim(x))
    r = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-af', 'highpass=f=70,equalizer=f=180:t=q:w=0.9:g=1.5',
                        '-c:a', 'libopus', '-application', 'voip', '-b:a', f'{kbps}k', '-vbr', 'on', '-compression_level', '10', '-frame_duration', '60', '-f', 'ogg', '-'],
                       input=x.astype('<f4').tobytes(), capture_output=True, check=True)
    return b''.join(struct.pack('<H', len(p)) + p for p in ogg_packets(r.stdout)), len(x)


def main():
    lines, clips, out = json.load(open(sys.argv[1])), sys.argv[2], sys.argv[3]
    kbps = float(sys.argv[4]) if len(sys.argv) > 4 else 14
    have = [l for l in lines if os.path.exists(os.path.join(clips, name(l)))]
    ids = [clip_id(l) for l in have]
    assert len(set(ids)) == len(ids), 'two phrases share an id'
    with ThreadPoolExecutor(4) as ex:
        enc = list(ex.map(lambda l: encode(os.path.join(clips, name(l)), kbps), have))
    table = b''.join(struct.pack('<III', i, len(b), n) for i, (b, n) in zip(ids, enc))
    data = b'HMV1' + struct.pack('<I', len(have)) + table + b''.join(b for b, _ in enc)
    os.makedirs(os.path.dirname(out) or '.', exist_ok=True)
    open(out, 'wb').write(data)
    print(f'{len(have)} of {len(lines)} phrases, {sum(n for _, n in enc) / RATE / 60:.1f} min, {len(data) / 1e6:.2f} MB')
    if len(have) < len(lines):
        print('missing:', [l for l in lines if l not in set(have)][:10])


main()
