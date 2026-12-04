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
│   ├── main/          # Electron main + trading host + AI connector
│   ├── renderer/      # Functional HUD UI
│   └── shared/trading/ # Pure modules
├── .github/workflows/ # Windows .exe build
└── package.json
```

### Core Modules

charges, kiteConnect, paperBroker, discipline, market, orderPrep, openQueue, backups, failover, indicators, pulse, depth, fmt, exitLegs, riskGuard, rateGate, preopen, journal, options, sim

### Working Now

- Trading host with PaperBroker + RiskGuard + market status
- Functional order ticket (BUY/SELL, MARKET/LIMIT)
- Live positions + day P&L
- Watchlist (click to select)
- Live canvas chart with simulated price history
- Quick Scalp that places real paper entry orders
- **Multi-provider AI connector (Grok, Claude, OpenAI)** usable during trade
  - ANALYZE current symbol
  - SCALP SUGGEST (profit / stop)
  - Free-form ask
- Status bar with mode, market, P&L, IST clock
- GitHub Actions builds Windows installer + portable .exe

### AI Setup

Set environment variables before launch:
- `XAI_API_KEY` for Grok
- `ANTHROPIC_API_KEY` for Claude
- `OPENAI_API_KEY` for OpenAI

## Design

- Red HUD theme, high contrast, angular panels
- Clean single trade surface

## Status

- Core trading + AI live (paper mode)
- AI usable during trade for analysis and suggestions
- Next: full scalp exit logic, Kite live mode, auto-learning engine, auto-updates

---

Source modules from private `jivbrowser` (Jiv Trade).
