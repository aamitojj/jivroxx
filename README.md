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
│   └── shared/        # Types, constants, validation, pure trading logic
│       └── trading/    # ← Core pure modules
├── assets/           # Icons, fonts, 3D-style assets
├── tests/
└── package.json
```

### Core Modules Extracted (so far)

- `src/shared/trading/charges.js` — Zerodha charges calculator (critical for accurate P&L)
- `src/shared/trading/kiteConnect.js` — Kite key validation & status helpers
- `src/shared/trading/paperBroker.js` — Full paper trading engine (for testing + paper mode)
- `src/shared/trading/discipline.js` — Discipline Lock / risk engine
- `src/shared/trading/market.js` — Indian market calendar, sessions, AMO windows, pre-open clock
- `src/shared/trading/orderPrep.js` — Low-latency order validation, tick/lot rounding, exit builders
- `src/shared/trading/openQueue.js` — 09:15:00.000 open queue with retries & reconciliation (critical for scalp speed)

More pure modules from the original `src/shared/trading/` will be extracted next (backups, failover, planner, indicators, etc.).

## Design Direction

- Red HUD theme (Orbitron / Rajdhani / mono fonts)
- Angular clipped panels, high contrast
- 3D / metallic icon style (Terminator / Transformers vibe)
- Clean, non-floating UI — one primary trade surface

## Status

- Repository created
- Core pure trading modules extracted (charges, risk, paper broker, market, order prep, open queue)
- Next: remaining shared modules + main-process host + HUD UI

**Note on visibility:** The connected GitHub tools do not support changing a repository from private to public. To make it public, go to GitHub → aamitojj/jivroxx → Settings → Danger Zone → Change repository visibility → Public.

---

Original source: private `jivbrowser` repository (Jiv Trade modules).
