# Web Waveform Generator

[Live demo](https://adrianscheit.github.io/web-waveform-generator/)

A small browser-based oscilloscope and tone generator built with the Web Audio API. You can
create multiple generators per output channel, shape their waveforms (type, frequency, wave
shaper slope/shift, gain) and watch the result on a live oscilloscope.

## Features

- Web Audio API oscillator with `sine`, `square`, `sawtooth` and `triangle` waveforms
- Wave shaper with adjustable slope and shift (PWM-style) and a live transfer curve preview
- Per-generator frequency and gain controls, plus a per-channel gain control
- Per-generator **HOLD** checkboxes and a master **HOLD all** checkbox: held generators keep their
  settings but are muted, with a short gain ramp to avoid clicks
- Channel 0 starts with one sine generator already present and on HOLD
- Oscilloscope per output channel, redrawn when generator settings change (triggered for a stable display)
- Time axis (`x = t`, in ms) with grid and per-channel time zoom for inspecting different frequencies
- Live measurement readout per oscilloscope: estimated frequency and peak-to-peak amplitude of the visible trace
- Output limiter to prevent clipping and excessive volume
- Add/remove generators at any time
- Audio is created/resumed only from a user gesture (browser autoplay-policy friendly) and starts
  lazily when a generator becomes audible
- Clear notices when audio is unsupported, blocked or no output device is found
- Minimal responsive UI with light/dark color scheme support
- Content Security Policy and referrer meta tags
- No cookies, no tracking, no data stored

## Usage

1. Open the [live demo](https://adrianscheit.github.io/web-waveform-generator/) or the
   locally built `pages/index.html`. Channel 0 already contains a sine generator in HOLD.
2. Uncheck **HOLD** on a generator (or adjust a control) to enable sound. Browsers block audio
   until the user interacts with the page, so the audio context is created and resumed inside
   these gesture handlers. Use **HOLD all** in the toolbar to mute every generator at once.
3. Use **Add generator** to add another oscillator to a channel. Adjust its type, frequency,
   wave shaper, gain and HOLD state.
4. Use each generator's **HOLD** checkbox to mute it while keeping its settings.
5. Press **Remove** on a generator row to stop and clean up that oscillator.

If the browser does not support the Web Audio API, blocks playback, or no audio output device
is available, a notice is shown at the top of the page.

## Development

The project uses [Bun](https://bun.sh/) as its primary tool for installing dependencies,
running scripts, bundling and testing. Dev dependencies are pinned to exact versions (no
ranges or `latest`) so installs are reproducible and easier to audit.

Requirements: Bun 1.4 or newer.

```sh
bun install          # install dependencies
bun run dev          # rebuild pages/index.js on changes (with inline sourcemap)
bun run build        # production build (minified)
bun run typecheck    # TypeScript type checking
bun test             # run unit tests
bun run check        # typecheck + tests + build (what CI runs)
```

The production bundle is written to `pages/index.js` and is ignored by git. The static site
in `pages/` (`index.html`, `styles.css`, generated `index.js`) is what gets deployed.

### Project structure

```
src/
  main.ts              entry point, lazy audio lifecycle, notices, UI orchestration
  audio-errors.ts      maps Web Audio errors to user-facing notices
  channel.ts           output channel UI, analyser and oscilloscope rendering
  channels.ts          builds channels, master HOLD and limiter routing
  generator.ts         oscillator + wave shaper + gain UI/audio graph (HOLD-aware)
  wave-shaper-curve.ts canvas rendering of the wave shaper transfer curve
  curve.ts             pure wave shaper curve math
  waveform.ts          pure oscilloscope trigger and measurement helpers
  util.ts              small shared helpers (clamp, parsing, formatting)
pages/
  index.html           static page with CSP / security meta tags
  styles.css           minimal UI styles
tests/
  *.spec.ts            unit tests run with `bun test`
```

### Testing

Unit tests live in `tests/*.spec.ts` and run with the built-in Bun test runner. They cover
the pure wave shaper math, oscilloscope trigger and measurement helpers, audio error
classification/messages and shared utility helpers.
Keep new logic in pure functions where possible so it is easy to test without a browser.

### Deployment

`.github/workflows/pipeline.yml` runs type checking, tests and the production build on pushes
to `main` and on pull requests. On pushes to `main`, the `pages/` directory is uploaded and
deployed to GitHub Pages via the official Pages actions.

## Browser support

Requires a browser with the Web Audio API and Canvas 2D support. Audio output starts only
after a user gesture (such as unchecking a HOLD checkbox or changing a control), in line with
browser autoplay policies.

## Privacy

This page does not use cookies, does not save any user data, is not a commercial page and has
no external network dependencies.
