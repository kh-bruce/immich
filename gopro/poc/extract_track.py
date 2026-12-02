"""Read-only: extract the GPMF GPS5/GPS9 track from GoPro MP4 files into JSON.
usage: extract_track.py <out.json> <mp4> [<mp4> ...]
"""
import json
import os
import struct
import sys

sys.path.insert(0, r"<home>\gopro_time_tools")
import gopro_common as gc  # noqa: E402

TYPES = {ord("l"): (">i", 4), ord("L"): (">I", 4), ord("s"): (">h", 2), ord("S"): (">H", 2),
         ord("f"): (">f", 4), ord("d"): (">d", 8), ord("J"): (">Q", 8), ord("j"): (">q", 8),
         ord("b"): (">b", 1), ord("B"): (">B", 1)}


def gpmd_samples(path, m):
    moov = m["moov"]
    for bp, p, h, s in m["boxes"]:
        if bp != "moov/trak":
            continue
        ins = {ip: (ipos, ih, isz) for ip, ipos, ih, isz in m["boxes"] if p < ipos < p + s}
        sd = ins.get("moov/trak/mdia/minf/stbl/stsd")
        if not sd or moov[sd[0] + sd[1] + 12:sd[0] + sd[1] + 16] != b"gpmd":
            continue

        def payload(name):
            b = ins.get("moov/trak/mdia/minf/stbl/" + name)
            return moov[b[0] + b[1]:b[0] + b[2]] if b else None

        stsz, stsc, stts = payload("stsz"), payload("stsc"), payload("stts")
        stco, co64, md = payload("stco"), payload("co64"), ins["moov/trak/mdia/mdhd"]
        d = md[0] + md[1]
        scale = struct.unpack_from(">I", moov, d + (20 if moov[d] == 1 else 12))[0]
        uniform, n = struct.unpack_from(">II", stsz, 4)
        sizes = [uniform] * n if uniform else list(struct.unpack_from(f">{n}I", stsz, 12))
        if stco is not None:
            chunks = list(struct.unpack_from(f">{struct.unpack_from('>I', stco, 4)[0]}I", stco, 8))
        else:
            chunks = list(struct.unpack_from(f">{struct.unpack_from('>I', co64, 4)[0]}Q", co64, 8))
        runs = [struct.unpack_from(">III", stsc, 8 + 12 * i) for i in range(struct.unpack_from(">I", stsc, 4)[0])]
        offsets, si = [], 0
        for ci, off in enumerate(chunks, 1):
            for _ in range([r[1] for r in runs if r[0] <= ci][-1]):
                if si >= n:
                    break
                offsets.append(off)
                off += sizes[si]
                si += 1
        times, t = [], 0
        for i in range(struct.unpack_from(">I", stts, 4)[0]):
            cnt, delta = struct.unpack_from(">II", stts, 8 + 8 * i)
            for _ in range(cnt):
                times.append(t / scale)
                t += delta
        with open(path, "rb") as f:
            for i in range(min(len(offsets), len(times))):
                f.seek(offsets[i])
                yield times[i], f.read(sizes[i])
        return


def klv(buf):
    p = 0
    while p + 8 <= len(buf):
        key, typ, ssize = buf[p:p + 4], buf[p + 4], buf[p + 5]
        rep = struct.unpack_from(">H", buf, p + 6)[0]
        if key == b"\0\0\0\0":
            break
        dlen = ssize * rep
        yield key, typ, ssize, rep, buf[p + 8:p + 8 + dlen]
        p += 8 + ((dlen + 3) // 4) * 4


def decode(typ, ssize, rep, data):
    fmt, w = TYPES.get(typ, (None, None))
    if not fmt:
        return None
    per = ssize // w
    vals = [struct.unpack_from(fmt, data, i * w)[0] for i in range(per * rep)]
    return [vals[i * per:(i + 1) * per] for i in range(rep)]


def walk_streams(buf):
    for key, typ, ssize, rep, data in klv(buf):
        if key == b"DEVC" and typ == 0:
            for k2, t2, s2, r2, d2 in klv(data):
                if k2 == b"STRM" and t2 == 0:
                    yield list(klv(d2))


def track(path):
    m = gc.read_mp4(path)
    pts = []
    for t0, blob in gpmd_samples(path, m):
        for strm in walk_streams(blob):
            scal, gpsu, fix, prec = None, None, None, None
            for key, typ, ssize, rep, data in strm:
                if key == b"SCAL":
                    scal = [v[0] for v in decode(typ, ssize, rep, data)]
                elif key == b"GPSU":
                    gpsu = data.decode("latin1")
                elif key == b"GPSF":
                    fix = decode(typ, ssize, rep, data)[0][0]
                elif key == b"GPSP":
                    prec = decode(typ, ssize, rep, data)[0][0]
                elif key == b"GPS5" and scal:
                    rows = decode(typ, ssize, rep, data)
                    for j, r in enumerate(rows):
                        lat, lon, alt, s2d, s3d = (r[k] / scal[k] for k in range(5))
                        pts.append({"t": round(t0 + j / max(1, len(rows)), 3), "lat": round(lat, 7),
                                    "lon": round(lon, 7), "ele": round(alt, 1), "spd": round(s2d, 2),
                                    "fix": fix, "dop": prec, "gpsu": gpsu})
                elif key == b"GPS9" and scal:
                    for j, r in enumerate(decode_gps9(data, rep)):
                        lat, lon, alt, s2d = (r[k] / scal[k] for k in range(4))
                        pts.append({"t": round(t0 + j / max(1, rep), 3), "lat": round(lat, 7),
                                    "lon": round(lon, 7), "ele": round(alt, 1), "spd": round(s2d, 2),
                                    "fix": r[8], "dop": r[7], "gpsu": None})
    info = gc.gpmf_strings(m)
    return {"file": os.path.basename(path), "camera": info.get("MINF"), "points": pts}


def decode_gps9(data, rep):
    out = []
    for i in range(rep):
        out.append(struct.unpack_from(">lllllllHH", data, i * 32))
    return out


if __name__ == "__main__":
    out = [track(p) for p in sys.argv[2:]]
    for o in out:
        good = [p for p in o["points"] if (p["fix"] or 0) >= 2]
        print(o["file"], o["camera"], "points", len(o["points"]), "fixed", len(good))
        if good:
            print("  lat", min(p["lat"] for p in good), max(p["lat"] for p in good),
                  "lon", min(p["lon"] for p in good), max(p["lon"] for p in good),
                  "ele", min(p["ele"] for p in good), max(p["ele"] for p in good),
                  "maxspd", max(p["spd"] for p in good))
    with open(sys.argv[1], "w", encoding="utf-8") as f:
        json.dump(out, f)
