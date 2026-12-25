"""Shared projection helpers: local metres east/north of 56.036 N, 2.83 W, and the OSGB grid."""

import json, math, numpy as np
from shapely import wkt
from shapely.affinity import affine_transform
from pyproj import Transformer

LAT, LON = 56.036, -2.83
# check: metres per degree (WGS84)
from pyproj import Geod

G = Geod(ellps="WGS84")
MN = G.inv(LON, LAT - 0.005, LON, LAT + 0.005)[2] / 0.01
ME = G.inv(LON - 0.005, LAT, LON + 0.005, LAT)[2] / 0.01


def loc(g):
    return affine_transform(g, [ME, 0, 0, MN, -LON * ME, -LAT * MN])


T = Transformer.from_crs(4326, 27700, always_xy=True)


def en2bng(e, n):
    return T.transform(LON + np.asarray(e) / ME, LAT + np.asarray(n) / MN)


def load(f):
    R = json.load(open(f + ".json"))
    for r in R:
        r["g"] = loc(wkt.loads(r["geometry"]))
        r["t"] = dict(r.get("source_tags") or [])
    return R
