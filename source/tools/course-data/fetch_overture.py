"""Download the Overture Maps (OpenStreetMap) features around Gullane as JSON files in the current folder."""

import re, requests, sys, io, json
from concurrent.futures import ThreadPoolExecutor
import pyarrow.parquet as pq, pyarrow as pa
from shapely import wkb

B = "https://overturemaps-us-west-2.s3.amazonaws.com/"
S = requests.Session()


class F(io.RawIOBase):
    def __init__(s, u, n):
        s.u = u
        s.n = n
        s.p = 0

    def readable(s):
        return True

    def seekable(s):
        return True

    def seek(s, o, w=0):
        s.p = o if w == 0 else s.p + o if w == 1 else s.n + o
        return s.p

    def tell(s):
        return s.p

    def read(s, n=-1):
        if n < 0:
            n = s.n - s.p
        if n == 0:
            return b""
        for a in range(4):
            r = requests.get(s.u, headers={"Range": f"bytes={s.p}-{s.p+n-1}"}, timeout=120)
            if r.status_code in (200, 206):
                break
        s.p += len(r.content)
        return r.content


BB = (-2.875, 56.018, -2.815, 56.046)


def files(t):
    out = []
    tok = ""
    while 1:
        x = requests.get(
            B,
            params={
                "list-type": 2,
                "prefix": f"release/2026-12-16.0/{t}/",
                **({"continuation-token": tok} if tok else {}),
            },
        ).text
        out += [(k, int(z)) for k, z in re.findall(r"<Key>([^<]+)</Key>.*?<Size>(\d+)", x)]
        m = re.search("<NextContinuationToken>([^<]+)", x)
        if not m:
            return out
        tok = m[1]


def one(a):
    k, n = a
    res = []
    pf = pq.ParquetFile(F(B + k, n))
    md = pf.metadata
    idx = {md.schema.column(i).path: i for i in range(md.num_columns)}
    for g in range(md.num_row_groups):
        rg = md.row_group(g)
        s = lambda c: rg.column(idx["bbox." + c]).statistics
        if s("xmin").min > BB[2] or s("xmax").max < BB[0] or s("ymin").min > BB[3] or s("ymax").max < BB[1]:
            continue
        for r in pf.read_row_group(g).to_pylist():
            b = r["bbox"]
            if b["xmin"] > BB[2] or b["xmax"] < BB[0] or b["ymin"] > BB[3] or b["ymax"] < BB[1]:
                continue
            r["geometry"] = wkb.loads(r["geometry"]).wkt
            r["_f"] = k
            res.append(r)
    return res


for t in sys.argv[1:]:
    fs = files(t)
    print(t, len(fs), flush=True)
    with ThreadPoolExecutor(12) as ex:
        R = [r for x in ex.map(one, fs) for r in x]
    json.dump(R, open(t.split("=")[-1] + ".json", "w"), default=str)
    print(t, len(R), flush=True)
