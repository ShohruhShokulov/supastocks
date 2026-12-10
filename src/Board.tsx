import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import Spark from './Spark'
import { pct, useColorMode, useMarket, won } from './lib'

function timeAgo(iso: string) {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000))
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m`
}

export default function Board() {
  const m = useMarket()
  const c = useColorMode()
  const [now, setNow] = useState(new Date())
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t) }, [])

  const joinUrl = window.location.origin
  const sorted = [...m.stocks].sort((a, b) => b.price - a.price)
  const movers = [...m.stocks].sort((a, b) => m.change(b) - m.change(a))
  const marketCap = m.stocks.reduce((sum, s) => sum + s.price * s.supply, 0)
  const tape = sorted.length ? [...sorted, ...sorted] : []

  return (
    <main className="h-dvh flex flex-col overflow-hidden">
      {/* Ticker tape */}
      <div className="border-b border-line bg-panel overflow-hidden whitespace-nowrap py-2">
        <div className="marquee inline-flex gap-10 pl-4">
          {tape.map((s, i) => {
            const ch = m.change(s)
            return (
              <span key={s.id + i} className="num text-lg">
                <span className="font-bold">${s.ticker}</span>{' '}
                <span>{won(s.price)}</span>{' '}
                <span style={{ color: c.color(ch) }}>{ch >= 0 ? '▲' : '▼'} {pct(ch)}</span>
              </span>
            )
          })}
        </div>
      </div>

      {/* Header */}
      <header className="flex items-center justify-between px-8 py-4">
        <div className="flex items-center gap-3">
          <img src="/favicon.svg" className="w-10 h-10" alt="" />
          <div>
            <div className="text-2xl font-extrabold tracking-tight">Supa<span className="text-supa">Stocks</span> <span className="text-muted font-semibold">· Seoul Exchange</span></div>
            <div className="text-xs text-muted">Supabase Builder Day · play money · every project in the room is a stock</div>
          </div>
        </div>
        <div className="flex items-center gap-8">
          <Stat label="Listed" value={String(m.stocks.length)} />
          <Stat label="Market cap" value={won(marketCap)} />
          <Stat label="Traders" value={String(Object.keys(m.players).length)} />
          <div className="text-right">
            <div className="flex items-center gap-2 justify-end text-xs uppercase tracking-widest" style={{ color: m.live ? '#3ecf8e' : '#7d8899' }}>
              <span className={`w-2 h-2 rounded-full ${m.live ? 'live-dot' : ''}`} style={{ background: m.live ? '#3ecf8e' : '#7d8899' }} />
              {m.live ? 'Live' : 'Connecting'}
            </div>
            <div className="num text-xl">{now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Seoul' })} KST</div>
          </div>
          <a href="/trade" className="rounded-lg bg-supa text-black font-bold px-4 py-2">📱 Start trading</a>
          <button onClick={c.toggle} className="text-xs border border-line rounded px-2 py-1 text-muted">{c.mode === 'kr' ? '🇰🇷 Red = up' : '🇺🇸 Green = up'}</button>
        </div>
      </header>

      {m.whale && (
        <div key={m.whale.id} className="fixed inset-x-0 top-24 z-50 flex justify-center pointer-events-none">
          <div className="slide-in rounded-3xl px-10 py-6 shadow-2xl text-center border-2" style={{ background: '#0e131b', borderColor: m.whale.side === 'buy' ? c.up : c.down }}>
            <div className="text-5xl">🐋</div>
            <div className="text-3xl font-extrabold mt-2">WHALE ALERT</div>
            <div className="num text-2xl mt-1">
              {m.players[m.whale.player_id] ?? 'A trader'} <span style={{ color: m.whale.side === 'buy' ? c.up : c.down }}>{m.whale.side === 'buy' ? 'bought' : 'dumped'}</span> {m.whale.qty} ${m.byId[m.whale.stock_id]?.ticker ?? ''} for {won(m.whale.total)}
            </div>
          </div>
        </div>
      )}

      {m.event.phase === 'closed' && (
        <div className="mx-8 mb-4 rounded-2xl border border-yellow-400/60 bg-yellow-400/10 px-6 py-3 flex items-center justify-between slide-in">
          <span className="text-xl font-extrabold">🔔 The market is closed. Final prices are locked.</span>
          {m.leaders[0] && <span className="text-xl">👑 Richest trader: <b>{m.leaders[0].nickname}</b> <span className="num">{won(m.leaders[0].net_worth)}</span></span>}
        </div>
      )}

      <div className="flex-1 grid grid-cols-12 gap-4 px-8 pb-6 min-h-0">
        {/* Heat grid */}
        <section className="col-span-8 grid gap-3 content-start overflow-hidden" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
          {sorted.map((s) => {
            const ch = m.change(s)
            const col = c.color(ch)
            const glow = Math.min(Math.abs(ch) / 30, 1)
            return (
              <div key={s.id}
                className={`rounded-2xl border p-4 flex flex-col gap-2 transition-colors ${m.flash[s.id] === 'up' ? 'flash-up' : m.flash[s.id] === 'down' ? 'flash-down' : ''}`}
                style={{ borderColor: ch === 0 ? '#1c2431' : col, background: `color-mix(in srgb, ${col} ${Math.round(glow * 22)}%, #0e131b)` }}>
                <div className="flex justify-between items-start">
                  <div className="min-w-0">
                    <div className="num text-2xl font-extrabold">${s.ticker}</div>
                    <div className="text-sm text-muted truncate">{s.name}</div>
                  </div>
                  <div className="num text-lg font-bold" style={{ color: col }}>{pct(ch)}</div>
                </div>
                <Spark ticks={m.ticks[s.id]} color={col} w={190} h={40} />
                <div className="flex justify-between items-end">
                  <div className="num text-2xl font-bold">{won(s.price)}</div>
                  <div className="text-xs text-muted num">{s.supply} sh · vol {won(s.volume)}</div>
                </div>
              </div>
            )
          })}
          {!sorted.length && <p className="text-muted">Waiting for the opening bell…</p>}
        </section>

        {/* Right rail */}
        <aside className="col-span-4 flex flex-col gap-4 min-h-0">
          <div className="rounded-2xl bg-white p-4 flex items-center gap-4">
            <QRCodeSVG value={joinUrl} size={132} />
            <div className="text-black">
              <div className="text-xs uppercase tracking-widest font-bold text-gray-500">Scan to trade</div>
              <div className="text-xl font-extrabold leading-tight mt-1">List your project.<br />Buy the room.</div>
              <div className="num text-sm mt-2 text-gray-600 break-all">{joinUrl.replace(/^https?:\/\//, '')}</div>
            </div>
          </div>

          <Prediction stocks={sorted} realTop={m.event.real_top} />

          <Panel title="🔥 Top movers (10 min)">
            {movers.slice(0, 3).map((s) => (
              <div key={s.id} className="flex justify-between num text-lg py-1">
                <span className="font-bold">${s.ticker}</span>
                <span style={{ color: c.color(m.change(s)) }}>{pct(m.change(s))}</span>
              </div>
            ))}
          </Panel>

          <Panel title="🏆 Richest traders">
            {m.leaders.slice(0, 5).map((l, i) => (
              <div key={l.id} className="flex justify-between py-1">
                <span>{['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`} {l.nickname}</span>
                <span className="num">{won(l.net_worth)}</span>
              </div>
            ))}
          </Panel>

          <Panel title="⚡ Live trades" grow>
            {m.trades.slice(0, 14).map((t) => {
              const s = m.byId[t.stock_id]
              const col = t.side === 'buy' ? c.up : c.down
              return (
                <div key={t.id} className="slide-in flex justify-between gap-2 text-sm py-1 num">
                  <span className="truncate"><span className="text-muted">{m.players[t.player_id] ?? 'trader'}</span> <span style={{ color: col }}>{t.side === 'buy' ? 'bought' : 'sold'}</span> {t.qty} <b>${s?.ticker ?? '…'}</b></span>
                  <span className="text-muted shrink-0">{timeAgo(t.created_at)}</span>
                </div>
              )
            })}
            {!m.trades.length && <p className="text-muted text-sm">No trades yet. Be the first.</p>}
          </Panel>
        </aside>
      </div>
    </main>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="text-right">
      <div className="text-[10px] uppercase tracking-widest text-muted">{label}</div>
      <div className="num text-xl font-bold">{value}</div>
    </div>
  )
}

function Panel({ title, children, grow }: { title: string; children: React.ReactNode; grow?: boolean }) {
  return (
    <div className={`rounded-2xl bg-panel border border-line p-4 ${grow ? 'flex-1 min-h-0 overflow-hidden' : ''}`}>
      <div className="text-xs uppercase tracking-widest text-muted mb-2">{title}</div>
      {children}
    </div>
  )
}

function Prediction({ stocks, realTop }: { stocks: { ticker: string; price: number }[]; realTop: string[] }) {
  const marketTop = stocks.slice(0, 3).map((s) => s.ticker)
  const revealed = realTop.length > 0
  const hits = marketTop.filter((t) => realTop.includes(t)).length
  return (
    <div className={`rounded-2xl border p-4 ${revealed ? 'border-supa bg-supa/10 slide-in' : 'bg-panel border-line'}`}>
      <div className="text-xs uppercase tracking-widest text-muted mb-2">📊 Market vs real votes</div>
      <div className="grid grid-cols-2 gap-3 num">
        <div>
          <div className="text-[10px] uppercase text-muted mb-1">Market predicts</div>
          {marketTop.map((t, i) => (
            <div key={t} className="py-0.5">{i + 1}. <b>${t}</b> {revealed && (realTop.includes(t) ? '✅' : '❌')}</div>
          ))}
        </div>
        <div>
          <div className="text-[10px] uppercase text-muted mb-1">Real votes</div>
          {revealed ? realTop.map((t, i) => <div key={t} className="py-0.5">{i + 1}. <b>${t}</b></div>)
            : <div className="text-muted text-sm">Revealed at minute 60…</div>}
        </div>
      </div>
      {revealed && <div className="mt-3 text-center text-xl font-extrabold">The room called {hits}/3 {hits >= 2 ? '🔮' : '🤔'}</div>}
    </div>
  )
}
