"""Clean the laser survey: fill bunkers, smooth mown ground, measure plant height (writes bake.npz)."""

from common import *
import rasterio, pickle
from rasterio.features import rasterize
from rasterio.transform import from_origin
from scipy.ndimage import map_coordinates, gaussian_filter as gf

C, B, F = pickle.load(open("shapes.pkl", "rb"))
E0, E1, N0, N1 = -2176, -128, -1216, 352
e = np.arange(E0, E1) + 0.0
n = np.arange(N1, N0, -1) + 0.0  # samples at integer metres
EE, NN = np.meshgrid(e, n)
X, Y = en2bng(EE, NN)


def samp(f):
    d = rasterio.open(f)
    a = d.read(1)
    a[a < -50] = np.nan
    c, r = ~d.transform * (X, Y)
    return map_coordinates(a, [r - 0.5, c - 0.5], order=1, cval=np.nan).astype("f4")


Z = samp("p1.tif")
S = samp("p1dsm.tif")
can = S - Z
print("nan", np.isnan(Z).mean(), np.isnan(S).mean())
Tm = from_origin(E0 - 0.5, N1 + 0.5, 1, 1)
ras = lambda gs: (
    rasterize([(g, 1) for g in gs], out_shape=Z.shape, transform=Tm, all_touched=False).astype(bool)
    if gs
    else np.zeros(Z.shape, bool)
)
allb = [r for r in load("land_use") if r["class"] == "bunker"]
allb = [r["g"] for r in allb]
bm = ras([g.buffer(1.7) for g in allb])
raw = Z.copy()
Z = np.nan_to_num(Z, nan=0)
w = (~bm).astype("f4")
fill = Z.copy()
fl = gf(Z * w, 4) / np.maximum(gf(w, 4), 1e-4)
fill[bm] = fl[bm]
for _ in range(400):
    a = (np.roll(fill, 1, 0) + np.roll(fill, -1, 0) + np.roll(fill, 1, 1) + np.roll(fill, -1, 1)) / 4
    fill[bm] = a[bm]
green = ras([r["g"].buffer(3) for r in load("land_use") if r["class"] == "green"])
fw = ras([r["g"].buffer(2) for r in load("land_use") if r["class"] == "fairway"])
s1, s2, s3 = gf(fill, 1.0), gf(fill, 1.8), gf(fill, 3.0)
mf = gf(fw.astype("f4"), 3)
mg = gf(green.astype("f4"), 1.5)
out = s1 * (1 - mf) + s2 * mf
out = out * (1 - mg) + s3 * mg
np.savez("bake.npz", out=out, raw=raw, can=can, fill=fill)
gy, gx = np.gradient(out)
sl = np.hypot(gx, gy)
for k in C:
    for h in C[k]:
        m = ras([h["G"].buffer(-1)])
        bs = []
        for b in B.get((k, h["n"]), []):
            i = ras([b.buffer(0.8)])
            bs.append(round(float((fill[i] - raw[i]).max()), 1))
        print(
            k,
            h["n"],
            "green slope mean %.1f p95 %.1f range %.2f"
            % (sl[m].mean() * 100, np.percentile(sl[m], 95) * 100, np.ptp(out[m])),
            "depths",
            bs,
        )
