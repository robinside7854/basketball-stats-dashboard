// 선수 개인 프로필 홈 (2026-12-26) — teams.settings.solo_player_id 가 있는 대회 묶음의 첫 화면.
//   순서: 프로필 머리 → 경기당 기록 → 대회별 기록(표) → 대회별 추이 → 슛 → 동료 호흡 → 대회마다 경기 목록.
//   재료 = lib/solo/profile.ts 한 번(캐시 1회). 순위·리그 평균 비교는 없다 — 비교 대상은 지난 대회의 나.
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import Avatar from '@/components/league/ui/Avatar'
import { positionLabelOf } from '@/lib/league/positionGroup'
import { tournamentShortName } from '@/lib/tournament/shortName'
import { getSoloProfile, type SoloProfile } from '@/lib/solo/profile'
import { per, pct } from '@/lib/solo/format'
import { SoloTournamentCard, SoloTrend } from './SoloClient'

const card = { background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-card)' } as const
const rule = '1px solid var(--mm-rule)'

export default async function SoloProfileHome({ leagueId, orgSlug, playerId }: { leagueId: string; orgSlug: string; playerId: string }) {
  const p = await getSoloProfile(leagueId, playerId)
  if (!p) return <p className="text-sm" style={{ color: 'var(--mm-muted)' }}>선수 정보를 찾지 못했어요.</p>
  return <SoloProfileView p={p} base={`/league/${orgSlug}/${leagueId}`} />
}

/** 그리기만 — 재료를 받아서 그린다(시험 화면도 이걸 쓴다) */
export function SoloProfileView({ p, base }: { p: SoloProfile; base: string }) {

  const { player, total: t, gp } = p
  const facts = [
    player.number != null ? `No.${player.number}` : null,
    player.position ? positionLabelOf(player.position) : null,
    player.height_cm ? `${player.height_cm}cm` : null,
    player.birth_year ? `${player.birth_year}년생` : null,
  ].filter(Boolean) as string[]
  const counts = [['득점', t.pts], ['리바운드', t.reb], ['어시스트', t.ast], ['스틸', t.stl], ['블록', t.blk], ['턴오버', t.tov]] as const
  const shots = [['야투', t.fgm, t.fga], ['3점', t.fg3m, t.fg3a], ['자유투', t.ftm, t.fta]] as const
  const zones = [['레이업', t.lay_m, t.lay_a], ['골밑', t.post_m, t.post_a], ['미들', t.mid_m, t.mid_a], ['3점', t.fg3m, t.fg3a]] as const
  const zoneTotal = zones.reduce((n, z) => n + z[2], 0)
  const withGames = p.tournaments.filter(x => x.gp > 0)

  return (
    <div className="space-y-24px">
      <h1 className="sr-only">{player.name} 선수 프로필</h1>

      {/* 프로필 머리 */}
      <section className="p-16px lg:px-24px flex items-center gap-16px" style={card}>
        <Avatar src={player.photo_url} name={player.name} size={80} decorative priority />
        <div className="min-w-0 space-y-4px">
          <p className="mm-page-title whitespace-nowrap">{player.name}</p>
          {p.teamName && <p className="text-sm font-bold break-keep" style={{ color: 'var(--mm-ink-soft)' }}>{p.teamName}</p>}
          {facts.length > 0 && (
            <p className="text-xs font-bold break-keep" style={{ color: 'var(--mm-muted)' }}>
              {facts.map((f, i) => <span key={f} className="whitespace-nowrap">{i > 0 ? ' · ' : ''}{f}</span>)}
            </p>
          )}
          <p className="text-xs font-bold tabular-nums break-keep" style={{ color: 'var(--mm-muted)' }}>
            <span className="whitespace-nowrap">대회 {p.tournaments.length}개</span>
            <span className="whitespace-nowrap"> · 기록 {gp}경기</span>
            {p.wins + p.losses > 0 && <span className="whitespace-nowrap"> · 팀 {p.wins}승 {p.losses}패</span>}
          </p>
        </div>
      </section>

      {gp === 0 ? (
        <section className="p-16px lg:px-24px space-y-8px" style={card}>
          <p className="text-base font-black break-keep" style={{ color: 'var(--mm-ink)' }}>아직 기록한 경기가 없어요</p>
          <p className="text-sm break-keep" style={{ color: 'var(--mm-muted)' }}>「경기」 탭 = 대회 · 경기 등록 · 영상 붙이기 · 기록.</p>
          <Link href={`${base}/schedule`} className="mm-press inline-flex items-center gap-4px min-h-11 px-3 text-sm font-bold rounded-[var(--mm-radius-ctl)]"
            style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)' }}>경기 탭으로<ChevronRight size={16} aria-hidden /></Link>
        </section>
      ) : (
        <>
          {/* 경기당 기록 */}
          <section className="p-16px lg:px-24px space-y-16px" style={card}>
            <div className="flex items-baseline justify-between gap-8px">
              <h2 className="text-base font-black" style={{ color: 'var(--mm-ink)' }}>경기당 기록</h2>
              <p className="text-xs font-bold tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>통산 {gp}경기</p>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-8px">
              {counts.map(([label, v]) => (
                <div key={label} className="py-8px text-center space-y-4px" style={{ background: 'var(--mm-panel-alt)', borderRadius: 'var(--mm-radius-ctl)' }}>
                  <p className="text-xs font-bold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{label}</p>
                  <p className="font-jersey text-3xl font-black leading-none tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{per(v, gp)}</p>
                  <p className="text-xs tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>누적 {v}</p>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-8px">
              {shots.map(([label, m, a]) => (
                <div key={label} className="py-8px text-center space-y-4px" style={{ border: rule, borderRadius: 'var(--mm-radius-ctl)' }}>
                  <p className="text-xs font-bold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{label} 성공률</p>
                  <p className="font-jersey text-2xl font-black leading-none tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{pct(m, a)}</p>
                  <p className="text-xs tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{m}/{a}</p>
                </div>
              ))}
            </div>
            {p.share != null && (
              <p className="text-sm break-keep" style={{ color: 'var(--mm-ink-soft)' }}>
                <span className="whitespace-nowrap">팀 득점 중 내 득점 </span><b className="tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{p.share}%</b>
              </p>
            )}
          </section>

          {/* 대회별 기록 */}
          <section className="p-16px lg:px-24px space-y-16px" style={card}>
            <h2 className="text-base font-black" style={{ color: 'var(--mm-ink)' }}>대회별 기록 <span className="text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>경기당</span></h2>
            <table className="mm-fit w-full text-center tabular-nums" style={{ color: 'var(--mm-ink)' }}>
              <thead>
                <tr style={{ color: 'var(--mm-muted)' }}>
                  <th scope="col" className="w-[34%] py-8px text-left text-xs font-bold">대회</th>
                  {['경기', '득점', '리바', '어시'].map(h => <th key={h} scope="col" className="py-8px text-xs font-bold">{h}</th>)}
                  <th scope="col" className="py-8px text-xs font-bold hidden sm:table-cell">스틸</th>
                  <th scope="col" className="py-8px text-xs font-bold">야투</th>
                </tr>
              </thead>
              <tbody>
                {withGames.map(x => (
                  <tr key={x.id} style={{ borderTop: rule }}>
                    <th scope="row" className="py-8px text-left text-sm font-bold">{tournamentShortName(x.name, x.year)}</th>
                    <td className="py-8px text-sm"><span>{x.gp}</span></td>
                    <td className="py-8px text-sm font-black"><span>{per(x.total.pts, x.gp)}</span></td>
                    <td className="py-8px text-sm"><span>{per(x.total.reb, x.gp)}</span></td>
                    <td className="py-8px text-sm"><span>{per(x.total.ast, x.gp)}</span></td>
                    <td className="py-8px text-sm hidden sm:table-cell"><span>{per(x.total.stl, x.gp)}</span></td>
                    <td className="py-8px text-sm"><span>{pct(x.total.fgm, x.total.fga)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <SoloTrend tournaments={p.tournaments} />

          {/* 슛 */}
          {zoneTotal > 0 && (
            <section className="p-16px lg:px-24px space-y-16px" style={card}>
              <h2 className="text-base font-black" style={{ color: 'var(--mm-ink)' }}>슛 종류</h2>
              <ul className="list-none m-0 p-0 space-y-8px">
                {zones.map(([label, m, a]) => (
                  <li key={label} className="grid items-center gap-8px" style={{ gridTemplateColumns: '3.5rem minmax(0,1fr) 7.5rem' }}>
                    <span className="text-sm font-bold whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{label}</span>
                    <span className="block h-3 overflow-hidden" style={{ background: 'var(--mm-panel-alt)', borderRadius: 4 }}
                      role="img" aria-label={`${label} 던진 슛의 ${Math.round(a / zoneTotal * 100)}%`}>
                      <span className="block h-full" style={{ width: `${a / zoneTotal * 100}%`, background: 'var(--mm-ink)', borderRadius: 4 }} />
                    </span>
                    <span className="text-right text-sm tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>
                      <b>성공률 {pct(m, a)}</b> <span style={{ color: 'var(--mm-muted)' }}>{m}/{a}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-xs break-keep" style={{ color: 'var(--mm-muted)' }}>막대 = 던진 슛 중 비중 · 오른쪽 = 성공률</p>
            </section>
          )}

          {/* 동료 호흡 */}
          {p.mates.length > 0 && (
            <section className="p-16px lg:px-24px space-y-16px" style={card}>
              <h2 className="text-base font-black" style={{ color: 'var(--mm-ink)' }}>동료와의 호흡 <span className="text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>패스로 만든 골</span></h2>
              <ul className="list-none m-0 p-0">
                {p.mates.map((m, i) => (
                  <li key={m.id} className="py-8px flex items-center justify-between gap-8px" style={{ borderTop: i ? rule : undefined }}>
                    <span className="text-sm font-black whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{m.label}</span>
                    <span className="text-sm tabular-nums break-keep text-right" style={{ color: 'var(--mm-ink-soft)' }}>
                      <span className="whitespace-nowrap">내가 준 패스 <b style={{ color: 'var(--mm-ink)' }}>{m.fromMe}</b></span>
                      <span className="whitespace-nowrap"> · 받은 패스 <b style={{ color: 'var(--mm-ink)' }}>{m.toMe}</b></span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {/* 대회마다 경기 목록 — 가장 최근 대회만 펼쳐 둔다 */}
      {p.tournaments.length > 0 && (
        <div className="space-y-8px">
          <h2 className="text-base font-black px-4px" style={{ color: 'var(--mm-ink)' }}>대회 · 경기</h2>
          <div className="space-y-8px">
            {p.tournaments.map((x, i) => <SoloTournamentCard key={x.id} t={x} base={base} playerId={player.id} defaultOpen={i === 0} />)}
          </div>
        </div>
      )}
    </div>
  )
}
