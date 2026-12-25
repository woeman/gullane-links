"""How each phrase is spelled for the speech model, and the file name its recording gets."""
import re

import numpy as np

# Respellings that make the model say Scots words and place names properly.
SOUNDS = {
    'nae': 'nay', 'dinnae': 'dinny', 'cannae': 'canny', 'didnae': 'didny', 'wasnae': 'wasny', 'doesnae': 'duzny', 'gullane': 'Gullan',
    'dreich': 'dreech', "no'": 'no', "wi'": 'wi', 'bunnet': 'bunnit', 'loup': 'lowp', "loup's": "lowp's", 'knowe': 'now', 'knowes': 'nows',
    "ye're": 'yer', "mornin'": 'mornin',
}
ONES = 'zero one two three four five six seven eight nine ten eleven twelve'.split()


def speakable(s):
    s = s.replace('100%', 'hundred percent').replace('Willie Park Junior in 1898', 'Willie Park Junior in eighteen ninety-eight')
    s = re.sub(r'\bNo\. (\d)', lambda m: 'Number ' + ONES[int(m[1])].capitalize(), s)
    s = re.sub(r'\b(\d+)-(wood|hybrid|iron)', lambda m: ONES[int(m[1])] + ' ' + m[2], s)
    s = re.sub(r'\b(\d{1,2})\b', lambda m: ONES[int(m[1])] if int(m[1]) < 13 else m[1], s)
    # Capitals for emphasis would be spelled out letter by letter.
    s = re.sub(r"\b[A-Z][A-Z' ]*[A-Z]{2,}[A-Z' ]*(?=[ !.?,]|$)", lambda m: m[0].lower(), s)

    def word(m):
        r = SOUNDS.get(m[0].lower())
        if r is None:
            return m[0]
        return r[0].upper() + r[1:] if m[0][0].isupper() else r

    s = re.sub(r"\b[A-Za-z]+(?:'[a-z]*)?", word, s)
    return s[0].upper() + s[1:]


def clip_id(phrase):
    """FNV-1a over UTF-16 code units. Must match clipId() in src/caddie/voice-script.js."""
    h = 0x811C9DC5
    b = phrase.encode('utf-16-le')
    for i in range(0, len(b), 2):
        h = ((h ^ (b[i] | b[i + 1] << 8)) * 0x01000193) & 0xFFFFFFFF
    return h


def file_name(phrase):
    return np.base_repr(clip_id(phrase), 36).lower() + '.wav'
