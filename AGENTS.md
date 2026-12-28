# AGENTS.md

Guidance for AI coding agents working in this repository.

## Overview

A static browser app: a small oscilloscope / tone generator built with the Web Audio API and
Canvas 2D. The generated bundle is written to `pages/index.js` and the static site in `pages/`
is deployed to GitHub Pages.

## Stack

- **Runtime / package manager / bundler / test runner:** Bun (1.4+). Do not introduce Node/npm
  scripts or `package-lock.json`.
- **Dependencies:** pin dev dependencies to exact versions in `package.json` (no `^`/`~`/`latest`)
  and keep `bun.lock` in sync.
- **Language:** TypeScript in strict mode (see `tsconfig.json`), `verbatimModuleSyntax` is on —
  use `import type` for type-only imports.
- **Tests:** `bun test` with `tests/*.spec.ts`.
- **No UI framework or CSS framework.** Plain DOM and minimal CSS.

## Commands

```sh
bun install
bun run dev        # watch build with inline sourcemap
bun run build      # minified bundle -> pages/index.js
bun run typecheck  # tsc --noEmit
bun test           # unit tests
bun run check      # typecheck + test + build (run before finishing any change)
```

## Architecture

- `src/main.ts` — entry point. Owns the `AudioContext` lifecycle, notices, toolbar, animation
  loop and status text.
- `src/channels.ts` — creates one `Channel` per destination channel and connects to the output.
- `src/channel.ts` — per-channel gain, generator table and oscilloscope canvas.
- `src/generator.ts` — oscillator → wave shaper → gain graph and row UI.
- `src/wave-shaper-curve.ts` — draws the curve; math lives in `src/curve.ts`.
- `src/waveform.ts` — pure oscilloscope trigger and measurement helpers for a stable trace
  and the frequency/amplitude readout.
- `src/audio-errors.ts` — classifies Web Audio errors into issue kinds and user messages.
- `src/util.ts` — shared pure helpers (`clamp`, `parseClamped`, `formatGainPercent`).
- `pages/index.html`, `pages/styles.css` — static shell and styles.

## Important constraints

### Audio autoplay policy

Never create or resume an `AudioContext` during page load. The UI (channels, generators, scope)
is rendered immediately, but the context is created/resumed lazily inside a user gesture handler
(the first control interaction that makes a generator audible, e.g. unchecking a HOLD checkbox).
If `state !== 'running'`, surface a notice instead of silently failing.

### Instrument controls (HOLD)

There are no Start/Pause/Resume buttons. Each `Generator` has a `HOLD` checkbox and the toolbar
has a master `HOLD all` checkbox (`#hold`). HOLD keeps settings but mutes the generator (ramped
gain). Master HOLD overrides every generator's own HOLD via `Generator.setExternalHold`. Channel 0
is seeded with one sine generator that starts on HOLD. Audio nodes are attached/detached lazily
(`Generator.attach/detach`, `Channel.attach/detach`, `Channels.attach/detach`) so the UI can
exist before any `AudioContext`.

### User-facing audio notices

Keep error handling for: unsupported Web Audio API, blocked audio (`NotAllowedError` /
autoplay), missing audio output device, and unknown errors. Route errors through
`classifyAudioError` / `audioIssueMessage` so messages stay consistent and testable.

### Content Security Policy

`pages/index.html` uses a strict CSP (`default-src 'none'`, `script-src 'self'`,
`style-src 'self'`). Therefore:

- No inline `<script>`, no inline event handlers (`onclick=...`) and no inline `style`.
- No `eval`, `new Function` or remote scripts/styles/fonts.
- Load generated JS from `pages/index.js` and CSS from `pages/styles.css`.
- Keep the bundle free of eval-like constructs (Bun's production build is fine).

### Oscilloscope rendering

The oscilloscope is event-driven, not a continuous animation loop. A channel redraws only when
one of its generators or the channel gain changes (see `Channel.scheduleDraw`). Do not reintroduce
a `requestAnimationFrame`/`setInterval` redraw loop; the trace should stay still between changes.
Keep the rising-edge trigger (`findTriggerOffset`) so snapshots are phase-stable. The oscilloscope
canvas includes a full-width time axis in milliseconds, a grid, and a per-channel zoom control
(`getVisibleSamples` / `zoom`); zoom changes only the displayed sample window, not audio.

### Web Audio gotchas

- `WaveShaperNode.curve` copies the array on assignment. After mutating a curve buffer, reassign
  `waveShaper.curve` (see `Generator.syncWaveShaperCurve`) or the audio graph will not update.
- The output goes through a `DynamicsCompressorNode` limiter in `Channels` to prevent clipping.
- Use `parseClamped` from `src/util.ts` for all numeric input values.

### Code style

- 4 spaces, double quotes in TS, semicolons, trailing commas in multiline calls.
- Keep modules small and pure where possible; put browser-independent logic in pure functions
  so it can be unit tested.
- Validate/clamp numeric input using helpers in `src/util.ts`.
- Clean up audio nodes on removal (`Generator.dispose`) and avoid leaks.
- Keep dependency count low; do not add libraries unless necessary.

### Tests

- Add or update `tests/*.spec.ts` for new pure logic and bug fixes.
- Tests must run in `bun test` without a browser.
- Always run `bun run check` before considering work complete.

## CI / deployment

`.github/workflows/pipeline.yml` runs on pushes to `main`, pull requests and manual dispatch.
It installs with `bun install --frozen-lockfile`, runs typecheck, tests and build; only pushes
to `main` deploy the `pages/` folder to GitHub Pages. Commit `bun.lock` when dependencies
change.
