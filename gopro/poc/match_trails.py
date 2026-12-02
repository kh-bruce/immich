"""Proof of concept: map-match a GoPro GPS track onto OSM bike-park trails (HMM / Viterbi).
usage: match_trails.py <osm map.json> <tracks.json> <file name> <out.json>
"""
import json
import math
import sys
from collections import defaultdict

TRAIL_HW = {"path", "cycleway", "track", "bridleway", "footway", "service"}
SIGMA = 8.0
SEARCH = 35.0
OFF_COST = 9.0
SWITCH_CONNECTED = 1.5
SWITCH_JUMP = 10.0
WRONG_WAY = 4.0
NOT_BIKE_PARK = 1.2


def load_osm(path):
    d = json.load(open(path, encoding="utf-8"))
    nodes = {e["id"]: (e["lat"], e["lon"]) for e in d["elements"] if e["type"] == "node"}
    ways = []
    for e in d["elements"]:
        if e["type"] != "way":
            continue
        t = e.get("tags", {})
        kind = "lift" if t.get("aerialway") else ("trail" if t.get("highway") in TRAIL_HW else None)
        if not kind:
            continue
        pts = [nodes[n] for n in e["nodes"] if n in nodes]
        if len(pts) < 2:
            continue
        ways.append({"id": e["id"], "kind": kind, "name": t.get("name"), "tags": t, "nodes": e["nodes"], "ll": pts})
    return ways


class Proj:
    def __init__(self, lat0, lon0):
        self.lat0, self.lon0 = lat0, lon0
        self.kx = math.cos(math.radians(lat0)) * 111320.0
        self.ky = 110540.0

    def __call__(self, lat, lon):
        return ((lon - self.lon0) * self.kx, (lat - self.lat0) * self.ky)


def seg_dist(p, a, b):
    ax, ay = a
    bx, by = b
    dx, dy = bx - ax, by - ay
    L2 = dx * dx + dy * dy
    u = 0.0 if L2 == 0 else max(0.0, min(1.0, ((p[0] - ax) * dx + (p[1] - ay) * dy) / L2))
    qx, qy = ax + u * dx, ay + u * dy
    return math.hypot(p[0] - qx, p[1] - qy), (dx, dy)


def nearest_on_way(p, xy):
    best = (1e9, None)
    for i in range(len(xy) - 1):
        d, v = seg_dist(p, xy[i], xy[i + 1])
        if d < best[0]:
            best = (d, v)
    return best


def difficulty(t):
    imba = t.get("mtb:scale:imba")
    if imba in ("0", "1"):
        return "green"
    if imba == "2":
        return "blue"
    if imba == "3":
        return "black"
    if imba == "4":
        return "double-black"
    s = t.get("mtb:scale")
    return {"1": "green", "2": "blue", "3": "black", "4": "double-black"}.get(s)


def main(osm_path, tracks_path, fname, out_path):
    ways = load_osm(osm_path)
    tracks = json.load(open(tracks_path, encoding="utf-8"))
    tr = next(t for t in tracks if t["file"] == fname)
    raw = [p for p in tr["points"] if (p["fix"] or 0) >= 2]
    step = 6
    pts = []
    for i in range(0, len(raw) - step + 1, step):
        g = raw[i:i + step]
        pts.append({k: sum(q[k] for q in g) / len(g) for k in ("t", "lat", "lon", "ele", "spd")})
    lat0 = sum(p["lat"] for p in pts) / len(pts)
    lon0 = sum(p["lon"] for p in pts) / len(pts)
    proj = Proj(lat0, lon0)
    for p in pts:
        p["xy"] = proj(p["lat"], p["lon"])
    for w in ways:
        w["xy"] = [proj(a, b) for a, b in w["ll"]]
    minx = min(p["xy"][0] for p in pts) - 400
    maxx = max(p["xy"][0] for p in pts) + 400
    miny = min(p["xy"][1] for p in pts) - 400
    maxy = max(p["xy"][1] for p in pts) + 400
    near = [w for w in ways if any(minx < x < maxx and miny < y < maxy for x, y in w["xy"])]
    node_ways = defaultdict(set)
    for w in near:
        for n in w["nodes"]:
            node_ways[n].add(w["id"])
    connected = defaultdict(set)
    for ids in node_ways.values():
        for a in ids:
            connected[a] |= ids
    byid = {w["id"]: w for w in near}

    cands = []
    for i, p in enumerate(pts):
        heading = None
        if 0 < i < len(pts) - 1:
            hx = pts[i + 1]["xy"][0] - pts[i - 1]["xy"][0]
            hy = pts[i + 1]["xy"][1] - pts[i - 1]["xy"][1]
            if math.hypot(hx, hy) > 2:
                heading = (hx, hy)
        c = {None: OFF_COST}
        for w in near:
            if w["kind"] != "trail":
                continue
            d, v = nearest_on_way(p["xy"], w["xy"])
            if d > SEARCH:
                continue
            cost = d * d / (2 * SIGMA * SIGMA)
            ow = w["tags"].get("oneway:bicycle") or w["tags"].get("oneway")
            if heading and ow in ("yes", "-1"):
                dot = heading[0] * v[0] + heading[1] * v[1]
                if (ow == "yes" and dot < 0) or (ow == "-1" and dot > 0):
                    cost += WRONG_WAY
            if w["tags"].get("bicycle") not in ("customers", "designated"):
                cost += NOT_BIKE_PARK
            c[w["id"]] = cost
        cands.append(c)

    prev = {k: (v, [k]) for k, v in cands[0].items()}
    back = []
    score = dict((k, v) for k, v in cands[0].items())
    for i in range(1, len(pts)):
        ns, bp = {}, {}
        for k, e in cands[i].items():
            best, arg = 1e18, None
            for j, s in score.items():
                if j == k:
                    tc = 0
                elif j is None or k is None:
                    tc = SWITCH_CONNECTED
                elif k in connected[j]:
                    tc = SWITCH_CONNECTED
                else:
                    tc = SWITCH_JUMP
                if s + tc < best:
                    best, arg = s + tc, j
            ns[k] = best + e
            bp[k] = arg
        back.append(bp)
        score = ns
    state = min(score, key=score.get)
    path = [state]
    for bp in reversed(back):
        state = bp[state]
        path.append(state)
    path.reverse()

    def label(wid):
        if wid is None:
            return ("(off network)", None)
        w = byid[wid]
        return (w["name"] or "(unnamed connector)", difficulty(w["tags"]))

    segs = []
    for i, wid in enumerate(path):
        name, diff = label(wid)
        if segs and segs[-1]["name"] == name:
            segs[-1]["i1"] = i
        else:
            segs.append({"name": name, "difficulty": diff, "i0": i, "i1": i})
    merged = []
    for s in segs:
        dur = pts[s["i1"]]["t"] - pts[s["i0"]]["t"]
        if merged and dur < 6 and s["name"] != merged[-1]["name"]:
            merged[-1]["i1"] = s["i1"]
            continue
        if merged and merged[-1]["name"] == s["name"]:
            merged[-1]["i1"] = s["i1"]
            continue
        merged.append(dict(s))
    out_segs = []
    for s in merged:
        a, b = pts[s["i0"]], pts[s["i1"]]
        seg_pts = pts[s["i0"]:s["i1"] + 1]
        dist = sum(math.hypot(seg_pts[k + 1]["xy"][0] - seg_pts[k]["xy"][0],
                              seg_pts[k + 1]["xy"][1] - seg_pts[k]["xy"][1]) for k in range(len(seg_pts) - 1))
        dists = [min(nearest_on_way(q["xy"], byid[w]["xy"])[0] for w in byid
                     if byid[w]["name"] == s["name"] and byid[w]["kind"] == "trail") if s["name"] not in ("(off network)", "(unnamed connector)") else None
                 for q in seg_pts]
        md = [d for d in dists if d is not None]
        out_segs.append({"name": s["name"], "difficulty": s["difficulty"], "t0": round(a["t"], 1), "t1": round(b["t"], 1),
                         "dist_m": round(dist), "drop_m": round(a["ele"] - b["ele"]),
                         "max_kmh": round(max(q["spd"] for q in seg_pts) * 3.6, 1),
                         "median_offset_m": round(sorted(md)[len(md) // 2], 1) if md else None})

    for s in out_segs:
        print(f'{s["t0"]:7.1f}-{s["t1"]:7.1f}s  {s["name"]:<28} {str(s["difficulty"]):<13} {s["dist_m"]:5d} m  drop {s["drop_m"]:4d} m  max {s["max_kmh"]:5.1f} km/h  offset {s["median_offset_m"]}')

    track_out = [[round(p["lat"], 6), round(p["lon"], 6), round(p["t"], 1), round(p["ele"], 1), round(p["spd"] * 3.6, 1)] for p in pts]
    trails_out = []
    tminx = min(p["xy"][0] for p in pts) - 250
    tmaxx = max(p["xy"][0] for p in pts) + 250
    tminy = min(p["xy"][1] for p in pts) - 250
    tmaxy = max(p["xy"][1] for p in pts) + 250
    for w in near:
        if not any(tminx < x < tmaxx and tminy < y < tmaxy for x, y in w["xy"]):
            continue
        t = w["tags"]
        if w["kind"] == "trail" and t.get("highway") not in ("path", "cycleway", "track"):
            continue
        trails_out.append({"id": w["id"], "kind": w["kind"], "name": w["name"], "difficulty": difficulty(t),
                           "bike": t.get("bicycle"), "ll": [[round(a, 6), round(b, 6)] for a, b in w["ll"]]})
    json.dump({"file": fname, "camera": tr["camera"], "track": track_out, "segments": out_segs, "ways": trails_out,
               "first_gpsu": next((p["gpsu"] for p in raw if p["gpsu"]), None)},
              open(out_path, "w", encoding="utf-8"))
    print(len(track_out), "track pts", len(trails_out), "ways exported")


if __name__ == "__main__":
    main(*sys.argv[1:5])
