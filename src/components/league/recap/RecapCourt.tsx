// 리캡 슛 차트 (2026-12-21 운영진) — 실제 코트 비율 대신 네 구역 높이를 비슷하게 맞춘 그림.
//   실측 비율(HalfCourtShotChart)은 3점 구역이 화면 절반을 먹고 골밑이 너무 작아 성공/시도·평균을 적을 자리가 없었다.
//   · 빈 코트에서 골대 가까운 구역부터 하나씩 색으로 바뀐다(2026-12-22 운영진 — 점이 떨어지는 그림은 같은 날 뺐다)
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
// 바깥부터 그린다 — y = 글자 두 줄 가운데
const ZONES = [
  { key: 'three', label: '3점슛', path: `M 0 0 H ${W} V ${H} H 0 Z`, y: 44 },
  { key: 'mid', label: '미드레인지', path: dome(156, 218, 84), y: 120 },
  { key: 'layup', label: '레이업', path: dome(118, 146, 40), y: 190 },
  { key: 'post', label: '골밑슛', path: dome(82, 76, 22), y: 254 },
] as const

export default function RecapCourt({ zones, avg, baseline, still = false }: { zones: RecapData['zones']; avg: RecapData['zoneAvg']; baseline: ShootingBaseline; still?: boolean }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block w-full h-auto" role="img" style={{ borderRadius: 12 }}
      aria-label={ZONES.map(z => `${z.label} 성공률 ${zones[z.key].m}/${zones[z.key].a} ${zones[z.key].fg_pct}% 평균 ${avg[z.key]}%`).join(', ')}>
      {ZONES.map((z, i) => {
        const v = zones[z.key], t = TIER[zoneTier(v.fg_pct, v.a, z.key, baseline)], sw = z.key === 'three' ? 0 : 3
        return (
          <g key={z.key}>
            <path d={z.path} fill="var(--mm-panel-alt)" stroke="#fff" strokeWidth={sw} />
            <g className={still ? '' : 'fx-paint'} style={{ animationDelay: `${0.55 + (ZONES.length - 1 - i) * 0.4}s` }}>
              <path d={z.path} fill={t.fill} stroke="#fff" strokeWidth={sw} />
              <text x={CX} y={z.y} textAnchor="middle" fontSize="19" fontWeight="900" fill={t.fg}>{z.label} <tspan fontSize="14">성공률</tspan> {v.a ? `${v.fg_pct}%` : '–'}</text>
              <text x={CX} y={z.y + 19} textAnchor="middle" fontSize="14.5" fontWeight="700" fill={t.fg}>{v.m}/{v.a} · 평균 {avg[z.key]}%</text>
            </g>
          </g>
        )
      })}
      <line x1={CX - 24} y1={H - 7} x2={CX + 24} y2={H - 7} stroke="#fff" strokeWidth="4" strokeLinecap="round" />
    </svg>
  )
}
