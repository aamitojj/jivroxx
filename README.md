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
- `src/shared/trading/backups.js` — Quick Scalp backup list planner
- `src/shared/trading/failover.js` — Backup trades failover logic (risk-budgeted switches)
- `src/shared/trading/indicators.js` — Technical indicators (SMA, EMA, RSI, MACD, Bollinger, VWAP, ATR, Supertrend)
- `src/shared/trading/pulse.js` — Market Pulse (sectors, FII/DII flows, why-moving, bar replay)
- `src/shared/trading/depth.js` — Order-book depth analytics + flow tracker
- `src/shared/trading/fmt.js` — Price & time formatting (INR grouping, IST)
- `src/shared/trading/exitLegs.js` — Exit legs (SL/target) mapping helpers
- `src/shared/trading/riskGuard.js` — Pre-trade risk checks (kill switch, limits, rate, hours)
- `src/shared/trading/rateGate.js` — Order rate limiter (sliding window)
- `src/shared/trading/preopen.js` — Pre-open analyser (IEP, gaps, ranking)
- `src/shared/trading/journal.js` — Trade journal helpers + CSV export
- `src/shared/trading/options.js` — Option chain helpers (PCR, max pain, BS IV/greeks)
- `src/shared/trading/sim.js` — Synthetic market feed (QA only)

More pure modules from the original `src/shared/trading/` will be extracted next.

## Design Direction

- Red HUD theme (Orbitron / Rajdhani / mono fonts)
- Angular clipped panels, high contrast
- 3D / metallic icon style (Terminator / Transformers vibe)
- Clean, non-floating UI — one primary trade surface

## Status

- Repository created (private)
- Core pure trading modules extracted
- Next: remaining shared modules + main-process host + HUD UI

---

Original source: private `jivbrowser` repository (Jiv Trade modules).
