# JivRoxx

**Clean standalone Jiv Trade** — Terminator & Transformers inspired trading + analysis desktop app.

No browser shell. No visa/ITR/Tor clutter. Only trading, analysis, advanced AI bot, auto-learning, and auto-updates.

## Goals

- Extract and clean the Jiv Trade features from the original Jiv Browser
- Terminator / Transformers aesthetic (angular HUD, red-on-black, 3D-style icons)
- Sorted, clean AI connector interface (multi-provider fallback, local + cloud)
- Advanced trading BOT (Quick Scalp, backups, paper/live modes, risk controls)
- Chart / volume / trade auto-learning
- Auto-updates
- Highly tested, reliable, and focused

## Architecture

```
jivroxx/
├── src/
│   ├── main/          # Electron main process
│   ├── renderer/      # HUD UI (Terminator / Transformers style)
│   └── shared/        # Pure trading logic
│       └── trading/    # Core modules
├── assets/
├── tests/
└── package.json
```

### Core Modules (extracted)

- charges, kiteConnect, paperBroker, discipline, market, orderPrep, openQueue
- backups, failover, indicators, pulse, depth, fmt, exitLegs
- riskGuard, rateGate, preopen, journal, options, sim

### App Scaffold (live)

- `src/main/index.js` + `preload.js` — Electron main process
- `src/renderer/index.html` + `styles.css` + `app.js` — Terminator/Transformers HUD
  - Angular clipped panels, red-on-black theme
  - Watchlist, chart, order ticket, positions, AI connector panels

## Design Direction

- Red HUD theme (Orbitron / Rajdhani / mono fonts)
- Angular clipped panels, high contrast
- 3D / metallic icon style (Terminator / Transformers vibe)
- Clean, non-floating UI — one primary trade surface

## Status

- Repository private
- Pure trading modules extracted
- Electron + HUD UI scaffold running (`npm start`)
- Next: wire trading engine (paper broker + risk), charts, AI connector, and auto-learning

---

Original source: private `jivbrowser` repository (Jiv Trade modules).
