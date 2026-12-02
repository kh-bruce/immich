"""Read-only: derive action-mode sensor data (1 Hz series + events) from one GoPro MP4.

usage: sensors.py <out.json> <mp4> <viewer.json>
"""
import json
import math
import os
import sys

sys.path.insert(0, r"<home>\gopro_time_tools")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gopro_common as gc  # noqa: E402
from extract_track import gpmd_samples, walk_streams, decode  # noqa: E402

G = 9.80665


def streams(path):
    m = gc.read_mp4(path)
    out = {"ACCL": [], "AALP": [], "GRAV": [], "WNDM": [], "MWET": []}
    for t0, blob in gpmd_samples(path, m):
        for strm in walk_streams(blob):
            scal = None
            for key, typ, ssize, rep, data in strm:
                k = key.decode("latin1")
                if k == "SCAL":
                    scal = [v[0] for v in decode(typ, ssize, rep, data)]
                elif k in out:
                    rows = decode(typ, ssize, rep, data) or []
                    n = max(1, len(rows))
                    for j, r in enumerate(rows):
                        if scal and k in ("ACCL", "GRAV"):
                            s = scal if len(scal) == len(r) else [scal[0]] * len(r)
                            r = [r[i] / s[i] for i in range(len(r))]
                        out[k].append((t0 + j / n, r))
    return out


def per_sec(samples, dur, fn):
    n = int(math.ceil(dur))
    buckets = [[] for _ in range(n)]
    for t, r in samples:
        i = int(t)
        if 0 <= i < n:
            buckets[i].append(r)
    return [fn(b) if b else None for b in buckets]


def smooth(vals, w):
    out, acc = [], 0.0
    for i, v in enumerate(vals):
        acc += v
        if i >= w:
            acc -= vals[i - w]
        out.append(acc / min(i + 1, w))
    return out


def main():
    out_path, mp4, viewer = sys.argv[1:4]
    V = json.load(open(viewer, encoding="utf-8"))
    dur = V["duration"]
    S = streams(mp4)

    # acceleration magnitude in g, light low-pass (~10 samples = 50 ms at 200 Hz)
    acc_t = [t for t, _ in S["ACCL"]]
    mag = [math.sqrt(sum(x * x for x in r)) / G for _, r in S["ACCL"]]
    mag_s = smooth(mag, 10)

    # airtime: smoothed |a| < 0.45 g for >= 0.20 s
    air, start = [], None
    for t, g in zip(acc_t, mag_s):
        if g < 0.45 and start is None:
            start = t
        elif g >= 0.45 and start is not None:
            if t - start >= 0.20:
                air.append({"t": round(start, 2), "dur": round(t - start, 2)})
            start = None
    # impact: smoothed |a| peak >= 3.0 g, one event per 1.5 s
    imp = []
    for i in range(1, len(mag_s) - 1):
        g = mag_s[i]
        if g >= 3.0 and g >= mag_s[i - 1] and g >= mag_s[i + 1]:
            if imp and acc_t[i] - imp[-1]["t"] < 1.5:
                if g > imp[-1]["g"]:
                    imp[-1] = {"t": round(acc_t[i], 2), "g": round(g, 1)}
                continue
            imp.append({"t": round(acc_t[i], 2), "g": round(g, 1)})
    raw_peak = max(mag)

    gmax = per_sec(list(zip(acc_t, [[x] for x in mag_s])), dur, lambda b: round(max(x[0] for x in b), 2))

    # audio level: AALP [rms, peak] dBFS
    aud_rms = per_sec(S["AALP"], dur, lambda b: round(max(r[0] for r in b), 1))
    aud_pk = per_sec(S["AALP"], dur, lambda b: round(max(r[1] for r in b), 1))
    loud = []
    pts = sorted(((r[1], t) for t, r in S["AALP"]), reverse=True)
    for p, t in pts:
        if all(abs(t - x["t"]) > 4 for x in loud):
            loud.append({"t": round(t, 1), "db": round(p, 1)})
        if len(loud) >= 5:
            break
    loud.sort(key=lambda x: x["t"])

    # tilt from gravity vector: roll in image plane and pitch, degrees
    def tilt(b):
        gx = sum(r[0] for r in b) / len(b)
        gy = sum(r[1] for r in b) / len(b)
        gz = sum(r[2] for r in b) / len(b)
        roll = math.degrees(math.atan2(gx, gy))
        pitch = math.degrees(math.atan2(gz, math.sqrt(gx * gx + gy * gy)))
        return [round(roll, 1), round(pitch, 1)]
    tilts = per_sec(S["GRAV"], dur, tilt)
    wind = per_sec(S["WNDM"], dur, lambda b: max(r[1] for r in b) if len(b[0]) > 1 else None)
    wet = per_sec(S["MWET"], dur, lambda b: max(r[0] for r in b))

    # cumulative distance from viewer per-second px positions, scaled to the cleaned total
    ps = V["per_sec"]
    cum, d = [0.0], 0.0
    for a, b in zip(ps, ps[1:]):
        d += math.hypot(b[0] - a[0], b[1] - a[1])
        cum.append(d)
    k = V["dist_m"] / cum[-1] if cum[-1] else 0
    dist = [round(c * k) for c in cum]

    res = {
        "file": os.path.basename(mp4), "dur": dur, "dist_total_m": V["dist_m"],
        "series_1hz": {
            "spd_kmh": [p[3] for p in ps], "ele_m": [round(p[2], 1) for p in ps], "dist_m": dist,
            "g_max": gmax, "audio_rms_db": aud_rms, "audio_peak_db": aud_pk,
            "tilt_roll_pitch_deg": tilts, "wind": wind, "mic_wet": wet,
        },
        "events": {"airtime": air, "impacts": imp, "loud": loud},
        "stats": {"accl_raw_peak_g": round(raw_peak, 1), "g_max_smoothed": round(max(mag_s), 2),
                  "airtime_total_s": round(sum(a["dur"] for a in air), 2),
                  "airtime_longest_s": max((a["dur"] for a in air), default=0),
                  "audio_peak_db": max(x for x in aud_pk if x is not None)},
    }
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False)
    print(json.dumps(res["events"], ensure_ascii=False))
    print(json.dumps(res["stats"], ensure_ascii=False))
    print("g_max", gmax[:30])
    print("aud_pk", aud_pk[:30])
    print("tilt", tilts[:10], "wind", wind[:10], "wet", wet[:10])
    print("dist", dist[::10], "n", len(dist), len(gmax))


if __name__ == "__main__":
    main()
