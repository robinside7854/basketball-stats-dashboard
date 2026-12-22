'use client'
// 리캡 슛 차트 (2026-12-21 운영진) — 실제 코트 비율 대신 네 구역 높이를 비슷하게 맞춘 그림.
//   실측 비율(HalfCourtShotChart)은 3점 구역이 화면 절반을 먹고 골밑이 너무 작아 성공/시도·평균을 적을 자리가 없었다.
//   · 올해 던진 슛이 점 하나씩 떨어진 뒤 구역 색이 칠해진다(2026-12-22 운영진). 점 수 = 실제 시도 수,
//     점 자리는 구역 안 아무 데나다 — 슛 위치는 구역까지만 기록한다. 글자 자리는 비운다.
import { useEffect, useMemo, useRef } from 'react'
import { zoneTier, type ShootingBaseline } from '@/lib/stats/shootingBaseline'
import type { RecapData } from '@/lib/recap/types'

const W = 360, H = 300, CX = W / 2
const dome = (w: number, h: number, ry: number) => `M ${CX - w} ${H} V ${H - h + ry} A ${w} ${ry} 0 0 1 ${CX + w} ${H - h + ry} V ${H} Z`
const TIER = {
  high: { fill: 'var(--mm-positive)', fg: '#fff' },
  mid: { fill: 'var(--mm-yellow)', fg: 'var(--mm-ink)' },
  low: { fill: 'var(--mm-negative)', fg: '#fff' },
  none: { fill: 'var(--mm-panel-alt)', fg: 'var(--mm-ink)' },
} as const
type Dome = readonly [number, number, number]
// 바깥부터 그린다 — y = 글자 두 줄 가운데
const ZONES = [
  { key: 'three', label: '3점슛', dome: null, y: 44 },
  { key: 'mid', label: '미드레인지', dome: [156, 218, 84], y: 120 },
  { key: 'layup', label: '레이업', dome: [118, 146, 40], y: 190 },
  { key: 'post', label: '골밑슛', dome: [82, 76, 22], y: 254 },
] as const satisfies readonly { key: string; label: string; dome: Dome | null; y: number }[]
const pathOf = (d: Dome | null) => (d ? dome(...d) : `M 0 0 H ${W} V ${H} H 0 Z`)

/** 점이 그 칸 안인가 — pad 만큼 안쪽(음수면 바깥쪽) */
function inside(d: Dome | null, x: number, y: number, pad: number) {
  if (!d) return x > pad && x < W - pad && y > pad && y < H - pad
  const w = d[0] - pad, top = H - d[1], ry = d[2], cy = top + ry, dx = Math.abs(x - CX)
  if (dx > w || y > H - Math.max(0, pad)) return false
  return y >= cy || ((x - CX) / w) ** 2 + ((y - cy) / (ry - pad)) ** 2 <= 1
}
type Dot = { x: number; y: number; at: number }
function dotsOf(zones: RecapData['zones']): Dot[] {
  let s = 7
  const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648 }
  const out: Dot[] = []
  ZONES.forEach((z, i) => {
    const inner = ZONES[i + 1]?.dome ?? null, half = z.key === 'post' ? 64 : 74
    for (let n = 0, tries = 0; n < zones[z.key].a && tries < 60000; tries++) {
      const x = rnd() * W, y = rnd() * H
      if (!inside(z.dome, x, y, 5) || (inner && inside(inner, x, y, -5))) continue
      if (Math.abs(x - CX) < half && y > z.y - 18 && y < z.y + 25) continue
      out.push({ x, y, at: rnd() * 1000 }); n++
    }
  })
  return out
}

const FALL = 380, PAINT_AT = 1500, PAINT = 500
function draw(ctx: CanvasRenderingContext2D, k: number, dots: Dot[], t: number, ink: string) {
  ctx.setTransform(k, 0, 0, k, 0, 0); ctx.clearRect(0, 0, W, H)
  const p = Math.min(1, Math.max(0, (t - PAINT_AT) / PAINT))
  const pass = (color: string, alpha: number) => {
    if (alpha <= 0) return
    ctx.fillStyle = color; ctx.globalAlpha = alpha; ctx.beginPath()
    for (const d of dots) {
      const f = Math.min(1, (t - d.at) / FALL); if (f <= 0) continue
      const y = d.y - (1 - f * f) * 150
      ctx.moveTo(d.x + 2.3, y); ctx.arc(d.x, y, 2.3, 0, Math.PI * 2)
    }
    ctx.fill()
  }
  pass(ink, 0.85 * (1 - p)); pass('#fff', 0.42 * p)
}

export default function RecapCourt({ zones, avg, baseline, still = false }: { zones: RecapData['zones']; avg: RecapData['zoneAvg']; baseline: ShootingBaseline; still?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const dots = useMemo(() => dotsOf(zones), [zones])
  useEffect(() => {
    const el = ref.current, ctx = el?.getContext('2d'); if (!el || !ctx) return
    const ink = getComputedStyle(el).getPropertyValue('--mm-ink').trim() || '#1B2A4A', k = el.width / W
    if (still || matchMedia('(prefers-reduced-motion: reduce)').matches) { draw(ctx, k, dots, Infinity, ink); return }
    let raf = 0, t0 = 0
    const tick = (now: number) => {
      t0 ||= now
      const t = now - t0
      draw(ctx, k, dots, t, ink)
      if (t < PAINT_AT + PAINT) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [dots, still])
  const paint = still ? '' : 'fx-paint'
  const list = ZONES.map(z => ({ ...z, v: zones[z.key], t: TIER[zoneTier(zones[z.key].fg_pct, zones[z.key].a, z.key, baseline)], path: pathOf(z.dome), sw: z.key === 'three' ? 0 : 3 }))
  const box = 'absolute inset-0 block w-full h-full'
  return (
    <div className="relative w-full overflow-hidden" style={{ aspectRatio: `${W} / ${H}`, borderRadius: 12 }} role="img"
      aria-label={ZONES.map(z => `${z.label} ${zones[z.key].m}/${zones[z.key].a} ${zones[z.key].fg_pct}% 평균 ${avg[z.key]}%`).join(', ')}>
      <svg viewBox={`0 0 ${W} ${H}`} className={box} aria-hidden>
        {list.map(z => <path key={z.key} d={z.path} fill="var(--mm-panel-alt)" stroke="var(--mm-rule)" strokeWidth={z.sw} />)}
        <g className={paint}>{list.map(z => <path key={z.key} d={z.path} fill={z.t.fill} stroke="#fff" strokeWidth={z.sw} />)}</g>
      </svg>
      <canvas ref={ref} width={W * 3} height={H * 3} className={box} aria-hidden />
      <svg viewBox={`0 0 ${W} ${H}`} className={box} aria-hidden>
        <g className={paint}>
          {list.map(z => (
            <g key={z.key} textAnchor="middle" fill={z.t.fg}>
              <text x={CX} y={z.y} fontSize="19" fontWeight="900">{z.label} {z.v.a ? `${z.v.fg_pct}%` : '–'}</text>
              <text x={CX} y={z.y + 19} fontSize="14.5" fontWeight="700">{z.v.m}/{z.v.a} · 평균 {avg[z.key]}%</text>
            </g>
          ))}
          <line x1={CX - 24} y1={H - 7} x2={CX + 24} y2={H - 7} stroke="#fff" strokeWidth="4" strokeLinecap="round" />
        </g>
      </svg>
    </div>
  )
}
