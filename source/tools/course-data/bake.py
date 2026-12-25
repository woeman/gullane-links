"""Write src/courses/gullane-height.js and src/courses/gullane-shapes.js."""

from common import *
from pathlib import Path
import rasterio, pickle, base64
from rasterio.features import rasterize
from rasterio.transform import from_origin
from scipy.ndimage import map_coordinates, gaussian_filter as gf, uniform_filter
from shapely.geometry import box, Polygon, LineString, Point
from shapely.ops import unary_union
import contourpy

OUT = str(Path(__file__).resolve().parents[2] / "src" / "courses") + "/"
C, B, F = pickle.load(open("shapes.pkl", "rb"))
q = np.load("bake.npz")
out = q["out"].astype("f8")
raw = q["raw"]
can = np.nan_to_num(q["can"])
fill = q["fill"]
E0, E1, N0, N1 = -2176, -128, -1216, 352
Tm = from_origin(E0 - 0.5, N1 + 0.5, 1, 1)
ras = lambda gs: (
    rasterize([(g, 1) for g in gs], out_shape=out.shape, transform=Tm).astype(bool) if gs else np.zeros(out.shape, bool)
)
# --- greens: cap severity so a putt stays playable (mean slope <= CAP)
CAP = 0.034
capped = []
from scipy.ndimage import distance_transform_edt as edt

done = []
for k in C:
    for h in C[k]:
        g = h["G"]
        m = ras([g])
        gy, gx = np.gradient(out)
        mean = np.hypot(gx, gy)[m].mean()
        if mean > CAP:
            f = CAP / mean
            lv = out[m].mean()
            d = edt(~m)
            w = np.clip(1 - d / 14, 0, 1)
            w = w * w * (3 - 2 * w)
            out = out + (lv + (out - lv) * f - out) * w
            capped.append((k, h["n"], round(mean * 100, 1)))
print("capped greens", capped)


def enc(a, scale):
    v = np.round(a / scale).astype(int)
    p = np.pad(v, ((1, 0), (1, 0)), constant_values=0)
    pred = np.zeros_like(v)
    pred[0, 1:] = v[0, :-1]
    pred[1:, 0] = v[:-1, 0]
    pred[1:, 1:] = v[1:, :-1] + v[:-1, 1:] - v[:-1, :-1]
    r = (v - pred).ravel()
    z = np.where(r >= 0, 2 * r, -2 * r - 1)
    b = bytearray()
    for x in z.tolist():
        if x < 255:
            b.append(x)
        else:
            b += bytes((255, x & 255, x >> 8))
    return base64.b64encode(bytes(b)).decode()


g2 = out[::-1][::2, ::2]
g2 = np.concatenate([g2, g2[-1:]], 0)
g2 = np.concatenate([g2, g2[:, -1:]], 1)
# out rows run N1..N0+1; reversed first row is n=N0+1
nE, nN = g2.shape[1], g2.shape[0]
# --- far land 16 m
d = rasterio.open("p1.tif")
a = d.read(1)
a[a < -50] = np.nan
bad = np.isnan(a)
s = uniform_filter(np.where(bad, 0, a), 16)
w = uniform_filter((~bad).astype("f4"), 16)
av = np.where(w > 0.05, s / np.maximum(w, 0.05), np.nan)


def far(step, fe0, fe1, fn0, fn1):
    e = np.arange(fe0, fe1 + 1, step)
    n = np.arange(fn0, fn1 + 1, step)
    EE, NN = np.meshgrid(e, n)
    X, Y = en2bng(EE, NN)
    c, r = ~d.transform * (X, Y)
    ri, ci = np.round(r - 0.5).astype(int), np.round(c - 0.5).astype(int)
    ok = (ri >= 0) & (ci >= 0) & (ri < a.shape[0]) & (ci < a.shape[1])
    v = np.full(EE.shape, np.nan)
    v[ok] = av[ri[ok], ci[ok]]
    return e, n, v


fe0, fe1, fn0, fn1 = -4800, 1584, -2864, 2880
e, n, v = far(16, fe0, fe1, fn0, fn1)
print("far nan", np.isnan(v).mean(), v.shape)
ocean = [r["g"] for r in load("water") if r["class"] == "ocean"][0].intersection(box(-4900, -4000, 2500, 3000))
from shapely import contains_xy

EE, NN = np.meshgrid(e, n)
sea = contains_xy(ocean, EE, NN)


def fillnan(v, sea):
    # beyond the survey: sea bed, or the nearest surveyed land height smoothed inland
    bad = np.isnan(v)
    land = np.where(bad | sea, np.nan, v)
    idx = edt(np.isnan(land), return_distances=False, return_indices=True)
    near_ = land[tuple(idx)]
    f = np.where(sea, -3, np.clip(gf(near_, 4), 4, 60))
    return np.where(bad, f, v)


v = fillnan(v, sea)
# --- coast: 1.0 m contour of smoothed ground
e8, n8, v8 = far(8, -4800, 2400, -2864, 2880)
E8, N8 = np.meshgrid(e8, n8)
s8 = contains_xy(ocean, E8, N8)
v8 = fillnan(v8, s8)
cs = contourpy.contour_generator(e8, n8, gf(np.clip(v8, -3, 6), 1.6)).lines(1.0)
cs = sorted((LineString(c) for c in cs if len(c) > 3), key=lambda c: -c.length)
print([(round(c.length), [round(x) for x in c.coords[0]], [round(x) for x in c.coords[-1]]) for c in cs[:5]])
pickle.dump((cs[:5], v8), open("coast.pkl", "wb"))
ln = cs[0]
nb = box(-2500, -1300, 300, 900)
pts = []
for c_ in (ln.simplify(9),):
    fine = [p for p in c_.coords]
    coarse = set(ln.simplify(45).coords)
    co = LineString([p for p in fine if p in coarse or nb.contains(Point(p))])
co = [[round(x), round(y)] for x, y in co.coords]
if co[0][1] > co[-1][1]:
    co = co[::-1]
co = [[co[0][0] - 100, -4300]] + co + [[2400, 4000], [6000, 4300]]
print(len(co), co[:4], co[-4:])
# --- vegetation: gorse / buckthorn thickets from laser canopy height, 4 m bits
bld = [r["g"].buffer(3) for r in load("building")]
vill = [r["g"] for r in load("land_use") if r["class"] == "residential"]
V = (can > 0.45) & (can < 6) & ~ras(bld) & ~ras([p.buffer(4) for p in vill])
L = load("land_use")
mown = ras([r["g"].buffer(3) for r in L if r["class"] in ("fairway", "green", "tee", "bunker")])
V &= ~mown
fr = gf(V.astype("f4"), 2.2)[::-1][2::4, 2::4]
bits = fr > 0.3
print("gorse cells", bits.sum(), bits.shape)
bb = base64.b64encode(np.packbits(bits, axis=None, bitorder="little").tobytes()).decode()
R = lambda v: round(float(v), 1)
flat = lambda p, t=0.12: [c for xy in list(p.simplify(t).exterior.coords)[:-1] for c in (R(xy[0]), R(xy[1]))]


def teebox(g, to, b=None):
    m = g.minimum_rotated_rectangle
    c = list(m.exterior.coords)
    cx, cy = m.centroid.coords[0]
    a1 = np.subtract(c[1], c[0])
    a2 = np.subtract(c[2], c[1])
    d = np.subtract(to, (cx, cy))
    d = d / np.linalg.norm(d)
    if abs(a1 @ d) / np.linalg.norm(a1) < abs(a2 @ d) / np.linalg.norm(a2):
        a1, a2 = a2, a1
    l = np.linalg.norm(a1)
    u = a1 / l * (1 if a1 @ d > 0 else -1)
    return [R(cx), R(cy), round(float(u[0]), 3), round(float(u[1]), 3), R(l / 2), R(np.linalg.norm(a2) / 2)]


Hs = {}
used = []
for k in C:
    Hs[k] = []
    for h in C[k]:
        c = h["G"].representative_point() if not h["G"].contains(h["G"].centroid) else h["G"].centroid
        used += [id(h["G"])]
        bs = []
        for b in B.get((k, h["n"]), []):
            i = ras([b.buffer(0.8)])
            dep = float((fill[i] - raw[i]).max()) if i.any() else 0
            bs.append([round(float(np.clip(0.55 + 0.9 * dep, 0.8, 1.5) if dep > 0.15 else 1.0), 2)] + flat(b, 0.05))
        nxt = h["bends"][0] if h["bends"] else (c.x, c.y)
        bx = [teebox(t, nxt) for t in h["boxes"]]
        for s_, t in h["T"].items():
            if t["est"]:
                u = np.subtract(nxt, t["p"])
                u = u / np.linalg.norm(u)
                bx.append([t["p"][0], t["p"][1], round(float(u[0]), 3), round(float(u[1]), 3), 4.5, 3.5])
        Hs[k].append(
            dict(
                number=h["n"],
                center=[R(c.x), R(c.y)],
                green=flat(h["G"], 0.08),
                fairways=[flat(f, 0.2) for f in h["F"]],
                bunkers=bs,
                bends=[[R(x) for x in b] for b in h["bends"]],
                tees={s_: t["p"] for s_, t in h["T"].items()},
                estimatedTees=[s_ for s_, t in h["T"].items() if t["est"]],
                teeBoxes=bx,
            )
        )
mine = [h["G"] for k in C for h in C[k]]
mf = [f for k in C for h in C[k] for f in h["F"]]
dom = box(E0, N0, E1, N1)
rest = [
    p
    for r in L
    if r["class"] in ("fairway", "green")
    for p in getattr(r["g"], "geoms", [r["g"]])
    if p.intersects(dom) and not any(p.equals(x) for x in mine + mf)
]
rest = [p for p in getattr(unary_union([p.buffer(0) for p in rest]), "geoms", [])]
club = max(
    (r["g"] for r in L if r["class"] == "golf_course" and (r["names"] or {}).get("primary") == "Gullane Golf Club"),
    key=lambda g: g.area,
)
print("club", club.geom_type)
near = box(-2300, -1300, 500, 800)
village = [flat(Polygon(p.exterior), 1) for p in vill if p.intersects(near)]
roads = []
for r in load("segment"):
    if r["class"] in ("primary", "track") and r["g"].intersects(dom):
        ln = r["g"].intersection(box(E0 - 60, N0 - 60, E1 + 300, N1 + 60))
        for p in getattr(ln, "geoms", [ln]):
            if p.length > 5:
                roads.append(
                    [3.4 if r["class"] == "primary" else 1.3] + [R(x) for xy in p.simplify(0.5).coords for x in xy]
                )
# houses near the course: centre, angle, w, d
corr = unary_union(mine + mf + [Point(h["T"][s]["p"]) for k in C for h in C[k] for s in h["T"]])
hs = []
for r in load("building"):
    g = r["g"]
    g = max(getattr(g, "geoms", [g]), key=lambda x: x.area)
    a_ = g.area
    if a_ < 45 or a_ > 1200 or g.centroid.distance(corr) > 260 or not near.contains(g.centroid):
        continue
    m = g.minimum_rotated_rectangle
    c = list(m.exterior.coords)
    e1 = np.subtract(c[1], c[0])
    e2 = np.subtract(c[2], c[1])
    if np.linalg.norm(e1) < np.linalg.norm(e2):
        e1, e2 = e2, e1
    hs.append(
        [
            R(m.centroid.x),
            R(m.centroid.y),
            round(math.atan2(e1[1], e1[0]), 2),
            R(np.linalg.norm(e1)),
            R(np.linalg.norm(e2) * min(1, a_ / m.area * 1.1)),
            round(g.centroid.distance(corr)),
            (r["names"] or {}).get("primary"),
            int(club.contains(g.centroid)),
        ]
    )
hs.sort(key=lambda h: h[5])
print("houses", len(hs), sum(h[5] < 120 for h in hs))
J = lambda o: json.dumps(o, separators=(",", ":")).replace(".0,", ",").replace(".0]", "]")
open(OUT + "gullane-height.js", "w").write(
    """// Ground heights for Gullane, East Lothian, from the Scottish Government's airborne laser survey
// (LiDAR for Scotland Phase 1, 1 m DTM, flown 2011-12). Open Government Licence v3.0.
// (c) Crown copyright Scottish Government, SEPA and Scottish Water (2012).
// Built by tools/course-data/bake.py: bunker pits are filled in (the game digs its own from the mapped outlines), mown
// ground is lightly smoothed, and the steepest greens are eased (see README in that folder).
// near: 2 m grid over both courses. far: 16 m grid for the land around. Local metres from lat 56.036, lon -2.83, +east,
// +north; rows run south to north. Values are 2D-delta + zigzag bytes (255 = 16-bit escape); decodeGrid() reads them.
export const GULLANE_HEIGHT = {
  near: { step: 2, east0: %d, north0: %d, nx: %d, ny: %d, scale: 0.01, b64: '%s' },
  far: { step: 16, east0: %d, north0: %d, nx: %d, ny: %d, scale: 0.05, b64: '%s' },
};
""" % (E0, N0 + 1, nE, nN, enc(g2, 0.01), fe0, fn0, v.shape[1], v.shape[0], enc(v, 0.05))
)
o = """// Mapped shapes for Gullane No. 1 and No. 2. GENERATED by tools/course-data/bake.py: do not edit by hand.
// Greens, fairways, bunkers, tees, club boundary, roads and buildings: (c) OpenStreetMap contributors, Open Database
// Licence (ODbL) 1.0, https://www.openstreetmap.org/copyright (extracted from Overture Maps 2026-12-16.0). This file is a
// derived database and is offered under the same licence.
// Thickets (gorse, buckthorn) and the shoreline: from the Scottish Government laser survey, see gullane-height.js.
// Local metres [east, north, ...] from lat 56.036, lon -2.83.
// Per hole: green outline; fairway outlines; bunkers [depth, outline...]; bends = middle of the fairway at each landing
// area; tees = marker per set (estimatedTees: no tee is mapped at the card distance); teeBoxes [e, n, dirE, dirN, halfLength, halfWidth].
"""
for k in C:
    o += f"export const GULLANE_{k}_SHAPES = [\n" + "".join("  " + J(h) + ",\n" for h in Hs[k]) + "];\n"
o += (
    "// Mown ground of the other holes here (No. 3 and practice): scenery only.\nexport const OTHER_MOWN = "
    + J([flat(p, 0.4) for p in rest])
    + ";\n"
)
o += (
    "export const CLUB_BOUNDARY = "
    + J(flat(club, 1))
    + ";\nexport const VILLAGE = "
    + J(village)
    + ";\n// [half width, points...]\nexport const ROADS = "
    + J(roads)
    + ";\n"
)
o += (
    "// [east, north, angle, length, depth, 1 = greenkeeping or shelter building inside the club], nearest the course first\nexport const HOUSES = "
    + J([h[:5] + h[7:] for h in hs if not (h[6] and "Club" in h[6])])
    + ";\n"
)
o += "export const COAST = " + J(co) + ";\n"
o += "export const THICKETS = { step: 4, east0: %d, north0: %d, nx: %d, ny: %d, bits: '%s' };\n" % (
    E0,
    N0,
    bits.shape[1],
    bits.shape[0],
    bb,
)
open(OUT + "gullane-shapes.js", "w").write(o)
