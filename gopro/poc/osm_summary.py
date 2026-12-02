import json, sys, collections
d = json.load(open(sys.argv[1], encoding="utf-8"))
els = d["elements"]
ways = [e for e in els if e["type"] == "way"]
c = collections.Counter()
named = []
for w in ways:
    t = w.get("tags", {})
    hw = t.get("highway"); aw = t.get("aerialway")
    if hw or aw:
        c[(hw, aw, "mtb" if any(k.startswith("mtb") for k in t) else "")] += 1
    if (hw in ("path", "track", "cycleway", "bridleway", "footway") or aw) and t.get("name"):
        named.append((t.get("name"), hw or "aerialway=" + aw, t.get("mtb:scale"), t.get("mtb:scale:imba"), t.get("bicycle"), t.get("oneway:bicycle") or t.get("oneway")))
print(len(els), "elements", len(ways), "ways")
for k, v in c.most_common(): print(v, k)
print(len(named), "named")
for n in sorted(set(named), key=lambda x: str(x)): print(n)
