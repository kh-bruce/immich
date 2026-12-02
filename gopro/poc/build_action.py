"""Build the compact action-mode data blob for GX012161 (read-only inputs)."""
import json, statistics, sys
sys.path.insert(0, r"<home>\gopro_time_tools")
S = json.load(open("data/sensors_GX012161.json", encoding="utf-8"))
V = json.load(open("data/viewer_GX012161.json", encoding="utf-8"))
s = S["series_1hz"]
rolls = [r[0] for r in s["tilt_roll_pitch_deg"] if r]
med = statistics.median(rolls)
lean = [round(r[0] - med) if r else 0 for r in s["tilt_roll_pitch_deg"]]
imp = [e for e in S["events"]["impacts"] if e["g"] >= 4.5]
out = {
  "file": "GX012161.MP4", "dur": 102.2, "distTotal": V["dist_m"],
  "spd": s["spd_kmh"], "ele": [round(x) for x in s["ele_m"]], "dist": s["dist_m"],
  "g": s["g_max"], "audPk": s["audio_peak_db"], "audRms": s["audio_rms_db"], "lean": lean,
  "air": S["events"]["airtime"], "impacts": imp, "crashes": [], "loud": S["events"]["loud"],
  "hl": [33.933, 37.671, 56.783],
  "segs": [{"name": x["name"], "t0": x["t0"], "t1": x["t1"]} for x in V["segments"]],
  "stats": {"maxSpd": 46.7, "maxG": S["stats"]["g_max_smoothed"], "rawPeakG": S["stats"]["accl_raw_peak_g"],
            "airTotal": S["stats"]["airtime_total_s"], "airLongest": S["stats"]["airtime_longest_s"],
            "eleMax": 762, "eleMin": 671}
}
json.dump(out, open("data/action_GX012161.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print(len(json.dumps(out)), "bytes; impacts>=4.5g", imp, "lean range", min(lean), max(lean))
