'use client'
// 일정 탭 「영상 연동」 창 (2026-12-05 운영진 — 「경기 기록」 탭을 「일정·결과」에 합침).
//
// 기록 화면에 들어가지 않고 그날 영상을 경기에 붙인다. 하는 일은 기록 화면의 「YouTube 연동」과 같다:
//   ① 그 날짜 경기 칸을 연다(`POST /games {date}` — 기록 화면이 날짜를 열 때와 같은 호출)
//   ② `POST /youtube-sync` — 제목 규칙·팀 별칭·친선 상속은 전부 서버(syncYoutubeForLeague)가 한다.
// 경기마다 주소를 직접 넣거나 목록에서 고르는 일은 드물어 기록 화면에 남겼다(아래 링크).
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { CheckCircle2, ChevronRight, Loader2, Youtube } from 'lucide-react'
import Sheet from '@/components/league/ui/Sheet'

type Rule = 'quarter' | 'legacy'
const RULE_LABEL: Record<Rule, string> = { quarter: '대진 · 쿼터', legacy: '경기 번호' }

type Slot = {
  id: string; slot_num: number | null
  is_started?: boolean | null; is_complete?: boolean | null; youtube_url?: string | null
  home_team?: { name: string } | null; away_team?: { name: string } | null
}

export default function VideoSyncSheet({
  leagueId, base, date, channel, headers, onClose, onChanged,
}: {
  leagueId: string
  /** `/league/<org>/<league>` */
  base: string
  date: string
  channel: string | null
  headers: Record<string, string>
  onClose: () => void
  /** 영상이 붙었을 때 — 일정 목록의 「영상 N개」를 다시 읽게 */
  onChanged: () => void
}) {
  const [slots, setSlots] = useState<Slot[] | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    fetch(`/api/leagues/${leagueId}/games?date=${date}`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : []))
      .then(d => { if (alive) setSlots(Array.isArray(d) ? d : []) })
      .catch(() => { if (alive) setSlots([]) })
    return () => { alive = false }
  }, [leagueId, date])

  async function addSlots(count: number): Promise<boolean> {
    for (let i = 0; i < count; i++) {
      const res = await fetch(`/api/leagues/${leagueId}/games`, {
        method: 'POST', headers, body: JSON.stringify({ date, addSlot: true }),
      })
      if (!res.ok) {
        const b = await res.json().catch(() => ({}))
        toast.error(b.error ?? '경기 칸 추가 실패')
        return false
      }
    }
    return true
  }

  async function sync(rule?: Rule, grow = 0) {
    if (!channel) return
    setBusy(true)
    try {
      // ① 경기 칸 열기 — 빠진 번호만 채운다(이미 있으면 그대로)
      const open = await fetch(`/api/leagues/${leagueId}/games`, { method: 'POST', headers, body: JSON.stringify({ date }) })
      if (!open.ok) { toast.error('경기 칸을 열지 못했습니다'); return }
      if (grow > 0 && !(await addSlots(grow))) return

      // ② 영상 붙이기
      const res = await fetch(`/api/leagues/${leagueId}/youtube-sync`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelHandle: channel, date, ...(rule ? { titleRule: rule } : {}) }),
      })
      const data: Record<string, unknown> = await res.json().catch(() => ({}))
      const counts = (data.rule_counts as { quarter?: number; legacy?: number } | undefined) ?? {}
      const used: Rule | null = data.mode === 'quarter' || data.mode === 'legacy' ? data.mode : rule ?? null
      const other: Rule | null =
        used === 'quarter' ? 'legacy' : used === 'legacy' ? 'quarter'
        : (counts.legacy ?? 0) > 0 ? 'legacy' : (counts.quarter ?? 0) > 0 ? 'quarter' : null
      const need = Number(data.need_slots ?? 0)
      const retry = need > 0
        ? { label: `칸 ${need}개 늘리고 다시 연동`, onClick: () => { void sync(rule, need) } }
        : other && (counts[other] ?? 0) > 0
        ? { label: `'${RULE_LABEL[other]}' 규칙으로 다시 연동`, onClick: () => { void sync(other) } }
        : undefined
      const note = used ? `'${RULE_LABEL[used]}' 규칙으로 읽었습니다` : ''

      if (!res.ok) {
        toast.error((data.error as string) ?? `영상 연동 실패 (${res.status})`, { duration: 10000, action: retry })
      } else {
        // 부분 성공을 성공이라고 말하지 않는다 — 못 붙인 수와 이유를 같이 보인다
        const skipped = Number(data.skipped ?? 0)
        const reasons = (data.skipped_reasons as string[] | undefined) ?? []
        if (skipped > 0) {
          toast.warning(`영상 ${data.total_videos}개 중 ${data.mapped}개만 연동됨 · ${skipped}개 실패`, {
            description: [note, ...reasons.slice(0, 3)].filter(Boolean).join('\n'), duration: 12000, action: retry,
          })
        } else {
          const kept = ((data.details as { action: string }[] | undefined) ?? []).filter(d => d.action.startsWith('kept')).length
          toast.success(`${data.mapped}개 영상 새로 연동${kept > 0 ? ` · ${kept}개는 이미 붙어 있음` : ''}`, { description: note || undefined })
        }
        onChanged()
      }
      const fresh = await fetch(`/api/leagues/${leagueId}/games?date=${date}`, { cache: 'no-store' })
      if (fresh.ok) setSlots(await fresh.json())
    } catch (e) {
      toast.error(`네트워크 오류: ${e instanceof Error ? e.message : '알 수 없는 오류'}`)
    } finally {
      setBusy(false)
    }
  }

  const withVideo = (slots ?? []).filter(s => s.youtube_url).length
  // 영상도 팀도 기록도 없는 빈 칸은 목록에서 뺀다(하루 10칸 중 안 쓴 칸)
  const shown = (slots ?? []).filter(s => s.youtube_url || s.is_started || s.is_complete || (s.home_team && s.away_team))

  return (
    <Sheet open onClose={onClose} title={<>영상 연동 · <span className="whitespace-nowrap">{date.slice(5).replace('-', '.')}</span></>} width="md">
      <div className="space-y-16px break-keep">
        {!channel ? (
          <div className="space-y-8px">
            <p className="text-sm" style={{ color: 'var(--mm-ink-soft)' }}>유튜브 채널 미지정.</p>
            <Link
              href={`${base}/settings`}
              className="inline-flex items-center justify-center gap-1 min-h-11 px-4 text-sm font-bold rounded-[var(--mm-radius-ctl)]"
              style={{ border: '1px solid var(--mm-rule)', color: 'var(--mm-ink)' }}
            >
              설정에서 채널 지정<ChevronRight size={14} aria-hidden />
            </Link>
          </div>
        ) : (
          <>
            <p className="text-xs" style={{ color: 'var(--mm-muted)' }}>
              채널 <span className="whitespace-nowrap font-bold" style={{ color: 'var(--mm-ink-soft)' }}>{channel}</span> 의 이 날짜 영상을 경기에 붙여요.
            </p>
            <button
              type="button"
              onClick={() => sync()}
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-1.5 min-h-11 px-4 text-sm font-bold cursor-pointer disabled:opacity-50 rounded-[var(--mm-radius-ctl)]"
              style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1px solid var(--mm-yellow)' }}
            >
              {busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Youtube size={14} aria-hidden />}
              {busy ? '연동 중' : withVideo > 0 ? '영상 다시 찾기' : '영상 자동 연동'}
            </button>
          </>
        )}

        {slots === null ? (
          <div className="flex justify-center py-24px"><Loader2 size={18} className="animate-spin" style={{ color: 'var(--mm-muted)' }} /></div>
        ) : shown.length === 0 ? (
          <p className="text-sm py-8px" style={{ color: 'var(--mm-muted)' }}>아직 붙은 영상 없음.</p>
        ) : (
          <ul className="divide-y" style={{ borderColor: 'var(--mm-rule)', borderTop: '1px solid var(--mm-rule)' }}>
            {shown.map(s => (
              <li key={s.id} className="flex items-center gap-2 min-h-11 py-1.5 text-sm" style={{ borderColor: 'var(--mm-rule)' }}>
                <span className="shrink-0 w-12 whitespace-nowrap font-bold tabular-nums" style={{ color: 'var(--mm-muted)' }}>{s.slot_num}경기</span>
                <span className="min-w-0 flex-1 font-bold" style={{ color: 'var(--mm-ink)' }}>
                  {s.home_team && s.away_team
                    ? <><span className="whitespace-nowrap">{s.home_team.name}</span> vs <span className="whitespace-nowrap">{s.away_team.name}</span></>
                    : <span style={{ color: 'var(--mm-muted)' }}>팀 미정</span>}
                </span>
                {s.youtube_url
                  ? <span className="shrink-0 inline-flex items-center gap-4px whitespace-nowrap text-xs font-bold" style={{ color: '#047857' }}><CheckCircle2 size={14} aria-hidden />영상</span>
                  : <span className="shrink-0 whitespace-nowrap text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>영상 없음</span>}
              </li>
            ))}
          </ul>
        )}

        <Link
          href={`${base}/record?date=${date}`}
          className="inline-flex items-center gap-1 min-h-11 text-sm font-bold underline underline-offset-4 decoration-1"
          style={{ color: 'var(--mm-ink)' }}
        >
          경기마다 직접 붙이기<ChevronRight size={14} aria-hidden />
        </Link>
      </div>
    </Sheet>
  )
}
