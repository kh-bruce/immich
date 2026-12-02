# Immich theme (dark mode): tokens and component recipes

These values come from the Immich v3.4.2 source (`C:\code\immich-src\web\src\app.css`) and from `@immich/ui@0.91.0`. The package is unpacked at `...\scratchpad\immich-ui-pkg\package\dist\`; its theme is in `theme/default.css` and its components are in `components/*/*.svelte`. Every mockup must look like a native part of Immich's **dark** theme.

## Font
- Immich uses **Google Sans**. Load it in `<helmet>`:
  `<link href="https://fonts.googleapis.com/css2?family=Google+Sans:wght@400;500;600;700&family=Noto+Sans+TC:wght@400;500;700&display=swap" rel="stylesheet">`
- `font-family: 'Google Sans', 'Noto Sans TC', sans-serif; letter-spacing: 0.1px;`
- Weights:
  - Immich is light-handed. Titles and labels use **500 (medium)**. Use 600 sparingly, for big numbers only. Avoid 700 and above.
  - Use `font-variant-numeric: tabular-nums` for changing numbers.
- Sizes (Tailwind scale): text-xs 12px, text-sm 14px, text-base 16px, text-lg 18px.
  - In the detail panel, the main line is 16px and the secondary line is 14px muted.
  - Section labels are 14px muted (e.g. "詳細資訊").

## Colors (dark)
| token | hex | use |
|---|---|---|
| immich-dark-bg | #0a0a0a | panel / page background |
| (viewer) | #000000 | asset viewer background |
| immich-dark-gray | #212121 | search bar when focused, dropdown panels, popovers |
| light-100 (neutral-900) | #171717 | card background (Card color=secondary) |
| light-200 (neutral-800) | #262626 | default border / dividers |
| neutral-700 | #404040 | input ring, outline-button border when subtle |
| fg (immich-dark-fg) | #e5e7eb | main text |
| ui-dark | #dbdbdb | text on secondary buttons / outline-secondary border |
| muted (Tailwind gray-400) | #99a1af | secondary text |
| gray-500 | #6a7282 | tertiary / disabled text |
| primary-500 | #accbfa | primary: links, active, filled primary buttons (text on it = #000000) |
| primary-100 | #1a2433 | tinted bg (primary badge/card) |
| primary-200 | #314158 | tinted border |
| primary-800 | #dee9fd | text on tinted primary bg |
| success-500 | #48ed98 | (tinted: bg #09311b, border #165b38, text #71fcae) |
| danger-500 | #f67d7d | (tinted: bg #490606, border #801212, text #fbd0d0) |
| warning-500 | #ffd198 | (tinted: bg #3a2600, border #6e4c00) |
| info-500 | #7ab7ff | (tinted: bg #002745, border #014776) |
| logo yellow | #ffb400 | **reserved for HiLight bookmarks only** |
| logo pink | #ed79b5 | |
| logo green | #18c249 | |
| logo blue | #1e83f7 | |

## Semantic colors for this feature (use exactly these)
- **HiLight bookmark: #ffb400** (Immich logo yellow, which is orange-yellow). Draw it with the mdi bookmark path `M17,3H7A2,2 0 0,0 5,5V21L12,18L19,21V5C19,3.89 18.1,3 17,3Z`. Nothing else may use #ffb400.
- **騰空 (jump): #48ed98** (success)
- **衝擊 (impact): #f67d7d** (danger)
- **疑似摔車 (crash):** danger tinted badge (bg #490606, border #801212, text #fbd0d0). "None detected" uses the success tinted badge (bg #09311b, border #165b38, text #71fcae).
- **音量峰值 (audio peak): #ed79b5** (logo pink)
- **Playhead / current position / progress:** #accbfa (primary). White is OK for a thin playhead line.
- Speed / altitude / distance charts: primary #accbfa lines; fills use rgba(172,203,250,0.15).

## Shapes and components (from @immich/ui)
- **Card** (secondary): bg #171717, 1px border #262626, **border-radius 16px** (rounded-2xl), padding 16px. Tinted primary card: bg #1a2433, border #314158.
- **Badge**:
  - 12–14px, weight 500, radius 8px (rounded-lg), padding 2px 10px, inline-flex with a 4px gap.
  - Color schemes: primary uses bg #1a2433, text #dee9fd, border #314158. Secondary uses bg #171717, text #d4d4d4, border #262626.
- **Button**:
  - text-sm 14px, weight 500, gap 4px. Small size is padding 8px 16px (height about 36px); medium is padding 8px 20px (about 40px).
  - Shape `round` = radius 9999px. Default `semi-round` = radius 12px for medium, 8px for small.
  - Variants:
    - filled primary: bg #accbfa, text #000
    - outline secondary: border 1px #dbdbdb, text #dbdbdb, transparent background
    - outline primary: border 1px #accbfa, text #accbfa, bg #1a2433
    - ghost: transparent, with hover bg rgba(255,255,255,0.08)
- **Chip-style toggle** (Immich `SearchButton`):
  - Round outline button, small (padding 8px 16px, 14px, weight 500), with an optional leading mdi icon of 18px.
  - Inactive: border #dbdbdb, text #dbdbdb, transparent background.
  - Active: border #accbfa, text #accbfa, bg #1a2433, and a leading ✓ check icon (mdi check path `M21,7L9,19L3.5,13.5L4.91,12.09L9,16.17L19.59,5.59L21,7Z`).
- **IconButton**: round (radius 9999px), ghost, size medium = 40px square (large 48px). Icons are 24px mdi paths, color #e5e7eb.
- **Checkbox**: 20px square, radius 6px, 2px border #99a1af. When checked: bg #accbfa, border #accbfa, black ✓.
- **Input**: bg #1e2939 (gray-800), ring 1px #404040, radius 8px, padding 10px 16px, text 16px.
- **Dividers**: 1px #262626. In dropdowns, Immich uses a full-width `h-px` line.
- Icons: Material Design Icons (mdi) path data only. Take paths from memory of `@mdi/js` (e.g. mdiBookmark above, mdiMagnify `M9.5,3A6.5,6.5 0 0,1 16,9.5C16,11.11 15.41,12.59 14.44,13.73L14.71,14H15.5L20.5,19L19,20.5L14,15.5V14.71L13.73,14.44C12.59,15.41 11.11,16 9.5,16A6.5,6.5 0 0,1 3,9.5A6.5,6.5 0 0,1 9.5,3M9.5,5C7,5 5,7 5,9.5C5,12 7,14 9.5,14C12,14 14,12 14,9.5C14,7 12,5 9.5,5Z`).
- Elevation: dropdowns use `box-shadow: 0 8px 20px rgba(0,0,0,0.12)`. Cards use shadow-sm.
- Spacing: Immich uses generous 16–20px padding (p-4 / px-5) and 8px gaps between chips.
- Motion: subtle 150–250 ms transitions only.

## Style principles
- Calm, flat, Material-like. No neon glows, gradients or heavy saturated fills. Colour is mostly reserved for small marks, icons and badges.
- Large numbers can use weight 500–600 in #e5e7eb; units go in 12–14px muted text.
- Prefer Immich patterns (Card, Badge, round chip buttons, mdi icons) over custom decoration.
