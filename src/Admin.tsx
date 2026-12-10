import { useState } from 'react'
import { errMsg, supabase, useMarket } from './lib'

export default function Admin() {
  const m = useMarket()
  const [pin, setPin] = useState('')
  const [top, setTop] = useState(['', '', ''])
  const [msg, setMsg] = useState('')

  const send = async (phase: 'open' | 'closed' | null, realTop: string[] | null) => {
    setMsg('')
    const { error } = await supabase.rpc('admin_update', { p_pin: pin, p_phase: phase, p_real_top: realTop })
    setMsg(error ? '❌ ' + errMsg(error) : '✅ Saved')
  }

  return (
    <main className="min-h-dvh max-w-md mx-auto p-6 space-y-6">
      <h1 className="text-2xl font-extrabold">🔐 Exchange control</h1>
      <input type="password" inputMode="numeric" placeholder="Admin PIN" value={pin} onChange={(e) => setPin(e.target.value)}
        className="w-full rounded-xl bg-panel border border-line px-4 py-3 num" />

      <section className="rounded-2xl bg-panel border border-line p-4 space-y-3">
        <div className="text-sm text-muted">Market is <b className="text-white uppercase">{m.event.phase}</b></div>
        <div className="grid grid-cols-2 gap-3">
          <button onClick={() => send('open', null)} className="rounded-xl py-3 font-bold bg-supa text-black">🔔 Open market</button>
          <button onClick={() => send('closed', null)} className="rounded-xl py-3 font-bold bg-red-500">🔕 Close market</button>
        </div>
      </section>

      <section className="rounded-2xl bg-panel border border-line p-4 space-y-3">
        <div className="text-sm text-muted">Real Builder Day top 3 (tickers, in order)</div>
        {top.map((t, i) => (
          <input key={i} value={t} placeholder={`#${i + 1} ticker`} list="tickers"
            onChange={(e) => setTop(top.map((x, j) => (j === i ? e.target.value.toUpperCase().replace(/[^A-Z]/g, '') : x)))}
            className="w-full rounded-xl bg-bg border border-line px-4 py-3 num uppercase" />
        ))}
        <datalist id="tickers">{m.stocks.map((s) => <option key={s.id} value={s.ticker}>{s.name}</option>)}</datalist>
        <button onClick={() => send(null, top)} className="w-full rounded-xl py-3 font-bold bg-white text-black">📊 Reveal market vs real votes</button>
        <div className="text-xs text-muted">Currently revealed: {m.event.real_top.length ? m.event.real_top.map((t) => '$' + t).join(', ') : 'nothing yet'}</div>
      </section>
      {msg && <p className="text-center">{msg}</p>}
    </main>
  )
}
