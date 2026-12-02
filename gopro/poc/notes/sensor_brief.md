# Brief: "感測器事件" section for Immich Action mode (one design variant)

## Context
We are mocking up a forked Immich photo/video manager. The asset viewer has a right-hand **info panel, 380 px wide**, with a dark theme. A new "Action mode" in that panel shows GoPro telemetry for a mountain-bike video, organised in four collapsible sections. You design the body of **one** of them, the **感測器事件 (sensor events)** section. The parent page draws the section header, the collapse arrow, and the HiLight / track sections; you design only what sits under the header.

The video is playing beside the panel, so this section is a **live companion to video playback**. Values follow the playhead, and clicking an event seeks the video. The user speaks Traditional Chinese (Taiwan), so all UI text must be zh-Hant. Keep labels short and plain, and use no jargon.

## What the user most wants to see (all must be present, prominent, and easy to read while the video plays)
1. **騰空次數 (airtime/jump count)** and **衝擊次數 (impact count)**. Impacts are also used to detect crashes (疑似摔車); there are 0 in this clip, so show that state.
2. **音量峰值 (audio peaks)**: the loud moments (shouts, cheers, crashes).
3. **目前已完成距離 (distance done so far)**: show the current distance AND the total. For example, if the total is 3 km and 2 km is done, show both numbers. In this clip it is e.g. "412 m / 620 m".
4. **速度與海拔 (speed and altitude)**: the current values at the playhead.

Out of scope, so do NOT design them (the parent lists them plainly): G-force series, audio level series, tilt, wind, wet mic, raw acceleration.

## Real data (GX012161.MP4, 102.2 s Whistler bike park run)
`<home>\AppData\Local\Temp\claude\1f5c0fe81e7d3c4e\03209e7e-71c4-464c-9234-def47b12d991\scratchpad\data\action_GX012161.json` (about 4.5 KB). Embed it verbatim as a class field in your component, the same way `D = {...}` is embedded in the reference file.
- `spd` (km/h), `ele` (m), `dist` (cumulative m), `g`, `audPk`, `audRms` (dBFS), `lean`: arrays of 103 values, 1 per second, index = floor(t).
- `distTotal` 620.
- `air`: [{t, dur}], 5 jumps. t is the take-off time in seconds and dur is the airtime in seconds.
- `impacts`: [{t, g}], 4 hits ≥ 4.5 g.
- `crashes`: [] (none).
- `loud`: [{t, db}], 5 audio peaks, in dBFS (0 = max).
- `hl`: HiLight times.
- `segs`: the trail names with t0/t1, which you may use for context.
- `stats`: max speed 46.7, max G, total airtime 2.66 s, longest airtime 0.71 s, elevation max/min.

## Visual language (match the existing Immich dark panel)
- Background #0a0a0a; cards #171717; borders #262626.
- Text #e5e7eb, muted text #a1a1aa.
- Immich accent #accbfa.
- Font: `'Overpass', 'Noto Sans TC', system-ui, sans-serif`, loaded from Google Fonts in `<helmet>`, the same way the reference file does it.
- Use tabular-nums for changing numbers.
- **#f59e0b (amber) is reserved for HiLight bookmarks.** Do not use it for anything else. If you show HiLights on a timeline, draw them as a small bookmark shape in #f59e0b. Bookmark path (24 viewBox): `M17,3H7A2,2 0 0,0 5,5V21L12,18L19,21V5C19,3.89 18.1,3 17,3Z`.
- The playhead / current position is white or #accbfa. You may pick distinct colours for jump / impact / audio markers, but they must not be amber.
- Every clickable target is at least 32 px high. Content fits in 380 px width with 16 px side padding, with no horizontal scroll.

## Component contract (design canvas `.dc.html` format)
Copy the structure of the reference file `...\scratchpad\canvas\project\Main.dc.html`; read it for the format.
- Skeleton:
  - `<!doctype html>` … `<script src="./support.js"></script>` … `<x-dc>`
  - `<helmet>` for fonts and CSS, then the markup, then `</x-dc>`
  - `<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":380,"height":760}}'>`
  - `class Component extends DCLogic { … renderVals() { return {...} } }`
- Template holes are `{{ dotted.path }}` only. No expressions, no ternaries, no calls in holes; compute everything in `renderVals()`.
- Lists use `<sc-for list="{{ arr }}" as="x" hint-placeholder-count="3">…{{ x.field }}…</sc-for>`.
- Conditions use `<sc-if value="{{ bool }}" hint-placeholder-val="{{ true }}">`.
- Events use `onClick="{{ fn }}"`.
- Styles are inline `style="..."` attributes and may contain holes (e.g. `width: {{ x.pct }}%`). Use inline SVG for charts (`<path d="{{ p }}">`).
- No `<canvas>`, `<img>`, `<video>`, or external assets other than Google Fonts.
- **Props from the parent:**
  - `this.props.t` is the current video time in seconds (a number, which may be undefined).
  - `this.props.onSeek(seconds)` is a function that may be undefined.
- **Standalone fallback:** when `this.props.t` is undefined, keep your own `state = { t: 20, playing: false }` and a 200 ms setInterval that advances t by 0.2 while playing, looping at 102.2. In that case, show at the very top a slim, clearly secondary "預覽用播放控制" bar with play/pause and a range slider. That bar is NOT part of the design and must be hidden when the parent passes `t`.
- Seeking: call `this.props.onSeek ? this.props.onSeek(x) : this.setState({ t: x })`. Clear the interval in `componentWillUnmount`.
- The parent embeds you as `<dc-import name="Sensor{X}" t="{{ t }}" on-seek="{{ seekTo }}" />`.

## Write exactly one file
`...\scratchpad\canvas\project\Sensor{X}.dc.html`, where X is your letter. Do not touch any other file in `canvas\project`.

## Verify before finishing (required)
1. Make a fresh folder `...\scratchpad\shots\sensor{X}\` and copy into it `...\scratchpad\shots\site\support.js` and your file.
2. Serve it with `python -m http.server <PORT>` (port given below), run in the background.
3. Screenshot it with headless Chrome: `"/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --disable-gpu --window-size=380,900 --virtual-time-budget=8000 --screenshot=<abs path>.png http://localhost:<PORT>/Sensor{X}.dc.html`.
4. Look at the PNG with the Read tool. Fix layout bugs, overflow, unreadable text, or a red logic-error box.
5. Also check a mid-video state. For example, temporarily change the initial state t to 52, screenshot, then restore it to 20.
6. Kill your http.server when done.

## Report back (short)
- File path.
- The design idea in 2–3 sentences.
- How each of the 4 must-have items is shown.
- The screenshot path(s).
- Anything you could not do.
