'use client'
// 선수 카드 「플레이스타일」 탭의 머리(한눈에 태그)와 수비·리바운드 영역 (2026-10-26).
//   계산은 전부 lib/stats/playStyle.ts — 여기서는 보여 주기만 한다. 막대는 쓰지 않는다(2026-10-25 운영진).
import { Crown, Medal } from 'lucide-react'
import InfoTip from '@/components/league/ui/InfoTip'
import type { PlayStyle, StyleTag } from '@/lib/stats/playStyle'

const SIDE_LABEL: Record<StyleTag['side'], string> = { offense: '주 공격', defense: '수비 강점', rebound: '리바운드' }

export function PlayStyleTags({ style }: { style: PlayStyle }) {
  const items = style.headline ?? []
  if (items.length === 0) return null
  return (
    <div>
      <p className="font-jersey text-xs font-bold mb-2" style={{ color: 'var(--mm-yellow-strong)' }}>한눈에 보는 플레이스타일</p>
      <ul className="flex flex-nowrap gap-1" aria-label="플레이스타일 요약">
        {items.map(t => (  // 세 칸 한 줄(2026-12-03 운영진) — 주 공격 · 리바운드 · 수비
          <li key={t.key} className="flex-1 min-w-0 inline-flex flex-col items-center justify-center text-center rounded-sm px-1 py-1.5 text-[12px] leading-tight font-black break-keep"
            style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)', color: 'var(--mm-ink)' }}>
            <span className="text-[12px] font-bold leading-none mb-0.5" style={{ color: 'var(--mm-muted)' }}>{SIDE_LABEL[t.side]}</span>
            {t.label}
          </li>
        ))}
      </ul>
    </div>
  )
}

// 2026-12-07 운영진 「디자인이 제각각 · 림 프로텍팅 촌스럽다」 — 두 상자를 같은 모양으로:
//   머리 한 줄 → 숫자 칸 둘(요약 탭 숫자 칸과 같은 모양: 이름 · 큰 숫자 · 순위, 1위 노란 칸+왕관 · 2~3위 메달) → 가로 막대 하나.
//   옛 동그라미 아이콘 · 리바운드 고리 · 반코트 그림(림 프로텍팅 상자)은 지웠다 — 막은 위치는 수비 상자의 막대로.
function Box({ title, headline, children }: { title: string; headline: string; children: React.ReactNode }) {
  return (
    <div className="rounded-sm px-3 py-2.5" style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)' }}>
      <p className="text-xs font-black" style={{ color: 'var(--mm-muted)' }}>{title}</p>
      <p className="font-bold mt-0.5 break-keep" style={{ color: 'var(--mm-ink)', fontSize: '17px', letterSpacing: '-0.005em' }}>{headline}</p>
      <div className="mt-2.5 space-y-2.5">{children}</div>
    </div>
  )
}

/** 숫자 칸 — 하루 평균 + 리그 순위(「17위 · 24명」 한 덩어리) */
function StatTile({ label, value, rank, style }: { label: string; value: number; rank: number; style: PlayStyle }) {
  const ranked = style.ranked && rank > 0
  const champ = ranked && rank === 1
  const sub = champ ? 'color-mix(in srgb, var(--mm-black) 72%, transparent)' : 'var(--mm-muted)'
  return (
    <div className="rounded-sm px-2 py-2 text-center min-w-0"
      style={champ
        ? { background: 'var(--mm-yellow)', border: '1px solid var(--mm-black)', color: 'var(--mm-black)' }
        : { background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)' }}>
      <p className="text-xs font-bold mb-1" style={{ color: sub }}>{label}</p>
      <p className="font-jersey text-xl font-black leading-none tabular-nums" style={{ color: champ ? 'var(--mm-black)' : 'var(--mm-ink)' }}>{value.toFixed(1)}</p>
      {ranked ? (
        <p className="text-xs font-black mt-1 flex items-center justify-center gap-1 tabular-nums" style={{ whiteSpace: 'nowrap', color: champ ? 'var(--mm-black)' : rank <= 3 ? 'var(--mm-yellow-strong)' : 'var(--mm-muted)' }}>
          {champ && <Crown size={14} aria-hidden strokeWidth={2.5} />}
          {(rank === 2 || rank === 3) && <Medal size={14} aria-hidden strokeWidth={2.5} />}
          {rank}위<span className="opacity-60">· {style.pool_size}명</span>
        </p>
      ) : (
        // 순위 자격(출전일)이 모자라면 이유를 그대로(2026-12-01 운영진)
        <p className="text-xs font-bold mt-1" style={{ color: 'var(--mm-muted)', whiteSpace: 'nowrap' }}>{style.ranked ? '순위 없음' : '출전 기준 미달'}</p>
      )}
    </div>
  )
}

// 막대 색 = 강조색 한 가지의 진하기로만(색이 셋으로 섞이면 제각각으로 보였다)
const TONE = { full: 'var(--mm-yellow-strong)', mid: 'color-mix(in srgb, var(--mm-yellow-strong) 55%, var(--mm-panel))', low: 'color-mix(in srgb, var(--mm-yellow-strong) 22%, var(--mm-panel))' }
type Seg = { label: string; n: number; color: string }
/** 가로 막대 한 줄 — 칸 비율 + 아래 범례(색 네모 · 이름 · 값). 리그 평균 눈금은 선택 */
function ShareBar({ caption, segs, unit, tick }: { caption: string; segs: Seg[]; unit: string; tick?: { pct: number; label: string } | null }) {
  const sum = segs.reduce((a, s) => a + s.n, 0) || 1
  return (
    <div>
      <p className="text-xs font-bold mb-1.5" style={{ color: 'var(--mm-muted)' }}>{caption}</p>
      <div className="relative">
        <div className="flex h-3 w-full overflow-hidden rounded-sm" style={{ background: TONE.low }} aria-hidden>
          {segs.map(s => s.n > 0 && <span key={s.label} style={{ width: `${(s.n / sum) * 100}%`, background: s.color }} />)}
        </div>
        {tick && <span aria-hidden className="absolute -top-1.5 -bottom-1.5 w-[3px] rounded-full" style={{ left: `calc(${tick.pct}% - 1.5px)`, background: 'var(--mm-ink)', boxShadow: '0 0 0 1.5px var(--mm-panel)' }} />}
      </div>
      <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs font-bold tabular-nums" style={{ color: 'var(--mm-ink)' }}>
        {segs.map(s => (
          <li key={s.label} className="inline-flex items-center gap-1" style={{ whiteSpace: 'nowrap' }}>
            <span aria-hidden className="w-2.5 h-2.5 rounded-[2px]" style={{ background: s.color, boxShadow: 'inset 0 0 0 1px var(--mm-rule)' }} />
            {s.label} {s.n}{unit}
          </li>
        ))}
        {tick && (
          <li className="inline-flex items-center gap-1" style={{ whiteSpace: 'nowrap', color: 'var(--mm-muted)' }}>
            <span aria-hidden className="w-0.5 h-3 rounded-full" style={{ background: 'var(--mm-ink)' }} />{tick.label}
          </li>
        )}
      </ul>
    </div>
  )
}

const DEF_HEAD: Record<PlayStyle['defense']['lean'], string> = {
  rim: '골밑을 지키는 수비', perimeter: '볼을 뺏는 외곽 수비', balanced: '골밑·외곽 고루', quiet: '수비 기록이 적은 편',
}
const REB_HEAD: Record<NonNullable<PlayStyle['rebound']['lean']>, string> = {
  offense: '공격 리바운드에 적극적', defense: '수비 리바운드 위주', balanced: '공격·수비 고루',
}

export function PlayStyleDefense({ style }: { style: PlayStyle }) {
  const d = style.defense, r = style.rebound
  const rimProtector = style.tags.some(t => t.key === 'rim-protector')
  const blockWhere = d.blocked.total === 0 ? null
    : d.rim_share == null ? null
    : rimProtector ? '막은 위치 · 림 프로텍터' : d.rim_share >= 60 ? '막은 위치 · 골밑에서 막는 편' : '막은 위치 · 골밑 밖에서도 막는 편'
  const z = d.blocked.zones
  return (
    <section aria-labelledby="ps-def-title">
      <div className="flex items-center gap-1 mb-2">
        <p id="ps-def-title" className="font-jersey text-xs font-bold" style={{ color: 'var(--mm-yellow-strong)' }}>수비 · 리바운드</p>
        <InfoTip label="수비·리바운드 보는 법" text="숫자 = 하루 평균, 순위 = 순위 자격 선수 중 하루 평균 순위. 막은 위치는 블록 직전 상대가 놓친 슛으로 판단해요(친선전 제외, 판단이 안 되는 블록은 뺐어요). 리바운드 막대의 검은 눈금은 리그 평균 공격 리바운드 비중이에요." />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Box title="수비" headline={DEF_HEAD[d.lean]}>
          <div className="grid grid-cols-2 gap-2">
            <StatTile label="블록" value={d.blk_per_day} rank={d.blk_rank} style={style} />
            <StatTile label="스틸" value={d.stl_per_day} rank={d.stl_rank} style={style} />
          </div>
          {blockWhere ? (
            <ShareBar caption={blockWhere} unit="개" segs={[
              { label: '골밑', n: z.rim, color: TONE.full },
              { label: '미드', n: z.mid, color: TONE.mid },
              { label: '3점', n: z.three, color: TONE.low },
            ]} />
          ) : (
            <p className="text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>{d.blocked.total === 0 ? '아직 블록이 없어요' : '막은 위치를 아직 몰라요'}</p>
          )}
        </Box>
        <Box title="리바운드" headline={r.lean ? REB_HEAD[r.lean] : '리바운드 표본이 적어요'}>
          <div className="grid grid-cols-2 gap-2">
            <StatTile label="공격 리바" value={r.oreb_per_day} rank={r.oreb_rank} style={style} />
            <StatTile label="수비 리바" value={r.dreb_per_day} rank={r.dreb_rank} style={style} />
          </div>
          {r.oreb_share != null && (
            <ShareBar caption="내 리바운드 중" unit="%" segs={[
              { label: '공격', n: r.oreb_share, color: TONE.full },
              { label: '수비', n: 100 - r.oreb_share, color: TONE.low },
            ]} tick={r.league_oreb_share != null ? { pct: r.league_oreb_share, label: `리그 평균 공격 ${r.league_oreb_share}%` } : null} />
          )}
        </Box>
      </div>
    </section>
  )
}

const SCORE_HEAD: Record<NonNullable<PlayStyle['scoring']['lean']>, string> = {
  self: '혼자 만드는 득점 위주', assisted: '패스 받아 마무리하는 편', balanced: '혼자·패스 고루',
}

/** 득점 방식(2026-12-09 운영진) — 세컨드 찬스 · 혼자 만든 득점 vs 패스 받은 득점. 수비·리바운드 상자와 같은 모양 */
export function PlayStyleScoring({ style }: { style: PlayStyle }) {
  const sc = style.scoring
  if (!sc) return null
  return (
    <section aria-labelledby="ps-score-title">
      <div className="flex items-center gap-1 mb-2">
        <p id="ps-score-title" className="font-jersey text-xs font-bold" style={{ color: 'var(--mm-yellow-strong)' }}>득점 방식</p>
        <InfoTip label="득점 방식 보는 법" text="세컨드 찬스 = 공격 리바운드 뒤 공격권이 넘어가기 전에 우리 팀이 넣은 점수 중 내 점수예요(자유투 포함, 24초 안). 혼자 만든 득점 = 어시스트 없이 넣은 야투 점수. 막대는 내 야투 점수 중 패스를 받아 넣은 비율이고, 검은 눈금은 리그 평균이에요. 친선전은 빼요." />
      </div>
      <Box title="득점" headline={sc.lean ? SCORE_HEAD[sc.lean] : '야투 표본이 적어요'}>
        <div className="grid grid-cols-2 gap-2">
          <StatTile label="세컨드 찬스" value={sc.sc_per_day} rank={sc.sc_rank} style={style} />
          <StatTile label="혼자 만든 득점" value={sc.self_per_day} rank={sc.self_rank} style={style} />
        </div>
        {sc.ast_share != null && (
          <ShareBar caption="내 야투 득점 중" unit="%" segs={[
            { label: '혼자', n: 100 - sc.ast_share, color: TONE.full },
            { label: '패스 받음', n: sc.ast_share, color: TONE.low },
          ]} tick={sc.league_ast_share != null ? { pct: 100 - sc.league_ast_share, label: `리그 평균 혼자 ${100 - sc.league_ast_share}%` } : null} />
        )}
      </Box>
    </section>
  )
}
