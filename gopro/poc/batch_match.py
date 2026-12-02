"""Match every Whistler track against OSM and write a compact index (what a sidecar job would store).
usage: batch_match.py <osm.json> <whistler_all.json> <out.json>
"""
import datetime as dt
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import matcher as M  # noqa: E402


def gpsu_to_iso(s):
    if not s:
        return None
    return dt.datetime.strptime(s, "%y%m%d%H%M%S.%f").replace(tzinfo=dt.timezone.utc).isoformat()


def main(osm, src, out):
    t0 = time.time()
    net = M.Network(M.load_ways(osm))
    vids = json.load(open(src, encoding="utf-8"))
    res = []
    for v in vids:
        pts = M.resample(v["points"])
        if len(pts) < 3:
            continue
        path, dists = M.match(net, pts)
        segs = M.segments(net, pts, path, dists)
        gpsu = next((p["gpsu"] for p in v["points"] if p.get("gpsu") and (p["fix"] or 0) >= 2), None)
        spd = max(p["spd"] for p in pts) * 3.6
        res.append({"path": v["path"], "file": v["file"], "size": v["size"], "camera": v["camera"],
                    "gps_start_utc": gpsu_to_iso(gpsu), "duration": round(pts[-1]["t"], 1),
                    "max_kmh": round(spd, 1), "ele_top": round(max(p["ele"] for p in pts)),
                    "ele_bottom": round(min(p["ele"] for p in pts)), "segments": segs,
                    "bbox": [min(p["lat"] for p in pts), min(p["lon"] for p in pts),
                             max(p["lat"] for p in pts), max(p["lon"] for p in pts)]})
        names = " > ".join(f'{s["name"]}[{s["confidence"] or "-"}]' for s in segs if s["kind"] != "lift" or True)
        print(f'{v["path"]}  {round(pts[-1]["t"])}s  {names}', flush=True)
    json.dump(res, open(out, "w", encoding="utf-8"))
    print("done", len(res), "videos in", round(time.time() - t0), "s")


if __name__ == "__main__":
    main(*sys.argv[1:4])
