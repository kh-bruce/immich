# GoPro fork notes

This is our GoPro fork of Immich v3.4.2 (branch `gopro`), version **v1.0.0** (git tag `v1.0.0`). It adds GoPro features: HiLight, GPS track, trail matching, Action mode and search filters.

- **Spec:** read `gopro/SPEC.md` first. It describes what the features do, and the user reviews it.
- **Language:** reply to the user in Traditional Chinese.
- **Progress:** part 1 (server) is done; `gopro/PART1.md` records its 4 steps, the rules, what was verified and the dev-setup gotchas (restart `gopro_server` after code changes). Part 2 (web) is done: `gopro/PART2.md` records its 5 steps, the differences from the design, what was verified and the web dev gotchas (restart `gopro_web` after code changes; web unit tests need `--browser.connectTimeout=500000`). Part 3 (trail matching and search, `gopro/SPEC.md` sections 4 and 5) is done: `gopro/PART3.md` records its steps (1 to 5, plus 4.5 and 4.6 that the user added), the user's decisions, the differences from the design, what each step verified and the dev gotchas. Do one step at a time and stop after it; the user wants to control token usage.
- **Commit names:** start with the part and step from `gopro/PART1.md`, e.g. `part1 step1: GoPro parser (HiLight, GPS, sensor streams)`. Put the details in the body: what was added, how it was verified, and what is not done yet.
- **Prototypes:** Python proof-of-concept code for GPMF parsing, sensor events and trail matching is in `gopro/poc/`. See its README.
- **Trail data:** the frozen OpenStreetMap snapshot (Whistler, 2025-09-01) is `server/src/utils/gopro/data/whistler-trails-2025-09-01.json.gz`, built by `gopro/tools/build_trail_snapshot.py`, which also applies the user's hand fixes (Filthy Ape added, the lower part of Original Sin named). Do not update it: the same video must always get the same trails.

## Dev stack

Run from `docker/`:
```
docker compose -f docker-compose.dev.yml -f docker-compose.gopro.yml up -d
```
- Web is at http://localhost:3000 and the API at :2283.
- The test deploy in `C:\code\immich-test` (official v3.4.2 image) runs alongside it on port 2284. It does the HEVC 1080p transcoding, so dev keeps transcoding off (policy `required`). Dev hot-reload restarts would kill ffmpeg jobs.

## Test media

- `<home>\Downloads\quikdownloads` is mounted read-only at `/mnt/quikdownloads`.
- Never write to it, move it or delete from it.
- The dev library imports only the `fixed_quik*` folders.
- `<home>\gopro_time_tools` is read-only too (user, 2026-12-03). The PoC scripts import `gopro_common.py` from it, so run Python with `-B` to keep it from writing `__pycache__` there.

## Gotchas

- The repo uses LF line endings (`core.autocrlf=false`). CRLF breaks the container scripts.
- In Git Bash, prefix `docker exec` with `MSYS_NO_PATHCONV=1`.
- If server dependencies are missing:
  ```
  MSYS_NO_PATHCONV=1 docker exec -w /usr/src/app gopro_server pnpm install --frozen-lockfile
  ```
