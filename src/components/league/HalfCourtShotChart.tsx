'use client'
import { useEffect, useRef, useState } from 'react'

// 하프코트 슛 차트 — FIBA 실측 비례 기반
//
// 관측 기준: 베이스라인(림 위치)이 하단, 하프코트 라인이 상단
// (NBA.com/StatMuse/basketball-reference 표준 방향)
//
// viewBox 500 × 470 (FIBA 15m × 14m 반코트, 33.33 px/m)
//
// 좌표 (실측 FIBA):
//   림 중심: (250, 417.5)          — 베이스라인에서 1.575m
//   백보드:  y=430, x=220~280      — 폭 1.8m
//   페인트: x=168.5~331.5, y=277~470 — 4.9m × 5.8m
//   자유투 라인: y=277
//   자유투 원 반지름: 60 (1.8m)
//   노차지 반원 반지름: 41.67 (1.25m)
//   3점 라인 반지름: 225 (6.75m)
//   3점 코너 직선: x=30 / x=470, y=470→370.33
//
// 4 존 (효율 컬러):
//   DS (골밑/덩크스팟) — 노차지 제한구역
//   LU (레이업)         — 페인트 안 (DS 제외)
//   MD (미들레인지)     — 페인트 밖 · 3점 라인 안
//   3P (3점슛)          — 3점 라인 바깥 (상단으로 페이드)
//
// 색상 (신호등 방식) — **절대값이 아니라 그 존의 평균 대비**로 잰다. (2026-08-15 수정)
//   예전에는 네 존 전부 45/30 한 선으로 쟀는데, 존마다 난이도가 달라서 정확히 반대로 표시됐다.
//   미들 30% 는 평균(29%) 이상인데 '중간'으로, 3점 25% 는 평균(22%) 이상인데 '콜드'로,
//   골밑 46% 는 평균(55%) 미만인데 '핫'으로 나오던 상태다.
//   기준선은 `@/lib/stats/shootingBaseline` 에서만 온다 — 리그/팀 모집단이 다르므로 prop 으로 받는다.
//   평균 +15% 이상: 초록(핫) / ±15% 안: 노랑(중간) / -15% 미만: 빨강(콜드) / 시도 <3: 회색

import { LEAGUE_BASELINE, zoneTier, type ShootingBaseline } from '@/lib/stats/shootingBaseline'

interface Zone {
  m: number
  a: number
  fg_pct: number
}

interface Props {
  zones: {
    post: Zone
    layup: Zone
    mid: Zone
    three: Zone
  }
  size?: number
  /** 어느 모집단의 평균과 비교할지. 팀 대시보드에서 쓸 때는 CLUB_BASELINE 을 넘긴다. */
  baseline?: ShootingBaseline
}

// ── 좌표 상수 ─────────────────────────────────────
const VBW = 500
const VBH = 470
const RIM_X = 250
const RIM_Y = 417.5
const RIM_R = 7.5
const BACKBOARD_Y = 430
const BACKBOARD_HALF_W = 30
const DS_R = 41.67
const PAINT_LEFT = 168.5
const PAINT_RIGHT = 331.5
const PAINT_TOP = 277           // 자유투 라인 (= 페인트 상단 = FT line)
const FT_CIRCLE_R = 60
const THREE_R = 225
const CORNER_X_L = 30
const CORNER_X_R = 470
const CORNER_Y = 370.33         // 3점 코너 직선-아크 교점

// ── 효율 → 컬러 ─────────────────────────────────
// fill = 코트 위 존 채움(SVG) · fg = 패널 위 호버 상세의 % 글자. 둘 다 --mm-* 의미색이라 라이트/다크가 따라 바뀐다.
// (종전 text-emerald-100 류는 SVG 라벨 박스용 밝은 색이었는데 호버 상세 = 밝은 패널에도 그대로 써서
//  라이트 모드에서 글자가 거의 안 보였다 — 리뉴얼 1단계에서 둘을 분리했다.)
// SVG 라벨 박스 안의 글자는 늘 어두운 스크림 위라 테마와 무관하게 흰색이다(LABEL_* 참조).
const TIER_COLORS: Record<'high' | 'mid' | 'low' | 'none', { fill: string; fg: string; label: string }> = {
  high: { fill: 'var(--mm-positive)',        fg: 'text-[color:var(--mm-positive-fg)]',  label: '핫'    },
  mid:  { fill: 'var(--mm-yellow)',          fg: 'text-[color:var(--mm-yellow-strong)]', label: '중간'  },
  low:  { fill: 'var(--mm-negative)',        fg: 'text-[color:var(--mm-negative-fg)]',  label: '콜드'  },
  none: { fill: 'var(--mm-neutral-strong)',  fg: 'text-[color:var(--mm-ink)]',          label: '표본 부족' },
}

// 존 라벨 박스 — 코트 그림(하드우드) 위에 얹는 어두운 스크림. 코트 그림 자체가 테마와 무관한
// 일러스트라 영상 위 스크림과 같은 취급으로 검정/흰색 리터럴을 쓴다.
const LABEL_SCRIM = '#000'
const LABEL_TEXT = '#fff'

export default function HalfCourtShotChart({ zones, size = 400, baseline = LEAGUE_BASELINE }: Props) {
  const [hover, setHover] = useState<'post' | 'layup' | 'mid' | 'three' | null>(null)
  // 실제로 그려진 폭이 좁으면(폰) 라벨의 「비중」 줄을 숨긴다 — 글자가 8px 아래로 줄어 읽히지 않는다.
  const boxRef = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const el = boxRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(entries => {
      const w = entries[0]?.contentRect.width ?? 0
      setNarrow(w > 0 && w < 380)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const totalAttempts = zones.post.a + zones.layup.a + zones.mid.a + zones.three.a
  const volumePct = (z: Zone) => totalAttempts === 0 ? 0 : Math.round(z.a / totalAttempts * 100)

  const dsT = zoneTier(zones.post.fg_pct, zones.post.a, 'post', baseline)
  const luT = zoneTier(zones.layup.fg_pct, zones.layup.a, 'layup', baseline)
  const mdT = zoneTier(zones.mid.fg_pct, zones.mid.a, 'mid', baseline)
  const thT = zoneTier(zones.three.fg_pct, zones.three.a, 'three', baseline)

  const dsC = TIER_COLORS[dsT]
  const luC = TIER_COLORS[luT]
  const mdC = TIER_COLORS[mdT]
  const thC = TIER_COLORS[thT]

  return (
    <div className="relative w-full" style={{ maxWidth: size }}>
      <div ref={boxRef} style={{ width: '100%', aspectRatio: `${VBW} / ${VBH}` }}>
      <svg
        viewBox={`0 0 ${VBW} ${VBH}`}
        width="100%"
        height="100%"
        preserveAspectRatio="xMidYMid meet"
        className="block rounded-lg overflow-hidden"
        role="img"
        aria-label="하프코트 슛 차트"
      >
        <defs>
          {/* 하드우드 바닥 (밝은 원목톤) — 코트 일러스트(원목·나뭇결·흰 라인·주황 림)는 실물 코트를 그린 그림이라
              테마와 무관하게 고정색을 쓴다(리뉴얼 1단계에서 의도적으로 토큰화하지 않음). */}
          <linearGradient id="hardwood" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#c4a173" />
            <stop offset="60%" stopColor="#a68352" />
            <stop offset="100%" stopColor="#8a6a3d" />
          </linearGradient>
          {/* 3P 존 페이드 — 상단(y=0)은 흐리게, 아크 근처(y≈192)는 진하게 */}
          <linearGradient id="threePFade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={thC.fill} stopOpacity="0.15" />
            <stop offset="35%" stopColor={thC.fill} stopOpacity="0.60" />
            <stop offset="100%" stopColor={thC.fill} stopOpacity="0.70" />
          </linearGradient>
          {/* 라벨용 그림자 */}
          <filter id="labelShadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="1" stdDeviation="1.5" floodOpacity="0.5" />
          </filter>
        </defs>

        {/* ─── 하드우드 바닥 ─── */}
        <rect x="0" y="0" width={VBW} height={VBH} fill="url(#hardwood)" />
        {/* 나뭇결 세로 라인 (실제 코트 마루 방향) */}
        {[50, 110, 175, 240, 305, 370, 430].map(x => (
          <line key={x} x1={x} y1="0" x2={x} y2={VBH} stroke="#5a3f22" strokeWidth="1" opacity="0.32" />
        ))}
        {[80, 150, 210, 280, 340, 400].map(x => (
          <line key={`hl-${x}`} x1={x} y1="0" x2={x} y2={VBH} stroke="#e8c896" strokeWidth="0.5" opacity="0.18" />
        ))}

        {/* ═══════════════════════════════════════════ */}
        {/* 존 채우기 (드로우 순서: 3P → MD → LU → DS)   */}
        {/* ═══════════════════════════════════════════ */}

        {/* 3P — 전체 차트 마이너스 인아크 영역 (radial gradient 로 상단 페이드) */}
        <path
          d={`
            M 0 0 H ${VBW} V ${VBH} H 0 Z
            M ${CORNER_X_L} ${VBH} V ${CORNER_Y}
            A ${THREE_R} ${THREE_R} 0 0 1 ${CORNER_X_R} ${CORNER_Y}
            V ${VBH} Z
          `}
          fill="url(#threePFade)"
          fillRule="evenodd"
          onMouseEnter={() => setHover('three')}
          onMouseLeave={() => setHover(null)}
          className="cursor-pointer transition-opacity"
          style={{ opacity: hover && hover !== 'three' ? 0.35 : 1 }}
        />

        {/* MD — 인아크 영역 마이너스 페인트 */}
        <path
          d={`
            M ${CORNER_X_L} ${VBH} V ${CORNER_Y}
            A ${THREE_R} ${THREE_R} 0 0 1 ${CORNER_X_R} ${CORNER_Y}
            V ${VBH} Z
            M ${PAINT_LEFT} ${VBH} V ${PAINT_TOP} H ${PAINT_RIGHT} V ${VBH} Z
          `}
          fill={mdC.fill}
          fillOpacity="0.65"
          fillRule="evenodd"
          onMouseEnter={() => setHover('mid')}
          onMouseLeave={() => setHover(null)}
          className="cursor-pointer transition-opacity"
          style={{ opacity: hover && hover !== 'mid' ? 0.35 : 1 }}
        />

        {/* LU — 페인트 마이너스 노차지 반원 */}
        <path
          d={`
            M ${PAINT_LEFT} ${VBH} V ${PAINT_TOP} H ${PAINT_RIGHT} V ${VBH} Z
            M ${RIM_X - DS_R} ${VBH} V ${RIM_Y}
            A ${DS_R} ${DS_R} 0 0 1 ${RIM_X + DS_R} ${RIM_Y}
            V ${VBH} Z
          `}
          fill={luC.fill}
          fillOpacity="0.70"
          fillRule="evenodd"
          onMouseEnter={() => setHover('layup')}
          onMouseLeave={() => setHover(null)}
          className="cursor-pointer transition-opacity"
          style={{ opacity: hover && hover !== 'layup' ? 0.35 : 1 }}
        />

        {/* DS — 노차지 제한구역 ("D" 모양) */}
        <path
          d={`
            M ${RIM_X - DS_R} ${VBH} V ${RIM_Y}
            A ${DS_R} ${DS_R} 0 0 1 ${RIM_X + DS_R} ${RIM_Y}
            V ${VBH} Z
          `}
          fill={dsC.fill}
          fillOpacity="0.80"
          onMouseEnter={() => setHover('post')}
          onMouseLeave={() => setHover(null)}
          className="cursor-pointer transition-opacity"
          style={{ opacity: hover && hover !== 'post' ? 0.35 : 1 }}
        />

        {/* ═══════════════════════════════════════════ */}
        {/* 코트 라인 (흰색)                             */}
        {/* ═══════════════════════════════════════════ */}
        <g strokeLinecap="round" strokeLinejoin="round">
          {/* 외곽 프레임 */}
          <rect x="0" y="0" width={VBW} height={VBH} fill="none" stroke="#fff" strokeWidth="3" opacity="0.95" />
          {/* 하프코트 라인 (상단) */}
          <line x1="0" y1="0" x2={VBW} y2="0" stroke="#fff" strokeWidth="3" opacity="0.95" />
          {/* 센터 서클 (하단만 보임 — 반원) */}
          <path d={`M ${RIM_X - FT_CIRCLE_R} 0 A ${FT_CIRCLE_R} ${FT_CIRCLE_R} 0 0 1 ${RIM_X + FT_CIRCLE_R} 0`}
                fill="none" stroke="#fff" strokeWidth="2.5" opacity="0.9" />
          {/* 페인트 사각형 */}
          <rect x={PAINT_LEFT} y={PAINT_TOP} width={PAINT_RIGHT - PAINT_LEFT} height={VBH - PAINT_TOP}
                fill="none" stroke="#fff" strokeWidth="2.5" opacity="0.95" />
          {/* 자유투 라인 (강조) */}
          <line x1={PAINT_LEFT} y1={PAINT_TOP} x2={PAINT_RIGHT} y2={PAINT_TOP} stroke="#fff" strokeWidth="2.5" opacity="0.95" />
          {/* 자유투 원 — 상단 반원 (실선, MD 존 안에 있음) */}
          <path d={`M ${RIM_X - FT_CIRCLE_R} ${PAINT_TOP} A ${FT_CIRCLE_R} ${FT_CIRCLE_R} 0 0 0 ${RIM_X + FT_CIRCLE_R} ${PAINT_TOP}`}
                fill="none" stroke="#fff" strokeWidth="2.5" opacity="0.95" />
          {/* 자유투 원 — 하단 반원 (점선, 페인트 안) */}
          <path d={`M ${RIM_X - FT_CIRCLE_R} ${PAINT_TOP} A ${FT_CIRCLE_R} ${FT_CIRCLE_R} 0 0 1 ${RIM_X + FT_CIRCLE_R} ${PAINT_TOP}`}
                fill="none" stroke="#fff" strokeWidth="1.5" opacity="0.65" strokeDasharray="5 4" />
          {/* 3점 코너 직선 (하단 → 아크 만남점) */}
          <line x1={CORNER_X_L} y1={VBH} x2={CORNER_X_L} y2={CORNER_Y} stroke="#fff" strokeWidth="2.5" opacity="0.95" />
          <line x1={CORNER_X_R} y1={VBH} x2={CORNER_X_R} y2={CORNER_Y} stroke="#fff" strokeWidth="2.5" opacity="0.95" />
          {/* 3점 아크 (가장 강조 — MD/3P 구분의 핵심) */}
          <path d={`M ${CORNER_X_L} ${CORNER_Y} A ${THREE_R} ${THREE_R} 0 0 1 ${CORNER_X_R} ${CORNER_Y}`}
                fill="none" stroke="#fff" strokeWidth="3.5" opacity="1" />
          {/* 노차지 반원 */}
          <path d={`M ${RIM_X - DS_R} ${RIM_Y} A ${DS_R} ${DS_R} 0 0 1 ${RIM_X + DS_R} ${RIM_Y}`}
                fill="none" stroke="#fff" strokeWidth="2" opacity="0.9" />
          {/* 백보드 */}
          <line x1={RIM_X - BACKBOARD_HALF_W} y1={BACKBOARD_Y}
                x2={RIM_X + BACKBOARD_HALF_W} y2={BACKBOARD_Y}
                stroke="#fff" strokeWidth="4" opacity="1" />
          {/* 백보드 → 림 연결 */}
          <line x1={RIM_X} y1={BACKBOARD_Y} x2={RIM_X} y2={RIM_Y + RIM_R}
                stroke="#fff" strokeWidth="1.5" opacity="0.7" />
          {/* 림 (오렌지 원) */}
          <circle cx={RIM_X} cy={RIM_Y} r={RIM_R} fill="#f97316" stroke="#fff" strokeWidth="1" opacity="1" />
        </g>

        {/* ═══════════════════════════════════════════ */}
        {/* 라벨 (효율 % + M/A + 비중)                    */}
        {/* ═══════════════════════════════════════════ */}
        {(() => {
          const labels: { x: number; y: number; w: number; h: number; zone: 'post' | 'layup' | 'mid' | 'three'; small?: boolean }[] = [
            { x: RIM_X - 26, y: 438,   w: 52, h: 28, zone: 'post', small: true },
            { x: RIM_X - 38, y: 336,   w: 76, h: narrow ? 54 : 66, zone: 'layup' },
            { x: RIM_X - 40, y: 210,   w: 80, h: narrow ? 54 : 66, zone: 'mid'   },
            { x: RIM_X - 40, y: 110,   w: 80, h: narrow ? 54 : 66, zone: 'three' },
          ]
          const values = { post: zones.post, layup: zones.layup, mid: zones.mid, three: zones.three }
          const colors = { post: dsC, layup: luC, mid: mdC, three: thC }
          const codes  = { post: 'DS', layup: 'LU', mid: 'MD', three: '3P' }
          return labels.map(({ x, y, w, h, zone, small }) => {
            const z = values[zone]
            const c = colors[zone]
            const active = hover === zone
            return (
              <g key={zone} pointerEvents="none" filter="url(#labelShadow)">
                <rect x={x} y={y} width={w} height={h} rx={6}
                      fill={LABEL_SCRIM} fillOpacity={active ? 0.9 : 0.78}
                      stroke={c.fill} strokeWidth={active ? 2 : 1.4} strokeOpacity="0.95" />
                {/* 존 코드 */}
                <text x={x + w / 2} y={y + (small ? 11 : 15)} textAnchor="middle"
                      style={{ fontSize: 11, fontWeight: 800, letterSpacing: 0.7 }}
                      fill={LABEL_TEXT} fillOpacity={0.88}>
                  {codes[zone]}
                </text>
                {/* FG% */}
                <text x={x + w / 2} y={y + (small ? 24 : 34)} textAnchor="middle"
                      style={{ fontSize: small ? 11 : 18, fontWeight: 700 }}
                      fill={LABEL_TEXT}>
                  {z.a > 0 ? `${z.fg_pct.toFixed(0)}%` : '—'}
                </text>
                {!small && (
                  <>
                    <text x={x + w / 2} y={y + 48} textAnchor="middle"
                          style={{ fontSize: 11, fontWeight: 700 }}
                          fill={LABEL_TEXT} fillOpacity={0.8}>
                      {z.m}/{z.a}
                    </text>
                    {totalAttempts > 0 && !narrow && (
                      <text x={x + w / 2} y={y + 61} textAnchor="middle"
                            style={{ fontSize: 11, fontWeight: 700 }}
                            fill={LABEL_TEXT} fillOpacity={0.62}>
                        비중 {volumePct(z)}%
                      </text>
                    )}
                  </>
                )}
              </g>
            )
          })
        })()}
      </svg>
      </div>

      {/* 범례 + 호버 상세 */}
      <div className="mt-2.5 space-y-1.5">
        <div className="flex items-center justify-center gap-3 text-xs flex-wrap">
          <div className="inline-flex items-center gap-1">
            <div className="w-3 h-3 rounded" style={{ background: TIER_COLORS.high.fill, opacity: 0.85 }} />
            <span className="font-semibold text-[color:var(--mm-ink-soft)]">핫 (평균 이상)</span>
          </div>
          <div className="inline-flex items-center gap-1">
            <div className="w-3 h-3 rounded" style={{ background: TIER_COLORS.mid.fill, opacity: 0.85 }} />
            <span className="font-semibold text-[color:var(--mm-ink-soft)]">중간 (평균권)</span>
          </div>
          <div className="inline-flex items-center gap-1">
            <div className="w-3 h-3 rounded" style={{ background: TIER_COLORS.low.fill, opacity: 0.85 }} />
            <span className="font-semibold text-[color:var(--mm-ink-soft)]">콜드 (평균 이하)</span>
          </div>
          <div className="inline-flex items-center gap-1">
            <div className="w-3 h-3 rounded" style={{ background: TIER_COLORS.none.fill, opacity: 0.65 }} />
            <span className="font-semibold text-[color:var(--mm-ink-soft)]">시도&lt;3</span>
          </div>
        </div>
        {/* '평균'이 몇 %인지 안 밝히면 존마다 기준이 다르다는 걸 알 방법이 없다 */}
        <p className="text-center text-xs text-[color:var(--mm-muted)] break-keep">
          <span className="whitespace-nowrap">존별 평균 기준</span> · <span className="whitespace-nowrap">골밑 {baseline.zone.post}%</span> · <span className="whitespace-nowrap">레이업 {baseline.zone.layup}%</span> · <span className="whitespace-nowrap">미들 {baseline.zone.mid}%</span> · <span className="whitespace-nowrap">3점 {baseline.zone.three}%</span>
        </p>
        <div className="min-h-[24px] text-center text-xs">
          {hover ? (() => {
            const z = zones[hover]
            const c = { post: dsC, layup: luC, mid: mdC, three: thC }[hover]
            const label = { post: '골밑 (DS · 노차지 제한구역)', layup: '레이업 (LU · 페인트 안)', mid: '미드레인지 (MD · 페인트 밖 · 3점 안)', three: '3점 (3P · 코너 + 아크)' }[hover]
            return (
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[color:var(--mm-panel)]/90 border border-[color:var(--mm-rule)]/60 flex-wrap">
                <span className="font-bold text-[color:var(--mm-ink)]">{label}</span>
                <span className="text-[color:var(--mm-ink-soft)]">{z.m}/{z.a}</span>
                <span className={`font-black ${c.fg}`}>{z.a > 0 ? `${z.fg_pct}%` : '—'}</span>
                <span className="text-[color:var(--mm-muted)]">· {c.label}</span>
                {totalAttempts > 0 && (
                  <span className="text-[color:var(--mm-muted)]">· 비중 <span className="font-bold text-[color:var(--mm-ink)]">{volumePct(z)}%</span></span>
                )}
              </div>
            )
          })() : (
            <span className="text-[color:var(--mm-muted)]">존 위에 마우스 올려 상세 보기</span>
          )}
        </div>
      </div>
    </div>
  )
}
