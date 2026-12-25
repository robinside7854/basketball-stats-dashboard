'use client'
// 명경기 박스스코어 팝업.
//
// 왜 페이지 이동이 아니라 팝업인가: 명경기는 **훑어보는 목록**이다. 박스스코어를 보려고
//   날짜 페이지로 나가면 돌아오는 길이 뒤로가기뿐이고, 여러 경기를 비교하려면 그걸 반복해야 한다.
//   팝업이면 목록 자리를 잃지 않는다. (2026-08-14 사용자 피드백)
//
// 상단에 '이 경기의 주인공'을 사진과 함께 둔다. 표만 먼저 보이면 숫자를 읽어야 누가 활약했는지
//   알 수 있다. 얼굴이 먼저 오면 경기가 한 줄로 기억된다.
import { useEffect, useState } from 'react'
import { X, Loader2, User } from 'lucide-react'
import type { ClassicGame } from '@/lib/stats/classicGames'
import PlayerName from '@/components/league/ui/PlayerName'
import { usePlayerCardOpen } from '@/contexts/PlayerCardContext'
import { useFocusTrap } from '@/hooks/useFocusTrap'

interface BoxRow {
  player_id: string
  name: string
  pts: number; reb: number; ast: number; stl: number; blk: number
}

interface Props {
  leagueId: string
  game: ClassicGame
  onClose: () => void
}

export default function ClassicBoxscoreModal({ leagueId, game, onClose }: Props) {
  const [rows, setRows] = useState<BoxRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  // ESC 로 닫기 — 팝업은 키보드로도 빠져나갈 수 있어야 한다. 이름을 눌러 선수 카드가 위에 떠 있으면 카드만 닫는다.
  const cardOpen = usePlayerCardOpen()
  // Tab 이 팝업 뒤 화면으로 새지 않게(2026-12 점검) — 선수 카드가 위에 뜨면 카드가 초점을 가져간다
  const trapRef = useFocusTrap(!cardOpen)
  useEffect(() => {
    if (cardOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, cardOpen])

  useEffect(() => {
    let cancelled = false
    fetch(`/api/leagues/${leagueId}/stats/${game.gameId}`)
      .then(async r => {
        if (!r.ok) throw new Error(r.status === 401 ? '회원 전용입니다' : '박스스코어를 불러오지 못했습니다')
        return r.json()
      })
      .then((d: { boxScores?: BoxRow[] }) => {
        if (cancelled) return
        // 0점·0스탯 행은 뺀다 — 명단 전원을 나열하면 팝업이 길어져 팝업으로 만든 의미가 없다.
        const played = (d.boxScores ?? []).filter(r => r.pts + r.reb + r.ast + r.stl + r.blk > 0)
        setRows(played.sort((a, b) => b.pts - a.pts))
      })
      .catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : '불러오지 못했습니다') })
    return () => { cancelled = true }
  }, [leagueId, game.gameId])

  const hero = game.hero

  return (
    <div
      ref={trapRef}
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-16px"
      role="dialog"
      aria-modal="true"
      aria-label={`${game.homeName} 대 ${game.awayName} 박스스코어`}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />

      <div
        className="relative z-10 w-full sm:max-w-lg max-h-[92vh] sm:max-h-[85vh] flex flex-col overflow-hidden mm-modal-in"
        style={{
          background: 'var(--mm-panel)',
          border: '1px solid var(--mm-rule)',
          borderRadius: 'var(--mm-radius-card)',
        }}
      >
        {/* 헤더 — 스코어 */}
        <div className="flex items-center justify-between gap-8px px-16px py-16px" style={{ borderBottom: '1px solid var(--mm-rule)' }}>
          <div className="min-w-0">
            <p className="text-xs font-black uppercase tracking-[0.14em]" style={{ color: 'var(--mm-muted)' }}>
              박스스코어
            </p>
            {/* 점수는 절대 잘리지 않게 — 팀명만 말줄임 */}
            <p className="font-bold text-base flex items-baseline gap-4px min-w-0" style={{ color: 'var(--mm-ink)' }}>
              <span className="truncate min-w-0" title={game.homeName}>{game.homeName}</span>
              <span className="shrink-0 tabular-nums whitespace-nowrap">{game.homeScore} : {game.awayScore}</span>
              <span className="truncate min-w-0" title={game.awayName}>{game.awayName}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="shrink-0 min-w-[44px] min-h-11 inline-flex items-center justify-center rounded-[var(--mm-radius-ctl)] cursor-pointer transition-colors hover:bg-[color:var(--mm-panel-alt)]"
            style={{ color: 'var(--mm-ink-soft)' }}
          >
            <X size={20} />
          </button>
        </div>

        {/* 이 경기의 주인공 */}
        {hero && (
          <div className="flex items-center gap-16px px-16px py-16px" style={{ background: 'var(--mm-yellow-soft)', borderBottom: '1px solid var(--mm-rule)' }}>
            <div
              className="shrink-0 w-14 h-14 rounded-full overflow-hidden flex items-center justify-center"
              style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)' }}
            >
              {hero.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={hero.photoUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                <User size={20} aria-hidden style={{ color: 'var(--mm-muted)' }} />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-black uppercase tracking-[0.14em]" style={{ color: 'var(--mm-yellow-strong)' }}>
                이 경기의 주인공 · {hero.role}
              </p>
              <PlayerName id={hero.playerId} name={hero.name} hitArea={false} className="block max-w-full font-bold text-[17px] truncate" title={hero.name} style={{ color: 'var(--mm-ink)' }} />
              <p className="text-xs" style={{ color: 'var(--mm-ink-soft)' }}>{hero.line}</p>
            </div>
          </div>
        )}

        {/* 표 */}
        <div className="overflow-y-auto">
          {error ? (
            <p className="px-16px py-24px text-center text-sm" style={{ color: 'var(--mm-muted)' }} role="status">{error}</p>
          ) : !rows ? (
            <div className="flex justify-center py-24px"><Loader2 size={20} className="animate-spin" style={{ color: 'var(--mm-muted)' }} /></div>
          ) : rows.length === 0 ? (
            <p className="px-16px py-24px text-center text-sm" style={{ color: 'var(--mm-muted)' }}>기록된 스탯이 없습니다</p>
          ) : (
            <table className="w-full">
              {/* 셀 크기·굵기는 globals.css 의 t-th / t-td / t-td-key 가 정본 (가독성 업그레이드 2026-09-18) */}
              <thead>
                <tr style={{ borderBottom: '1px solid var(--mm-rule)' }}>
                  <th className="t-th text-left px-4">선수</th>
                  {['PTS', 'REB', 'AST', 'STL', 'BLK'].map(h => (
                    <th key={h} className="t-th">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.player_id} style={{ borderBottom: '1px solid var(--mm-rule)' }}>
                    <td className="px-4 py-2.5 font-semibold" style={{ color: 'var(--mm-ink)' }}><span className="block max-w-[140px] truncate"><PlayerName id={r.player_id} name={r.name} title={r.name ?? undefined} hitArea={false} className="max-w-full truncate align-bottom" /></span></td>
                    {([r.pts, r.reb, r.ast, r.stl, r.blk]).map((v, i) => (
                      <td
                        key={i}
                        className={i === 0 ? 't-td-key' : 't-td'}
                        style={v > 0 ? undefined : { color: 'var(--mm-muted)' }}
                      >
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
