# GoPro proof-of-concept scripts

Python prototypes written while scoping the features in `../SPEC.md`. They are reference material for porting to the Immich server, not part of the build.

- All scripts only read media; they never write to the source folders.
- Several import `gopro_common.py` from `<home>\gopro_time_tools`.

| Script | What it does |
|---|---|
| `extract_track.py` | Extracts the GPMF GPS5/GPS9 track from GoPro MP4 files into JSON. |
| `sensors.py` | Derives Action-mode sensor data (1 Hz series plus airtime, impact and loud events) from one MP4. |
| `build_action.py` | Builds the compact Action-mode data blob for GX012161, which the mockup uses. |
| `survey_meta.py`, `survey_summary.py` | Survey which GoPro metadata exists across the `fixed_quik*` folders. |
| `scan_all.py` | Scans every GoPro MP4 under the given folders and keeps tracks in the Whistler area. |
| `matcher.py`, `match_trails.py` | HMM / Viterbi map matcher: GPS track → OSM trail and lift segments. |
| `batch_match.py` | Matches every Whistler track and writes a compact index. |
| `one_video.py`, `chapters.py`, `osm_summary.py` | Ad-hoc helpers: match one video, list chapters, summarize the OSM data. |

`data/` holds sample outputs for GX012161 and GX012020 plus scan and match logs.

`data/whistler_all.json` holds the GPS tracks of the 209 Whistler videos (54 MB), written by `scan_all.py`. It is git-ignored, so it exists only on this machine.

The OSM trail data these scripts were run with (downloaded 2026-12-02) was never added to the repo. The server uses its own frozen snapshot from 2025-09-01: see `../PART3.md` and `../tools/build_trail_snapshot.py`.

`notes/` holds the design briefs used for the mockups: the sensor-section brief and the Immich theme tokens.
