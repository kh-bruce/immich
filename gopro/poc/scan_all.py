"""Read-only: scan every GoPro MP4 under the given folders, keep GPS tracks in the Whistler area.
usage: scan_all.py <out.json> <folder> [<folder> ...]
"""
import json
import os
import sys
import traceback

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from extract_track import track  # noqa: E402

LAT = (50.0, 50.2)
LON = (-123.1, -122.8)


def main(out, folders):
    res = []
    for folder in folders:
        for root, _, files in os.walk(folder):
            for name in sorted(files):
                if not name.lower().endswith(".mp4"):
                    continue
                path = os.path.join(root, name)
                try:
                    tr = track(path)
                except Exception:  # noqa: BLE001
                    print("ERR", path, traceback.format_exc(limit=1).splitlines()[-1], flush=True)
                    continue
                good = [p for p in tr["points"] if (p["fix"] or 0) >= 2]
                inside = [p for p in good if LAT[0] < p["lat"] < LAT[1] and LON[0] < p["lon"] < LON[1]]
                rel = os.path.relpath(path, os.path.dirname(folder))
                print(f"{rel}  pts={len(tr['points'])} fix={len(good)} whistler={len(inside)}", flush=True)
                if inside and len(inside) > 0.5 * len(good):
                    tr["path"] = rel
                    tr["size"] = os.path.getsize(path)
                    res.append(tr)
    with open(out, "w", encoding="utf-8") as f:
        json.dump(res, f)
    print("whistler videos:", len(res))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
