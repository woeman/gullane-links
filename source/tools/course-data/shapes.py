"""Give every mapped green, fairway, bunker and tee to its hole and pick a tee for each set (writes shapes.pkl)."""

# Assign mapped golf features to holes, choose tees per set, derive centre lines. -> shapes.json
from common import *
from holes import course, polys, L
from shapely.geometry import LineString, Point, Polygon, MultiPolygon
from shapely.ops import unary_union
import sys

YD = 0.9144
parts = lambda g: [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon"]
C = {k: course(k) for k in (1, 2)}
fair = [(r, p) for r in polys("fairway") for p in parts(r["g"].buffer(0))]
tees = [r for r in polys("tee")]
greens = polys("green")
bunk = [r["g"] for r in polys("bunker")]
own = {}  # fairway idx -> (course, hole)
for i, (r, p) in enumerate(fair):
    ref = r["t"].get("ref") or ((r["names"] or {}).get("primary") or "")
    if "_" in ref:
        a, b = ref.split("_")
        own[i] = (int(a), int(b))
        continue
    best = (0, None)
    for k in C:
        for h in C[k]:
            f = p.intersection(LineString([h["tee"], h["green"]]).buffer(38)).area / p.area
            if f > best[0]:
                best = (f, (k, h["n"]))
    own[i] = best[1] if best[0] > 0.12 else None
out = {}
allgreens = {}
for k in C:
    out[k] = []
    for h in C[k]:
        g = min(greens, key=lambda r: r["g"].distance(Point(h["green"])))
        G = g["g"]
        allgreens[(k, h["n"])] = G
        h["G"] = G
        h["F"] = [
            p
            for i, (r, p) in enumerate(fair)
            if own[i] == (k, h["n"]) and p.distance(LineString([h["tee"], h["green"]])) < 60
        ]
        for i, (r, p) in enumerate(fair):
            if own[i] == (k, h["n"]) and not any(p is q for q in h["F"]):
                own[i] = (3, h["n"])
# bunkers: nearest green/fairway/hole line of any course
zones = [((k, h["n"]), unary_union([h["G"]] + h["F"])) for k in C for h in C[k]]
zones += [(None, p) for i, (r, p) in enumerate(fair) if own[i] is None or own[i][0] == 3] + [
    (None, r["g"]) for r in greens if not any(r["g"].equals(G) for G in allgreens.values())
]
B = {}
stray = []
for b in bunk:
    d, key = min(((z.distance(b), kk) for kk, z in zones), key=lambda q: q[0])
    if key is None:
        continue
    if d > 45:
        stray.append((key, round(d), [round(v) for v in b.centroid.coords[0]]))
        continue
    B.setdefault(key, []).append(b)
print("stray", stray)
for k in C:
    tot = 0
    for h in C[k]:
        F = unary_union(h["F"]) if h["F"] else None
        c = h["G"].centroid
        white = h["y"]["white"] * YD

        # rough white tee
        def cands(line):
            r = []
            for t in tees:
                ref = t["t"].get("ref")
                nm = (t["names"] or {}).get("primary") or ""
                if nm.startswith("#") or t["g"].distance(Point(h["tee"])) > 130:
                    continue
                q = t["g"].centroid
                # tee must look roughly down the hole
                a = np.array(h["green"]) - np.array(h["tee"])
                b_ = np.array(h["green"]) - np.array(q.coords[0])
                cs = a @ b_ / np.linalg.norm(a) / np.linalg.norm(b_)
                if cs < 0.93:
                    continue
                pen = 0 if ref == str(h["n"]) else (3 if ref is None else 9)
                o = b_ - a
                perp = abs(o[0] * a[1] - o[1] * a[0]) / np.linalg.norm(a)
                pen += max(0, perp - 12) / 6
                r.append((t, pen))
            return r

        L0 = math.dist(h["tee"], c.coords[0])

        def pathlen(p, bends):
            pts = [p] + bends + [c.coords[0]]
            return sum(math.dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1))

        bends = []
        T = cands(None)

        def pick(y, bends):
            best = None
            for t, pen in T:
                d = pathlen(t["g"].centroid.coords[0], bends)
                e = abs(d - y * YD)
                half = max(0, math.sqrt(t["g"].area) / 2 - 1)
                s = max(0, e - half) + pen
                if best is None or s < best[0]:
                    best = (s, t, d)
            return best

        for it in range(2):
            if h["par"] > 3 and F is not None:
                w = pick(h["y"]["white"], bends)
                w0 = w[1]["g"].centroid.coords[0]
                tot_ = pathlen(w0, bends)
                ds = [min(228, tot_ - 85)] if h["par"] == 4 else [228, tot_ - 115]
                nb = []
                for d in ds:
                    best = None
                    gx = np.arctan2(c.y - w0[1], c.x - w0[0])
                    for a in np.linspace(-0.6, 0.6, 241):
                        p = Point(w0[0] + math.cos(gx + a) * d, w0[1] + math.sin(gx + a) * d)
                        if F.contains(p):
                            s = min(F.boundary.distance(p), 14) - abs(a) * 4
                            if best is None or s > best[0]:
                                best = (s, p)
                    if best:
                        nb.append((round(best[1].x, 1), round(best[1].y, 1)))
                bends = nb
        h["bends"] = bends
        h["T"] = {}
        msg = []
        boxes = []
        for s, y in h["y"].items():
            sc, t, d = pick(y, bends)
            rect = t["g"].minimum_rotated_rectangle
            # slide along the direction of play inside the tee to match the card
            q = np.array(t["g"].centroid.coords[0])
            nxt = np.array(bends[0] if bends else c.coords[0])
            u = (nxt - q) / np.linalg.norm(nxt - q)
            need = d - y * YD
            inner = t["g"].buffer(-2.2)
            if inner.is_empty:
                inner = t["g"].buffer(-1.2)
            sl = 0
            for v in np.linspace(0, need, 40):
                if inner.contains(Point(*(q + u * v))):
                    sl = v
            pos = q + u * sl
            got = pathlen(tuple(pos), bends) / YD
            est = False
            if abs(y - got) > 12:  # no mapped tee here: estimate, nearest clear spot at the card distance
                tgt = np.array(nxt)
                rem = y * YD - (pathlen(tuple(tgt), []) if not bends else pathlen(bends[0], bends[1:]))
                u0 = (q - tgt) / np.linalg.norm(q - tgt)
                bq = None
                for a in np.radians(np.arange(-50, 51, 2)):
                    v = np.array([u0[0] * math.cos(a) - u0[1] * math.sin(a), u0[0] * math.sin(a) + u0[1] * math.cos(a)])
                    p = tgt + v * rem
                    P = Point(*p)
                    clear = min(
                        min(G.distance(P) for G in allgreens.values()) - 22,
                        min(pp.distance(P) for pp, oo in ((pp, own[i]) for i, (r_, pp) in enumerate(fair))) - 9,
                        min(b.distance(P) for b in bunk) - 9,
                    )
                    score = min(clear, 0) * 10 - abs(math.degrees(a))
                    if bq is None or score > bq[0]:
                        bq = (score, p, clear, math.degrees(a))
                pos = bq[1]
                got = y
                est = True
                print("   est", k, h["n"], s, "angle %.0f clear %.0f" % (bq[3], bq[2]))
            h["T"][s] = dict(p=[round(float(v), 1) for v in pos], est=est)
            msg.append(f"{s[0]}:{got:.0f}/{y}{'EST' if est else ''}({t['t'].get('ref')})")
            if not est and not any(b is t for b in boxes):
                boxes.append(t)
        h["boxes"] = [b["g"] for b in boxes] + [
            t["g"]
            for t in tees
            if t["t"].get("ref") == str(h["n"])
            and t["g"].distance(Point(h["tee"])) < 130
            and not any(t is b for b in boxes)
            and any(t is q[0] and q[1] < 3 for q in T)
        ]
        bs = B.get((k, h["n"]), [])
        tot += len(bs)
        print(k, h["n"], "F", len(h["F"]), "B", len(bs), "bends", bends, " ".join(msg), "boxes", len(h["boxes"]))
    print("total bunkers", k, tot)
import pickle

pickle.dump((C, B, [(own[i], p) for i, (r, p) in enumerate(fair)]), open("shapes.pkl", "wb"))
