# JivRoxx

**Clean standalone Jiv Trade** — Terminator & Transformers inspired trading + analysis desktop app.

No browser shell. Only trading, analysis, advanced AI bot, auto-learning, and auto-updates.

## Goals

- All core Jiv Trade features, cleaned and improved
- Terminator / Transformers aesthetic (angular HUD, red-on-black)
- Sorted AI connector interface
- Advanced trading BOT (Quick Scalp, backups, paper/live, risk)
- Chart / volume / trade auto-learning
- Auto-updates
- Highly tested and focused

## Architecture

```
jivroxx/
├── src/
│   ├── main/          # Electron main + trading host + AI + Kite + local config
│   ├── renderer/      # Functional HUD UI
│   └── shared/trading/ # Pure modules
├── .github/workflows/ # Windows .exe build
└── package.json
```

### Core Modules

charges, kiteConnect, paperBroker, discipline, market, orderPrep, openQueue, backups, failover, indicators, pulse, depth, fmt, exitLegs, riskGuard, rateGate, preopen, journal, options, sim

### Working Now

- Trading host with PaperBroker + **RiskGuard + Discipline Lock**
- **Kill switch** (header button — KILL / RESUME)
- **PAPER / LIVE mode switch** (LIVE requires Kite session)
- Functional order ticket (BUY/SELL, **MARKET / LIMIT / SL / SL-M**) blocked by risk + discipline
- **Orders blotter** with individual cancel, **Cancel All**, and **modify** (click order → change price/qty)
- Live positions + day P&L
- Watchlist (click to select)
- Live canvas chart with **SMA 20**, **Supertrend**, and **RSI** label
- **Depth panel** (simulated 5-level bid/ask)
- **Quick Scalp with full entry + exit**
  - Arms → places MARKET BUY
  - Sets target (entry + profit) and stop (entry − profit)
  - Auto-exits at target or stop with MARKET SELL
  - Tracks net P&L per scalp
- **Kite Connect — full login + live orders**
  - Save API key + secret in-app
  - **CONNECT / LOGIN** opens the Kite login URL
  - Paste **request_token** → **SET TOKEN** (exchanges for real access_token via checksum)
  - Live mode routes orders to `https://api.kite.trade/orders/regular`
  - Status display
- Multi-provider AI (Grok, Claude, OpenAI) — fully in-app
  - Paste API key in the AI panel → saved locally
  - ANALYZE current symbol
  - SCALP SUGGEST
  - Usable during trade
- Status bar with mode, market, P&L, kill/discipline state, IST clock
- GitHub Actions builds Windows installer + portable .exe

### AI Setup

Open the app → AI panel → paste key for Grok / Claude / OpenAI → SAVE KEY.

### Kite Setup (live trading)

1. Order panel → KITE → paste API key and secret → **SAVE KEYS**
2. Click **CONNECT / LOGIN** (opens Kite in browser)
3. After login, copy the `request_token` from the redirect URL
4. Paste it → **SET TOKEN** (exchanges for access token)
5. Switch the header dropdown to **LIVE**

Orders placed while in LIVE mode are sent to Zerodha.

## Design

- Red HUD theme, high contrast, angular panels
- Clean single trade surface

## Status

- Core trading + AI + Discipline + Kill switch + full Quick Scalp + **real Kite login + live order placement** + SMA/Supertrend/RSI chart + depth live
- PAPER remains the safe default
- Remaining: live order modify/cancel, auto-updates, more auto-learning

---

Source modules from private `jivbrowser` (Jiv Trade).
