import { Pencil, Trash2 } from 'lucide-react'
import type { Player } from '@/types/database'

// 파란날개 라커룸 사진 카드 (2026-12-20 리뉴얼 4단계 — 미라클 명단 `PhoneTile` 과 같은 모양)
//   정사각 사진 · 등번호 · 이름 · 포지션·키 · 출전 경기. 폰 3칸 · 480↑ 4칸 · 태블릿 5칸 · PC 6칸.
//   사진이 없으면 등번호를 크게. 편집 모드면 카드 아래 수정·삭제.

function calcAge(birthdate?: string): number | null {
  if (!birthdate) return null
  const today = new Date()
  const bd = new Date(birthdate)
  let age = today.getFullYear() - bd.getFullYear()
  const notYet = today.getMonth() < bd.getMonth() || (today.getMonth() === bd.getMonth() && today.getDate() < bd.getDate())
  if (notYet) age--
  return age
}

interface Props { player: Player; games?: number; onEdit?: () => void; onDelete?: () => void; onDetail: () => void }

export default function PlayerCard({ player, games, onEdit, onDelete, onDetail }: Props) {
  const positions = player.position ? player.position.split(',').map(p => p.trim()).filter(Boolean) : []
  const age = calcAge(player.birthdate)
  const body = [player.height_cm ? `${player.height_cm}cm` : '', age !== null ? `${age}세` : ''].filter(Boolean)

  return (
    <div className="overflow-hidden flex flex-col"
      style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}>
      <button type="button" onClick={onDetail} className="mm-press block w-full text-left cursor-pointer flex-1" aria-label={`${player.name} 상세 보기`}>
        <div className="relative aspect-square overflow-hidden flex items-center justify-center" style={{ background: 'var(--pnd-wing-soft, var(--mm-panel-alt))' }}>
          {player.photo_url
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={player.photo_url} alt="" className="w-full h-full object-cover" loading="lazy" decoding="async" />
            : <span className="text-4xl font-black tabular-nums" style={{ color: 'var(--pnd-wing, var(--mm-ink))' }}>{player.number}</span>}
          <span className="absolute left-1.5 top-1.5 px-8px rounded text-[12px] font-black tabular-nums leading-5"
            style={{ background: 'var(--mm-ink)', color: 'var(--mm-panel)' }}>#{player.number}</span>
          {player.is_pro && (
            <span className="absolute right-1.5 top-1.5 px-8px rounded text-[12px] font-black leading-5"
              style={{ background: 'var(--pnd-ball, var(--mm-yellow))', color: '#fff' }}>선출</span>
          )}
        </div>
        <div className="px-8px py-8px">
          <div className="text-sm sm:text-base font-black break-keep" style={{ color: 'var(--mm-ink)' }}>{player.name}</div>
          {/* 포지션 한 줄 · 키·나이 한 줄 — 폰 3칸(약 105px)에 한 줄로 들어가게 나눴다 */}
          {positions.length > 0 && (
            <div className="mt-4px text-[12px] font-bold break-keep" style={{ color: 'var(--mm-ink-soft)' }}>{positions.join('/')}</div>
          )}
          {body.length > 0 && (
            <div className="text-[12px] font-bold break-keep" style={{ color: 'var(--mm-muted)' }}>
              {body.map((t, i) => <span key={i} className="whitespace-nowrap">{i > 0 && ' · '}{t}</span>)}
            </div>
          )}
          {games !== undefined && (
            <div className="mt-4px text-[12px] font-bold whitespace-nowrap" style={{ color: 'var(--pnd-wing, var(--mm-ink-soft))' }}>출전 {games}경기</div>
          )}
        </div>
      </button>

      {(onEdit || onDelete) && (
        <div className="flex border-t" style={{ borderColor: 'var(--mm-rule)' }}>
          {onEdit && (
            <button type="button" onClick={onEdit} aria-label={`${player.name} 수정`}
              className="flex-1 min-h-11 flex items-center justify-center cursor-pointer" style={{ color: 'var(--mm-ink-soft)' }}>
              <Pencil size={16} aria-hidden />
            </button>
          )}
          {onEdit && onDelete && <div className="w-px" style={{ background: 'var(--mm-rule)' }} />}
          {onDelete && (
            <button type="button" onClick={onDelete} aria-label={`${player.name} 삭제`}
              className="flex-1 min-h-11 flex items-center justify-center cursor-pointer" style={{ color: 'var(--mm-negative)' }}>
              <Trash2 size={16} aria-hidden />
            </button>
          )}
        </div>
      )}
    </div>
  )
}
