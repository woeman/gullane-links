"""Compare the surface map the game built with the mapped outlines (see README)."""

import json, base64, numpy as np, pickle, sys
from PIL import Image
from rasterio.features import rasterize
from rasterio.transform import from_origin
from common import load

C, B, F = pickle.load(open("shapes.pkl", "rb"))
col = np.array(
    [
        [150, 160, 120],
        [70, 140, 170],
        [233, 220, 180],
        [176, 166, 110],
        [128, 135, 74],
        [58, 84, 40],
        [86, 128, 56],
        [98, 150, 62],
        [120, 184, 74],
        [60, 120, 255],
        [132, 196, 88],
        [190, 255, 140],
        [255, 230, 120],
        [196, 120, 140],
        [170, 170, 170],
    ],
    "u1",
)
for k in (1, 2):
    d = json.load(open(f"cls-gullane-{k}.json"))
    W, H, i = d["W"], d["H"], d["inner"]
    a = np.frombuffer(base64.b64decode(d["b"]), "u1").reshape(H, W)
    Image.fromarray(col[a]).save(f"cls{k}.png")
    T = from_origin(i["x0"], -i["z0"], 1, 1)
    r = lambda gs: rasterize([(g, 1) for g in gs], out_shape=(H, W), transform=T).astype(bool)
    raw = load("land_use")

    def iou(m, g):
        return (m & g).sum() / max(1, (m | g).sum())

    for h in C[k]:
        z = r([h["G"].buffer(12)])
        G = r([h["G"]])
        bs = B.get((k, h["n"]), [])
        fz = r([f.buffer(6) for f in h["F"]])
        f = r(h["F"])
        mown = np.isin(a, (8, 10, 11, 12))
        hit = sum((a[r([b.buffer(0.5)])] == 12).any() for b in bs)
        print(
            k,
            h["n"],
            "green IoU %.2f" % iou((a == 11) & z, G),
            "fairway IoU %.2f" % iou(mown & fz, f | (np.isin(a, (10, 11, 12)) & fz)),
            "bunkers %d/%d" % (hit, len(bs)),
            end=" | ",
        )
    print()
