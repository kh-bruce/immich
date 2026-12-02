import json, os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, r"<home>\gopro_time_tools")
import matcher as M
import gopro_common as gc
osm, src, fname, mp4, out = sys.argv[1:6]
net = M.Network(M.load_ways(osm))
v = next(x for x in json.load(open(src, encoding="utf-8")) if x["file"] == fname)
pts = M.resample(v["points"])
path, dists = M.match(net, pts)
segs = M.segments(net, pts, path, dists)
for s in segs: print(s)
lat = [p["lat"] for p in pts]; lon = [p["lon"] for p in pts]
box = (min(lat) - 0.006, min(lon) - 0.009, max(lat) + 0.006, max(lon) + 0.009)
ways = []
for w in net.ways.values():
    if any(box[0] < a < box[2] and box[1] < b < box[3] for a, b in w["ll"]):
        ways.append({"id": w["id"], "kind": w["kind"], "name": w["name"], "difficulty": w["difficulty"],
                     "bike": "customers" if w["bike"] else None, "ll": [[round(a, 6), round(b, 6)] for a, b in w["ll"]]})
m = gc.read_mp4(mp4)
print("mvhd", gc.mvhd_info(m)); print("video", gc.video_stream_info(m)); print("size", os.path.getsize(mp4)); print("gpmf", gc.gpmf_strings(m)); print("hilights", gc.hilights_all(m) if hasattr(gc, "hilights_all") else None)
print("first gpsu", next((p["gpsu"] for p in v["points"] if p.get("gpsu")), None))
json.dump({"file": fname, "camera": v["camera"], "track": [[round(p["lat"], 6), round(p["lon"], 6), round(p["t"], 1), round(p["ele"], 1), round(p["spd"] * 3.6, 1)] for p in pts],
           "segments": segs, "ways": ways}, open(out, "w", encoding="utf-8"))
