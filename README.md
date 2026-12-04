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

## Planned Architecture (Clean)

```
jivroxx/
├── src/
│   ├── main/          # Electron main process (Kite/Zerodha, AI, order engine, risk)
│   ├── renderer/      # UI only (HUD theme, trade panels, charts)
│   └── shared/        # Types, constants, validation
├── assets/           # Icons, fonts, 3D-style assets
├── tests/
└── package.json
```

### Core Modules (from original Jiv Trade)

- Order engine + risk limits + kill switch
- Quick Scalp + backup trades
- Paper / Live modes (LIVE requires explicit confirmation)
- Zerodha Kite Connect integration
- AI Suggest / Assist (never invents prices or raises risk)
- Positions, orders, blotter
- Chart analysis + volume learning (to be expanded)
- Auto-updater

## Design Direction

- Red HUD theme (Orbitron / Rajdhani / mono fonts)
- Angular clipped panels, high contrast
- 3D / metallic icon style (Terminator / Transformers vibe)
- Clean, non-floating UI — one primary trade surface

## Status

Repository created. Next steps:

1. Make this repo public (if desired) via GitHub Settings → Danger Zone → Change visibility
2. Scaffold clean Electron + React/Vite or pure Electron structure
3. Extract and modularize order engine, risk, and Kite client
4. Build sorted AI connector
5. Implement clean HUD UI
6. Add tests and auto-update

---

Original source: private `jivbrowser` repository (Jiv Trade modules).
