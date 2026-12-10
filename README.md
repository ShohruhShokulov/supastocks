# 📈 SupaStocks — the Builder Day Exchange

**A live, play-money stock market where the room trades shares in each other's hackathon projects.**

Built in 90 minutes at **Supabase Builder Day Seoul** (Dec 10, 2026).

- 📱 **Trade:** https://supastocks.vercel.app
- 📺 **Big-screen board:** https://supastocks.vercel.app/board

## How it works
1. Scan the QR code, pick a trader name, and get **₩1,000,000** of play money. No sign-up.
2. **IPO your project**: give it a name, a ticker (`$BOT`) and a one-line pitch.
3. **Buy** the projects you believe in and **sell** the hype. Every buy pushes the price up along a bonding curve: `price = ₩1,000 + ₩50 × shares outstanding`.
4. Watch the board: a live ticker tape, a heat grid, top movers, the richest traders and a live trade feed.
5. No insider trading: you can't buy your own stock. Go convince the room instead.

🇰🇷 Colours follow the Korean market convention (**red = up, blue = down**), with a toggle for the US convention.

## Supabase under the hood
| Feature | Use |
|---|---|
| **Postgres functions (RPC)** | `buy`, `sell`, `list_stock`, `join_market` run as single atomic transactions with row locks, so there's no double-spending or overselling. Tested with 20 parallel buys. |
| **Row Level Security** | All tables are read-only to the public. Every write goes through the functions. Player secrets live in a table the API can't read. |
| **Realtime** | `postgres_changes` on `stocks` and `trades` drives the ticker, price flashes and live trade feed on every screen. |
| **pg_cron** | Snapshots every price every 30 seconds so the charts keep moving. |
| **Views** | `leaderboard` computes net worth live (`security_invoker`). |

Schema: [`supabase/migrations`](supabase/migrations).

## Stack
Vite + React + TypeScript + Tailwind v4 · Supabase JS · deployed on Vercel.

```bash
cp .env.example .env.local   # add your Supabase URL + publishable key
npm install && npm run dev
```

*Play money only. Not financial advice, not real trading.*
