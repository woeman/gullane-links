"""Read the scorecard and hole anchors from src/courses/gullane*.js."""

from common import *
import re
from pathlib import Path

COURSES = Path(__file__).resolve().parents[2] / "src" / "courses"
from shapely.geometry import LineString, Point
from shapely.ops import nearest_points


def course(k):
    s = open(COURSES / f"gullane{k}.js").read()
    H = []
    for m in re.finditer(
        r"number: (\d+),.*?par: (\d).*?yards: \{([^}]*)\}.*?tee: \{ e: (-?\d+),\s*n: (-?\d+) \},\s*green: \{ e: (-?\d+),\s*n: (-?\d+)",
        s,
    ):
        y = dict((a.strip(), int(b)) for a, b in (q.split(":") for q in m[3].split(",")))
        H.append(dict(n=int(m[1]), par=int(m[2]), y=y, tee=(int(m[4]), int(m[5])), green=(int(m[6]), int(m[7]))))
    return H


L = [r for r in load("land_use") if r["subtype"] == "golf"]


def polys(c):
    return [r for r in L if r["class"] == c]


if __name__ == "__main__":
    for k in (1, 2):
        print("COURSE", k)
        tot = 0
        for h in course(k):
            g = min(polys("green"), key=lambda r: r["g"].distance(Point(h["green"])))
            c = g["g"].centroid
            line = LineString([h["tee"], h["green"]])
            fw = []
            print(
                h["n"],
                "par",
                h["par"],
                "green ref",
                g["t"].get("ref"),
                "area %.0f" % g["g"].area,
                "off %.0f" % c.distance(Point(h["green"])),
                "tees",
                sorted(
                    [
                        (
                            round(c.distance(t["g"].centroid) / 0.9144),
                            t["t"].get("ref"),
                            round(t["g"].centroid.distance(Point(h["tee"]))),
                        )
                        for t in polys("tee")
                        if t["g"].distance(Point(h["tee"])) < 110
                    ],
                    key=lambda q: -q[0],
                ),
                h["y"],
            )
