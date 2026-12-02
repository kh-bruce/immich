import json, sys, collections
d = json.load(open(sys.argv[1], encoding="utf-8"))
V = [v for v in d["videos"] if "error" not in v]
print("videos", len(V), "errors", len(d["videos"]) - len(V))
cnt = collections.Counter(); kinds = collections.Counter(); ex = collections.defaultdict(list)
for v in V:
    hm, hl = v["hmmt"], v["hlmt"]
    for x in hm:
        m = [r for r in hl if abs(r["ms"] - x) <= 500]
        cnt["HMMT+HLMT" if m else "HMMT only"] += 1
        if not m: ex["HMMT only"].append((v["file"], x))
    for r in hl:
        kinds[r["type"]] += 1
        both = any(abs(r["ms"] - x) <= 500 for x in hm)
        key = "HLMT(both)" if both else "HLMT only"
        if not both: cnt["HLMT only"] += 1
        ex[key].append((v["file"].split("\\")[-1], r))
print(cnt, kinds)
print("videos with any:", sum(1 for v in V if v["hmmt"] or v["hlmt"]), "HMMT:", sum(1 for v in V if v["hmmt"]), "HLMT:", sum(1 for v in V if v["hlmt"]))
for k in ("HLMT only", "HLMT(both)"):
    print("---", k)
    for f, r in ex[k][:6]: print(f, r)
print("--- HMMT only", ex["HMMT only"][:6])
# field stats for HLMT
for k in ("HLMT only", "HLMT(both)"):
    rs = [r for f, r in ex[k]]
    if rs:
        print(k, "n", len(rs), "lat0", sum(r["lat"] == 0 for r in rs), "in==out==ms", sum(r["in"] == r["out"] == r["ms"] for r in rs),
              "conf", sorted({r["conf"] for r in rs})[:5], "score", sorted({r["score"] for r in rs})[:5], "in/out examples", [(r["ms"], r["in"], r["out"]) for r in rs[:4]])
s = d["sample"]
print("=== sample", s["file"]); print("udta boxes:", s["udta_boxes"])
print("\n".join(s["udta_gpmf"]))
for k, v in s["gpmd_streams"].items(): print(k, v)
