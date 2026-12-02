# GoPro fork notes

This is a fork of Immich v3.4.2 on branch `gopro`, adding GoPro features.

- **Spec:** read `gopro/SPEC.md` first. It describes what the features do, and the user reviews it.
- **Language:** reply to the user in Traditional Chinese.
- **Prototypes:** Python proof-of-concept code for GPMF parsing, sensor events and trail matching is in `gopro/poc/`. See its README.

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

## Gotchas

- The repo uses LF line endings (`core.autocrlf=false`). CRLF breaks the container scripts.
- In Git Bash, prefix `docker exec` with `MSYS_NO_PATHCONV=1`.
- If server dependencies are missing:
  ```
  MSYS_NO_PATHCONV=1 docker exec -w /usr/src/app gopro_server pnpm install --frozen-lockfile
  ```
