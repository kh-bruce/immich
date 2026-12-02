"""Read-only survey of GoPro metadata in the fixed_quik* folders.

usage: survey_meta.py <out.json> <sample.mp4>
  - every GX*.MP4 under quikdownloads/fixed_quik*: HMMT list + full HLMT records + ©xyz location
  - <sample.mp4>: every udta box, every udta/GPMF key, every gpmd stream and its keys
"""
import glob
import json
import os
import struct
import sys

sys.path.insert(0, r"<home>\gopro_time_tools")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gopro_common as gc  # noqa: E402
from extract_track import gpmd_samples, klv, decode  # noqa: E402

ROOT = r"<home>\Downloads\quikdownloads"


def hlmt_records(m):
    buf = gc.first_payload(m, "moov/udta/GPMF")
    out = []

    def walk(b, depth=0):
        for key, typ, ssize, rep, data in klv(b):
            if typ == 0 and depth < 6:
                walk(data, depth + 1)
            elif key == b"HLMT" and ssize == 36:
                for i in range(rep):
                    e = data[36 * i:36 * i + 36]
                    t, tin, tout, lat, lon, alt, kind, conf, score = struct.unpack(">IIIiif4sff", e)
                    out.append({"ms": t, "in": tin, "out": tout, "lat": lat, "lon": lon, "alt": round(alt, 1),
                                "type": kind.decode("latin1").strip("\0 "), "conf": round(conf, 3),
                                "score": round(score, 3)})
    if buf:
        walk(buf)
    return out


def short(typ, ssize, rep, data):
    if typ == ord("c"):
        return data.decode("latin1", "replace").rstrip("\0")
    if typ == ord("F"):
        return [data[i:i + 4].decode("latin1") for i in range(0, min(len(data), 32), 4)]
    v = decode(typ, ssize, rep, data)
    if v is None:
        return f"<type {chr(typ) if typ else 0} {ssize}x{rep}>"
    flat = [x for row in v for x in row]
    return flat[:8] + (["…"] if len(flat) > 8 else [])


def dump_gpmf(buf, depth=0, rows=None):
    rows = [] if rows is None else rows
    for key, typ, ssize, rep, data in klv(buf):
        k = key.decode("latin1")
        if typ == 0:
            rows.append(("  " * depth) + k + "/")
            dump_gpmf(data, depth + 1, rows)
        else:
            rows.append(f"{'  ' * depth}{k} {chr(typ)} {ssize}x{rep} = {short(typ, ssize, rep, data)}")
    return rows


def sample_report(path):
    m = gc.read_mp4(path)
    rep = {"file": path, "udta_boxes": sorted({bp for bp, *_ in m["boxes"] if bp.startswith("moov/udta/")})}
    buf = gc.first_payload(m, "moov/udta/GPMF")
    rep["udta_gpmf"] = dump_gpmf(buf) if buf else []
    streams, n = {}, 0
    for t0, blob in gpmd_samples(path, m):
        n += 1
        for key, typ, ssize, rep_, data in klv(blob):
            if key != b"DEVC":
                continue
            for k2, t2, s2, r2, d2 in klv(data):
                if k2 != b"STRM":
                    continue
                items = list(klv(d2))
                name = next((d.decode("latin1", "replace").rstrip("\0") for k, t, s, r, d in items if k == b"STNM"), "?")
                keys = [k.decode("latin1") for k, t, s, r, d in items]
                main = items[-1]
                ent = streams.setdefault(keys[-1], {"name": name, "keys": keys, "samples_per_sec": [], "example": None})
                ent["samples_per_sec"].append(main[3])
                if ent["example"] is None:
                    ent["example"] = short(main[1], main[2], main[3], main[4])
        if n >= 5:
            break
    for v in streams.values():
        v["samples_per_sec"] = sorted(set(v["samples_per_sec"]))
    rep["gpmd_streams"] = streams
    return rep


def main():
    out_path, sample = sys.argv[1], sys.argv[2]
    vids = []
    for path in sorted(glob.glob(os.path.join(ROOT, "fixed_quik*", "GX*.MP4"))):
        try:
            m = gc.read_mp4(path)
        except Exception as e:  # noqa: BLE001
            vids.append({"file": path, "error": str(e)})
            continue
        vids.append({"file": os.path.relpath(path, ROOT), "hmmt": gc.hilights_ms(m), "hlmt": hlmt_records(m),
                     "xyz": gc.gps_from_xyz(m), "dur": round(gc.mvhd_info(m)[1], 2)})
    res = {"videos": vids, "sample": sample_report(sample)}
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, indent=1)
    print("videos", len(vids))


if __name__ == "__main__":
    main()
