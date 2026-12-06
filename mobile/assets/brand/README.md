# ChillTogether brand

The mark is two overlapping speech bubbles, and the front one holds a play button: chatting while you watch and listen together. Both bubbles use coral `#FF6B4A`. The play button and the gap between the bubbles are cut out, so the mark works on dark and light backgrounds.

The wordmark is "chill" (white on dark, ink `#0A0A0A` on light) + "together" (coral), both in Inter Display Bold, converted to outlines.

## Source files (this folder)
- `logo-mark.svg`: the mark, transparent
- `app-icon.svg`: the app icon artwork (ink background, full-bleed)
- `logo-lockup-on-dark.svg` / `logo-lockup-on-light.svg`: mark + wordmark

## App assets (`mobile/assets/`, used by `app.json` and the UI)
- `icon.png`: 1024 px app icon (iOS + fallback)
- `adaptive-icon.png` + `adaptive-icon-monochrome.png`: Android adaptive icon foreground and themed (monochrome) icon, background `#0A0A0A`
- `favicon.png`: web favicon
- `splash-icon.png`: splash screen image (ink `#0A0A0A` background)
- `brand-mark.png` (@2x, @3x): the in-app mark (`BrandMark` in `BrandMark.tsx`)
- `logo-lockup-on-dark.png` / `logo-lockup-on-light.png` (@2x, @3x, 40 pt tall): the full logo shown in the Feed header and on onboarding (`BrandLockup`, picked by the current theme)
