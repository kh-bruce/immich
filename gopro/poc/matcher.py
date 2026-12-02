"""HMM map matcher: GoPro GPS track -> OSM trail / lift segments.

Works with OSM API map.json (nodes + ways) and Overpass `out geom` JSON.
"""
import json
import math
from collections import defaultdict

TRAIL_HW = {"path", "cycleway", "track", "bridleway", "footway"}
SIGMA = 8.0
SEARCH = 35.0
OFF_COST = 9.0
SWITCH_CONNECTED = 1.5
SWITCH_JUMP = 10.0
WRONG_WAY = 4.0
LIFT_WRONG_WAY = 12.0
NOT_BIKE = 1.2
CELL = 100.0
LAT0 = 50.1
KX = math.cos(math.radians(LAT0)) * 111320.0
KY = 110540.0


def xy(lat, lon):
    return ((lon + 123.0) * KX, (lat - LAT0) * KY)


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
    return {"0": "green", "1": "green", "2": "blue", "3": "black", "4": "double-black", "5": "double-black",
            "6": "double-black"}.get(t.get("mtb:scale"))


def is_bike(t):
    return t.get("bicycle") in ("customers", "designated", "yes", "permissive") or any(k.startswith("mtb") for k in t)


def load_ways(path):
    d = json.load(open(path, encoding="utf-8"))
    nodes = {e["id"]: (e["lat"], e["lon"]) for e in d["elements"] if e["type"] == "node"}
    out = []
    for e in d["elements"]:
        if e["type"] != "way":
            continue
        t = e.get("tags", {})
        kind = "lift" if t.get("aerialway") in ("chair_lift", "gondola", "mixed_lift", "cable_car", "drag_lift", "t-bar", "platter") \
            else ("trail" if t.get("highway") in TRAIL_HW else None)
        if not kind:
            continue
        if "geometry" in e:
            ll = [(g["lat"], g["lon"]) for g in e["geometry"] if g]
        else:
            ll = [nodes[n] for n in e["nodes"] if n in nodes]
        if len(ll) < 2:
            continue
        out.append({"id": e["id"], "kind": kind, "name": t.get("name"), "tags": t, "ll": ll,
                    "difficulty": difficulty(t), "bike": is_bike(t)})
    return out


class Network:
    def __init__(self, ways):
        self.ways = {w["id"]: w for w in ways}
        self.grid = defaultdict(set)
        vkey = defaultdict(set)
        for w in ways:
            w["xy"] = [xy(a, b) for a, b in w["ll"]]
            for i in range(len(w["xy"]) - 1):
                (x1, y1), (x2, y2) = w["xy"][i], w["xy"][i + 1]
                for gx in range(int(min(x1, x2) // CELL) - 1, int(max(x1, x2) // CELL) + 2):
                    for gy in range(int(min(y1, y2) // CELL) - 1, int(max(y1, y2) // CELL) + 2):
                        self.grid[(gx, gy)].add(w["id"])
            for a, b in w["ll"]:
                vkey[(round(a, 6), round(b, 6))].add(w["id"])
        self.connected = defaultdict(set)
        for ids in vkey.values():
            for a in ids:
                self.connected[a] |= ids

    def near(self, p):
        return self.grid.get((int(p[0] // CELL), int(p[1] // CELL)), ())


def seg_dist(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    L2 = dx * dx + dy * dy
    u = 0.0 if L2 == 0 else max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2))
    return math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy), (dx, dy)


def nearest(p, w):
    best = (1e9, (0, 0))
    pts = w["xy"]
    for i in range(len(pts) - 1):
        d = seg_dist(p, pts[i], pts[i + 1])
        if d[0] < best[0]:
            best = d
    return best


def resample(points, step=6):
    raw = [p for p in points if (p["fix"] or 0) >= 2]
    out = []
    for i in range(0, len(raw) - step + 1, step):
        g = raw[i:i + step]
        out.append({k: sum(q[k] for q in g) / len(g) for k in ("t", "lat", "lon", "ele", "spd")})
    for p in out:
        p["xy"] = xy(p["lat"], p["lon"])
    return out


def match(net, pts):
    if len(pts) < 3:
        return []
    cands = []
    for i, p in enumerate(pts):
        a, b = pts[max(0, i - 1)]["xy"], pts[min(len(pts) - 1, i + 1)]["xy"]
        heading = (b[0] - a[0], b[1] - a[1]) if math.hypot(b[0] - a[0], b[1] - a[1]) > 2 else None
        c = {None: (OFF_COST, None)}
        for wid in net.near(p["xy"]):
            w = net.ways[wid]
            d, v = nearest(p["xy"], w)
            if d > SEARCH:
                continue
            cost = d * d / (2 * SIGMA * SIGMA)
            if w["kind"] == "lift":
                if heading is None or heading[0] * v[0] + heading[1] * v[1] < 0:
                    cost += LIFT_WRONG_WAY
            else:
                ow = w["tags"].get("oneway:bicycle") or w["tags"].get("oneway")
                if heading and ow in ("yes", "-1"):
                    dot = heading[0] * v[0] + heading[1] * v[1]
                    if (ow == "yes" and dot < 0) or (ow == "-1" and dot > 0):
                        cost += WRONG_WAY
                if not w["bike"]:
                    cost += NOT_BIKE
            c[wid] = (cost, d)
        cands.append(c)
    score = {k: v[0] for k, v in cands[0].items()}
    back = []
    for i in range(1, len(pts)):
        ns, bp = {}, {}
        for k, (e, _) in cands[i].items():
            best, arg = 1e18, None
            for j, s in score.items():
                if j == k:
                    tc = 0.0
                elif j is None or k is None or k in net.connected[j]:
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
    dists = [cands[i][w][1] if w is not None else None for i, w in enumerate(path)]
    return path, dists


def label(net, wid):
    if wid is None:
        return "(off network)", None, None
    w = net.ways[wid]
    if w["kind"] == "lift":
        return w["name"] or "(lift)", None, "lift"
    return w["name"] or "(unnamed)", w["difficulty"], "trail"


def segments(net, pts, path, dists, min_dur=6.0):
    raw = []
    for i, wid in enumerate(path):
        name, diff, kind = label(net, wid)
        if raw and raw[-1]["name"] == name:
            raw[-1]["i1"] = i
            raw[-1]["ids"].add(wid)
        else:
            raw.append({"name": name, "difficulty": diff, "kind": kind, "i0": i, "i1": i, "ids": {wid}})
    merged = []
    for s in raw:
        dur = pts[s["i1"]]["t"] - pts[s["i0"]]["t"]
        if dur < min_dur and merged:
            merged[-1]["i1"] = s["i1"]
            merged[-1].setdefault("absorbed", []).append(s["name"])
            continue
        if merged and merged[-1]["name"] == s["name"]:
            merged[-1]["i1"] = s["i1"]
            continue
        merged.append(s)
    out = []
    for s in merged:
        seg = pts[s["i0"]:s["i1"] + 1]
        dist = sum(math.hypot(seg[k + 1]["xy"][0] - seg[k]["xy"][0], seg[k + 1]["xy"][1] - seg[k]["xy"][1])
                   for k in range(len(seg) - 1))
        own = [dists[i] for i in range(s["i0"], s["i1"] + 1)
               if dists[i] is not None and label(net, path[i])[0] == s["name"]]
        share = len(own) / max(1, s["i1"] - s["i0"] + 1)
        med = sorted(own)[len(own) // 2] if own else None
        if s["kind"] in ("trail", "lift") and med is not None:
            conf = "high" if med <= 8 and share >= 0.8 else ("medium" if med <= 18 and share >= 0.6 else "low")
        else:
            conf = None
        out.append({"name": s["name"], "difficulty": s["difficulty"], "kind": s["kind"],
                    "t0": round(seg[0]["t"], 1), "t1": round(seg[-1]["t"], 1), "dist_m": round(dist),
                    "drop_m": round(seg[0]["ele"] - seg[-1]["ele"]), "max_kmh": round(max(q["spd"] for q in seg) * 3.6, 1),
                    "median_offset_m": round(med, 1) if med is not None else None, "share": round(share, 2),
                    "confidence": conf, "absorbed": s.get("absorbed", [])})
    return out
