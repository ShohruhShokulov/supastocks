import type { Tick } from './lib'

export default function Spark({ ticks, color, w = 90, h = 28 }: { ticks: Tick[] | undefined; color: string; w?: number; h?: number }) {
  const pts = (ticks ?? []).map((t) => t.price)
  while (pts.length < 2) pts.unshift(pts[0] ?? 1000)
  const min = Math.min(...pts), max = Math.max(...pts)
  const span = max - min || 1
  const d = pts.map((p, i) => `${(i / (pts.length - 1)) * w},${h - 2 - ((p - min) / span) * (h - 4)}`).join(' ')
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="overflow-visible">
      <polyline points={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}
