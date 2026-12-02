import glob, os, sys, collections
sys.path.insert(0, r"<home>\gopro_time_tools")
import gopro_common as gc
fs = sorted(glob.glob(r"<home>\Downloads\quikdownloads\fixed_quik*\GX*.MP4"))
ch = collections.Counter(os.path.basename(f)[2:4] for f in fs); print("chapter prefixes", ch)
by = collections.defaultdict(list)
for f in fs:
    b = os.path.basename(f)
    if b[2:4] != "01" or os.path.exists(f.replace(b, "GX02" + b[4:])):
        m = gc.read_mp4(f)
        by[b[4:8]].append((b, (gc.first_payload(m, "moov/udta/MUID") or b"")[:16].hex(), (gc.first_payload(m, "moov/udta/GUMI") or b"")[:16].hex()))
for k, v in list(by.items())[:4]: print(k, v)
