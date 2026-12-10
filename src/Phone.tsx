import { useEffect, useMemo, useState } from 'react'
import Spark from './Spark'
import {
  START_CASH, curveCost, errMsg, loadSession, pct, saveSession, supabase, useColorMode, useMarket, won,
  type Session, type Stock,
} from './lib'

type Tab = 'market' | 'portfolio' | 'list'
type Me = { cash: number; holdings: Record<string, number> }

const ADJ = ['Bullish', 'Diamond', 'Turbo', 'Sleepy', 'Moon', 'Spicy', 'Kimchi', 'Neon', 'Lucky', 'Rocket']
const NOUN = ['Tiger', 'Whale', 'Hamster', 'Magpie', 'Panda', 'Otter', 'Dragon', 'Bee', 'Fox', 'Duck']
const randomNick = () => ADJ[Math.floor(Math.random() * ADJ.length)] + NOUN[Math.floor(Math.random() * NOUN.length)]

export default function Phone() {
  const [session, setSession] = useState<Session | null>(loadSession)
  if (!session) return <Join onJoined={(s) => { saveSession(s); setSession(s) }} />
  return <Trader session={session} onLeave={() => { saveSession(null); setSession(null) }} />
}

function Join({ onJoined }: { onJoined: (s: Session) => void }) {
  const [nick, setNick] = useState(randomNick)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const join = async () => {
    setBusy(true); setErr('')
    const { data, error } = await supabase.rpc('join_market', { p_nickname: nick })
    setBusy(false)
    if (error) return setErr(errMsg(error))
    onJoined({ ...(data as { player_id: string; secret: string }), nickname: nick.trim() })
  }
  return (
    <main className="min-h-dvh flex flex-col justify-center px-6 py-10 max-w-md mx-auto">
      <Logo />
      <h1 className="mt-8 text-4xl font-extrabold leading-tight">Trade the room.</h1>
      <p className="mt-3 text-muted">Every hackathon project here is a stock. Buy the ones you believe in, sell the hype, and climb the leaderboard. You start with <span className="text-white font-semibold">{won(START_CASH)}</span> of play money.</p>
      <label className="mt-8 text-xs uppercase tracking-widest text-muted">Trader name</label>
      <div className="mt-2 flex gap-2">
        <input value={nick} maxLength={20} onChange={(e) => setNick(e.target.value)}
          className="flex-1 rounded-xl bg-panel border border-line px-4 py-3 text-lg outline-none focus:border-supa" />
        <button onClick={() => setNick(randomNick())} className="rounded-xl border border-line px-3 text-xl" aria-label="Random name">🎲</button>
      </div>
      {err && <p className="mt-3 text-sm text-red-400">{err}</p>}
      <button disabled={busy || nick.trim().length < 2} onClick={join}
        className="mt-6 rounded-xl bg-supa text-black font-bold py-4 text-lg disabled:opacity-50 active:scale-[.98] transition">
        {busy ? 'Opening account…' : 'Open my trading account →'}
      </button>
      <p className="mt-6 text-xs text-muted text-center">Play money only. No real trading, no sign-up. Built on Supabase.</p>
    </main>
  )
}

function Logo({ compact }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <img src="/favicon.svg" className="w-8 h-8" alt="" />
      <span className="font-extrabold tracking-tight text-lg">Supa<span className="text-supa">Stocks</span></span>
      {!compact && <span className="ml-1 text-[10px] uppercase tracking-widest text-muted border border-line rounded px-1.5 py-0.5">Seoul Exchange</span>}
    </div>
  )
}

function Trader({ session, onLeave }: { session: Session; onLeave: () => void }) {
  const m = useMarket()
  const c = useColorMode()
  const [tab, setTab] = useState<Tab>('market')
  const [me, setMe] = useState<Me>({ cash: START_CASH, holdings: {} })
  const [open, setOpen] = useState<Stock | null>(null)
  const [toast, setToast] = useState<{ text: string; ok: boolean } | null>(null)

  const loadMe = async () => {
    const [p, h] = await Promise.all([
      supabase.from('players').select('cash').eq('id', session.player_id).maybeSingle(),
      supabase.from('holdings').select('stock_id,qty').eq('player_id', session.player_id),
    ])
    if (!p.data && !p.error) return onLeave() // account no longer exists
    setMe({ cash: p.data?.cash ?? 0, holdings: Object.fromEntries((h.data ?? []).map((x) => [x.stock_id, x.qty])) })
  }
  useEffect(() => { loadMe() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const notify = (text: string, ok = true) => { setToast({ text, ok }); window.setTimeout(() => setToast(null), 2600) }

  const share = async (nick: string, change: number) => {
    const best = Object.entries(me.holdings).sort((a, b) => b[1] * (m.byId[b[0]]?.price ?? 0) - a[1] * (m.byId[a[0]]?.price ?? 0))[0]
    const pick = best && m.byId[best[0]] ? ` My biggest bet: $${m.byId[best[0]].ticker}.` : ''
    const text = `${nick} is ${change >= 0 ? 'up' : 'down'} ${Math.abs(change).toFixed(1)}% on SupaStocks 📈${pick} Trade the room:`
    const url = window.location.origin
    try {
      if (navigator.share) { await navigator.share({ title: 'SupaStocks', text, url }); return }
      await navigator.clipboard.writeText(`${text} ${url}`)
      notify('Copied! Paste it in the event chat 📋')
    } catch { /* share cancelled */ }
  }

  const holdingsValue = useMemo(
    () => Object.entries(me.holdings).reduce((sum, [id, q]) => sum + q * (m.byId[id]?.price ?? 0), 0),
    [me.holdings, m.byId],
  )
  const netWorth = me.cash + holdingsValue
  const pnl = ((netWorth - START_CASH) / START_CASH) * 100
  const myStock = m.stocks.find((s) => s.owner_id === session.player_id)
  const sorted = [...m.stocks].sort((a, b) => b.price - a.price)
  const rank = m.leaders.findIndex((l) => l.id === session.player_id)

  return (
    <main className="min-h-dvh max-w-md mx-auto pb-24">
      <header className="sticky top-0 z-10 bg-bg/90 backdrop-blur border-b border-line px-4 pt-4 pb-3">
        <div className="flex items-center justify-between">
          <Logo compact />
          <button onClick={() => share(session.nickname, pnl)} className="ml-auto mr-2 text-[11px] border border-line rounded px-2 py-1 text-muted whitespace-nowrap" aria-label="Share">📤</button>
          <a href="/board" className="mr-2 text-[11px] border border-line rounded px-2 py-1 text-muted whitespace-nowrap" aria-label="Board">📺</a>
          <button onClick={c.toggle} className="text-[11px] border border-line rounded px-2 py-1 text-muted whitespace-nowrap">
            {c.mode === 'kr' ? '🇰🇷 ▲' : '🇺🇸 ▲'}
          </button>
        </div>
        <div className="mt-3 flex items-end justify-between">
          <div>
            <div className="text-xs text-muted">{session.nickname} · net worth{rank >= 0 && ` · #${rank + 1}`}</div>
            <div className="num text-2xl font-bold">{won(netWorth)}</div>
          </div>
          <div className="text-right">
            <div className="num text-sm font-bold" style={{ color: c.color(pnl) }}>{pct(pnl)}</div>
            <div className="text-xs text-muted num">cash {won(me.cash)}</div>
          </div>
        </div>
      </header>

      {m.event.phase === 'closed' && (
        <div className="mx-4 mt-3 rounded-xl border border-yellow-400/60 bg-yellow-400/10 px-4 py-3 text-sm font-semibold">🔔 The market is closed. Final prices are locked. Check the board for the winner!</div>
      )}

      {tab === 'market' && (
        <ul className="divide-y divide-line">
          {sorted.map((s) => {
            const ch = m.change(s)
            return (
              <li key={s.id}>
                <button onClick={() => setOpen(s)}
                  className={`w-full flex items-center gap-3 px-4 py-3 text-left active:bg-panel ${m.flash[s.id] === 'up' ? 'flash-up' : m.flash[s.id] === 'down' ? 'flash-down' : ''}`}>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="num font-bold">${s.ticker}</span>
                      {s.owner_id === session.player_id && <span className="text-[10px] text-supa border border-supa/40 rounded px-1">YOURS</span>}
                      {me.holdings[s.id] ? <span className="text-[10px] text-muted">×{me.holdings[s.id]}</span> : null}
                    </div>
                    <div className="text-xs text-muted truncate">{s.name}</div>
                  </div>
                  <Spark ticks={m.ticks[s.id]} color={c.color(ch)} w={70} h={26} />
                  <div className="text-right w-24">
                    <div className="num font-bold">{won(s.price)}</div>
                    <div className="num text-xs" style={{ color: c.color(ch) }}>{pct(ch)}</div>
                  </div>
                </button>
              </li>
            )
          })}
          {!sorted.length && <li className="p-8 text-center text-muted">Loading the market…</li>}
        </ul>
      )}

      {tab === 'portfolio' && (
        <Portfolio me={me} m={m} c={c} onOpen={setOpen} />
      )}

      {tab === 'list' && (
        <ListProject session={session} myStock={myStock} onListed={(t) => { notify(`$${t} is now trading! Tell the room 📣`); setTab('market') }} />
      )}

      {open && (
        <TradeSheet stock={m.byId[open.id] ?? open} session={session} owned={me.holdings[open.id] ?? 0} cash={me.cash}
          c={c} ticks={m.ticks[open.id]} change={m.change(m.byId[open.id] ?? open)}
          onClose={() => setOpen(null)}
          onDone={(text, ok) => { notify(text, ok); if (ok) { loadMe(); m.refresh() } }} />
      )}

      {toast && (
        <div className={`fixed bottom-20 left-1/2 -translate-x-1/2 z-50 slide-in w-[90%] max-w-sm text-center rounded-xl px-4 py-3 text-sm font-semibold shadow-xl ${toast.ok ? 'bg-supa text-black' : 'bg-red-500 text-white'}`}>
          {toast.text}
        </div>
      )}

      <nav className="fixed bottom-0 inset-x-0 bg-bg/95 backdrop-blur border-t border-line">
        <div className="max-w-md mx-auto grid grid-cols-3 text-sm">
          {([['market', '📈 Market'], ['portfolio', '💼 Portfolio'], ['list', myStock ? `🚀 $${myStock.ticker}` : '🚀 List project']] as const).map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)} className={`py-4 font-semibold ${tab === k ? 'text-supa' : 'text-muted'}`}>{label}</button>
          ))}
        </div>
      </nav>
    </main>
  )
}

function Portfolio({ me, m, c, onOpen }: { me: Me; m: ReturnType<typeof useMarket>; c: ReturnType<typeof useColorMode>; onOpen: (s: Stock) => void }) {
  const rows = Object.entries(me.holdings).filter(([id]) => m.byId[id])
  return (
    <section className="p-4 space-y-4">
      {rows.length === 0 && <p className="text-muted text-center py-10">No shares yet. Pick a project you believe in on the Market tab.</p>}
      {rows.map(([id, q]) => {
        const s = m.byId[id]
        const ch = m.change(s)
        return (
          <button key={id} onClick={() => onOpen(s)} className="w-full flex items-center justify-between rounded-xl bg-panel border border-line p-4 text-left">
            <div>
              <div className="num font-bold">${s.ticker} <span className="text-muted font-normal">×{q}</span></div>
              <div className="text-xs text-muted">{s.name}</div>
            </div>
            <div className="text-right">
              <div className="num font-bold">{won(q * s.price)}</div>
              <div className="num text-xs" style={{ color: c.color(ch) }}>{pct(ch)}</div>
            </div>
          </button>
        )
      })}
      <h3 className="pt-4 text-xs uppercase tracking-widest text-muted">Top traders</h3>
      <ol className="rounded-xl bg-panel border border-line divide-y divide-line">
        {m.leaders.map((l, i) => (
          <li key={l.id} className="flex justify-between px-4 py-2 text-sm">
            <span>{['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`} {l.nickname}</span>
            <span className="num">{won(l.net_worth)}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

function ListProject({ session, myStock, onListed }: { session: Session; myStock?: Stock; onListed: (t: string) => void }) {
  const [name, setName] = useState('')
  const [ticker, setTicker] = useState('')
  const [pitch, setPitch] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  if (myStock) {
    return (
      <section className="p-6 text-center space-y-3">
        <div className="text-5xl">🚀</div>
        <h2 className="text-2xl font-extrabold num">${myStock.ticker}</h2>
        <p className="text-muted">{myStock.name} is trading at <span className="num text-white">{won(myStock.price)}</span> with {myStock.supply} shares held by the room.</p>
        <p className="text-sm text-muted">You can't buy your own stock (no insider trading 😉). Go pitch it to the people around you.</p>
      </section>
    )
  }
  const submit = async () => {
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('list_stock', { p_secret: session.secret, p_ticker: ticker, p_name: name, p_pitch: pitch })
    setBusy(false)
    if (error) return setErr(errMsg(error).includes('ticker_check') ? 'Ticker must be 2–5 letters.' : errMsg(error))
    onListed(ticker.toUpperCase())
  }
  return (
    <section className="p-6 space-y-4">
      <div>
        <h2 className="text-2xl font-extrabold">IPO your project</h2>
        <p className="text-sm text-muted mt-1">List what you're building tonight. Everyone starts at ₩1,000/share. Each buy pushes the price up.</p>
      </div>
      <Field label="Project name" value={name} max={40} onChange={setName} placeholder="e.g. Who's the Bot?" />
      <Field label="Ticker (2–5 letters)" value={ticker} max={5} onChange={(v) => setTicker(v.toUpperCase().replace(/[^A-Z]/g, ''))} placeholder="BOT" mono />
      <Field label="One-line pitch" value={pitch} max={120} onChange={setPitch} placeholder="Why should the room buy?" />
      {err && <p className="text-sm text-red-400">{err}</p>}
      <button disabled={busy || name.trim().length < 2 || ticker.length < 2} onClick={submit}
        className="w-full rounded-xl bg-supa text-black font-bold py-4 disabled:opacity-50">
        {busy ? 'Ringing the bell…' : `🔔 List ${ticker ? '$' + ticker : 'my project'}`}
      </button>
    </section>
  )
}

function Field({ label, value, onChange, max, placeholder, mono }: { label: string; value: string; onChange: (v: string) => void; max: number; placeholder: string; mono?: boolean }) {
  return (
    <label className="block">
      <span className="text-xs uppercase tracking-widest text-muted">{label}</span>
      <input value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)}
        className={`mt-1 w-full rounded-xl bg-panel border border-line px-4 py-3 outline-none focus:border-supa ${mono ? 'num uppercase' : ''}`} />
    </label>
  )
}

function TradeSheet({ stock, session, owned, cash, c, ticks, change, onClose, onDone }: {
  stock: Stock; session: Session; owned: number; cash: number; c: ReturnType<typeof useColorMode>
  ticks: Parameters<typeof Spark>[0]['ticks']; change: number; onClose: () => void; onDone: (t: string, ok: boolean) => void
}) {
  const [qty, setQty] = useState(1)
  const [busy, setBusy] = useState(false)
  const [holders, setHolders] = useState<{ nickname: string; qty: number }[]>([])
  const mine = stock.owner_id === session.player_id

  useEffect(() => {
    let alive = true
    supabase.from('holdings').select('qty, players(nickname)').eq('stock_id', stock.id).gt('qty', 0)
      .order('qty', { ascending: false }).limit(5)
      .then(({ data }) => {
        if (!alive || !data) return
        setHolders(data.map((h) => {
          const p = h.players as unknown as { nickname: string } | { nickname: string }[] | null
          return { qty: h.qty, nickname: (Array.isArray(p) ? p[0]?.nickname : p?.nickname) ?? 'trader' }
        }))
      })
    return () => { alive = false }
  }, [stock.id, stock.supply])
  const buyCost = curveCost(stock.supply, qty)
  const sellQty = Math.min(qty, owned)
  const sellGet = sellQty > 0 ? curveCost(stock.supply - sellQty, sellQty) : 0

  const trade = async (side: 'buy' | 'sell') => {
    setBusy(true)
    const n = side === 'buy' ? qty : sellQty
    const { error } = await supabase.rpc(side, { p_secret: session.secret, p_stock: stock.id, p_qty: n })
    setBusy(false)
    if (error) return onDone(errMsg(error), false)
    navigator.vibrate?.(30)
    onDone(side === 'buy' ? `Bought ${n} $${stock.ticker} for ${won(buyCost)} 📈` : `Sold ${n} $${stock.ticker} for ${won(sellGet)} 💰`, true)
    onClose()
  }

  return (
    <div className="fixed inset-0 z-40 bg-black/60" onClick={onClose}>
      <div className="sheet-up absolute bottom-0 inset-x-0 max-w-md mx-auto rounded-t-3xl bg-panel border-t border-line p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-start">
          <div>
            <div className="num text-2xl font-extrabold">${stock.ticker}</div>
            <div className="text-sm text-muted">{stock.name}</div>
          </div>
          <div className="text-right">
            <div className="num text-2xl font-bold">{won(stock.price)}</div>
            <div className="num text-sm" style={{ color: c.color(change) }}>{pct(change)} · 10m</div>
          </div>
        </div>
        {stock.pitch && <p className="text-sm italic text-muted">“{stock.pitch}”</p>}
        <Spark ticks={ticks} color={c.color(change)} w={320} h={70} />
        <div className="grid grid-cols-3 text-center text-xs text-muted">
          <div><div className="num text-white text-sm">{stock.supply}</div>shares out</div>
          <div><div className="num text-white text-sm">{owned}</div>you own</div>
          <div><div className="num text-white text-sm">{won(stock.volume)}</div>volume</div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-widest text-muted mb-1">{mine ? '💚 Who believes in you' : '🙌 Top believers'}</div>
          {holders.length ? (
            <div className="flex flex-wrap gap-1.5">
              {holders.map((h, i) => (
                <span key={i} className="text-xs rounded-full border border-line px-2 py-1">{['🥇', '🥈', '🥉'][i] ?? '•'} {h.nickname} <span className="num text-muted">×{h.qty}</span></span>
              ))}
            </div>
          ) : <div className="text-xs text-muted">No holders yet. {mine ? 'Go pitch it!' : 'Be the first believer.'}</div>}
        </div>
        <div className="flex gap-2">
          {[1, 5, 10, 25].map((n) => (
            <button key={n} onClick={() => setQty(n)} className={`flex-1 rounded-lg py-2 num font-bold border ${qty === n ? 'border-supa text-supa' : 'border-line text-muted'}`}>{n}</button>
          ))}
        </div>
        {mine ? (
          <p className="text-center text-sm text-muted py-3">This is your project. No insider trading 😉 Go convince the room to buy.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <button disabled={busy || owned === 0} onClick={() => trade('sell')}
              className="rounded-xl py-4 font-bold text-white disabled:opacity-30" style={{ background: c.down }}>
              Sell {sellQty || ''}<div className="num text-xs font-normal opacity-90">{sellQty ? '+' + won(sellGet) : 'none owned'}</div>
            </button>
            <button disabled={busy || buyCost > cash} onClick={() => trade('buy')}
              className="rounded-xl py-4 font-bold text-white disabled:opacity-30" style={{ background: c.up }}>
              Buy {qty}<div className="num text-xs font-normal opacity-90">{buyCost > cash ? 'not enough cash' : '−' + won(buyCost)}</div>
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
