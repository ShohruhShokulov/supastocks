import { createClient } from '@supabase/supabase-js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
)

export type Stock = {
  id: string; ticker: string; name: string; pitch: string; owner_id: string | null
  supply: number; price: number; volume: number; created_at: string
}
export type Trade = {
  id: number; player_id: string; stock_id: string; side: 'buy' | 'sell'
  qty: number; total: number; price_after: number; created_at: string
}
export type Tick = { stock_id: string; price: number; at: string }
export type EventState = { phase: 'open' | 'closed'; real_top: string[] }
export type Leader = { id: string; nickname: string; cash: number; net_worth: number }

// ---- Bonding curve (mirrors the Postgres functions) ----
export const START_CASH = 1_000_000
export const WHALE_QTY = 20
export const curvePrice = (supply: number) => 1000 + 50 * supply
export const curveCost = (supply: number, qty: number) =>
  qty * 1000 + 50 * (qty * supply + (qty * (qty - 1)) / 2)

// ---- Formatting ----
export const won = (n: number) => '₩' + Math.round(n).toLocaleString('en-US')
export const pct = (n: number) => (n > 0 ? '+' : '') + n.toFixed(1) + '%'

// ---- Colour convention: Korea = red up / blue down, US = green up / red down ----
export type ColorMode = 'kr' | 'us'
export function useColorMode() {
  const [mode, setMode] = useState<ColorMode>(() => {
    try { return (localStorage.getItem('ss-colors') as ColorMode) || 'kr' } catch { return 'kr' }
  })
  const toggle = () => {
    const next = mode === 'kr' ? 'us' : 'kr'
    setMode(next)
    try { localStorage.setItem('ss-colors', next) } catch { /* ignore */ }
  }
  const up = mode === 'kr' ? '#ff3b5c' : '#22c55e'
  const down = mode === 'kr' ? '#3b82f6' : '#ff3b5c'
  const color = (change: number) => (change > 0 ? up : change < 0 ? down : '#7d8899')
  return { mode, toggle, up, down, color }
}

// ---- Session (nickname + device secret; no sign-up needed) ----
export type Session = { player_id: string; secret: string; nickname: string }
export function loadSession(): Session | null {
  try { return JSON.parse(localStorage.getItem('ss-session') || 'null') } catch { return null }
}
export function saveSession(s: Session | null) {
  try { s ? localStorage.setItem('ss-session', JSON.stringify(s)) : localStorage.removeItem('ss-session') } catch { /* ignore */ }
}

export function errMsg(e: unknown): string {
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: string }).message)
  return 'Something went wrong'
}

// ---- Live market data ----
const WINDOW_MIN = 10

export function useMarket() {
  const [stocks, setStocks] = useState<Stock[]>([])
  const [trades, setTrades] = useState<Trade[]>([])
  const [ticks, setTicks] = useState<Record<string, Tick[]>>({})
  const [players, setPlayers] = useState<Record<string, string>>({})
  const [leaders, setLeaders] = useState<Leader[]>([])
  const [flash, setFlash] = useState<Record<string, 'up' | 'down'>>({})
  const [live, setLive] = useState(false)
  const [event, setEvent] = useState<EventState>({ phase: 'open', real_top: [] })
  const [whale, setWhale] = useState<Trade | null>(null)
  const whaleTimer = useRef<number | null>(null)
  const pending = useRef<number | null>(null)

  const loadTicks = useCallback(async () => {
    const since = new Date(Date.now() - WINDOW_MIN * 60_000).toISOString()
    const { data } = await supabase.from('price_ticks').select('stock_id,price,at')
      .gte('at', since).order('at', { ascending: true }).limit(5000)
    const by: Record<string, Tick[]> = {}
    for (const t of data ?? []) (by[t.stock_id] ??= []).push(t)
    setTicks(by)
  }, [])

  const loadSide = useCallback(async () => {
    const [t, p, l] = await Promise.all([
      supabase.from('trades').select('*').order('created_at', { ascending: false }).limit(40),
      supabase.from('players').select('id,nickname'),
      supabase.from('leaderboard').select('*').order('net_worth', { ascending: false }).limit(10),
    ])
    if (t.data) setTrades(t.data)
    if (p.data) setPlayers(Object.fromEntries(p.data.map((x) => [x.id, x.nickname])))
    if (l.data) setLeaders(l.data)
  }, [])

  // Batch bursts of trades into one refresh.
  const scheduleSide = useCallback(() => {
    if (pending.current) return
    pending.current = window.setTimeout(() => { pending.current = null; loadSide() }, 400)
  }, [loadSide])

  useEffect(() => {
    supabase.from('stocks').select('*').then(({ data }) => data && setStocks(data))
    supabase.from('event_state').select('phase,real_top').eq('id', 1).maybeSingle().then(({ data }) => data && setEvent(data))
    loadTicks(); loadSide()
    const tickTimer = window.setInterval(() => { loadTicks(); loadSide() }, 30_000)

    const channel = supabase.channel('market')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stocks' }, (payload) => {
        const row = payload.new as Stock
        if (!row?.id) return
        setStocks((prev) => {
          const old = prev.find((s) => s.id === row.id)
          if (old && old.price !== row.price) {
            setFlash((f) => ({ ...f, [row.id]: row.price > old.price ? 'up' : 'down' }))
            window.setTimeout(() => setFlash((f) => { const n = { ...f }; delete n[row.id]; return n }), 1200)
          }
          return old ? prev.map((s) => (s.id === row.id ? row : s)) : [...prev, row]
        })
        setTicks((prev) => ({
          ...prev,
          [row.id]: [...(prev[row.id] ?? []), { stock_id: row.id, price: row.price, at: new Date().toISOString() }],
        }))
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'trades' }, (payload) => {
        const t = payload.new as Trade
        setTrades((prev) => [t, ...prev].slice(0, 40))
        if (t.qty >= WHALE_QTY) {
          setWhale(t)
          if (whaleTimer.current) window.clearTimeout(whaleTimer.current)
          whaleTimer.current = window.setTimeout(() => setWhale(null), 5000)
        }
        scheduleSide()
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'event_state' }, (payload) => {
        const row = payload.new as EventState
        setEvent({ phase: row.phase, real_top: row.real_top ?? [] })
      })
      .subscribe((status) => setLive(status === 'SUBSCRIBED'))

    return () => { window.clearInterval(tickTimer); supabase.removeChannel(channel) }
  }, [loadTicks, loadSide, scheduleSide])

  // Change vs. the oldest price in the window.
  const change = useCallback((s: Stock) => {
    const first = ticks[s.id]?.[0]?.price ?? 1000
    return first ? ((s.price - first) / first) * 100 : 0
  }, [ticks])

  const byId = useMemo(() => Object.fromEntries(stocks.map((s) => [s.id, s])), [stocks])

  return { stocks, trades, ticks, players, leaders, flash, live, event, whale, change, byId, refresh: loadSide }
}
