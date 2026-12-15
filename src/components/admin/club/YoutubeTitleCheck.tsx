'use client'
// CEO 콘솔 동호회 상세 「시즌」 칸 — 유튜브 채널 연결 + 제목 규칙 자동 분석 (2026-12-15, 오농 도입)
//   채널을 넣으면 최근 업로드 제목을 연동 코드와 같은 파서로 읽어 「몇 개가 어느 규칙으로 붙는지」 보여 준다.
//   규칙을 따로 저장하지 않는다 — 연동이 날짜마다 제목을 보고 저절로 고른다. 「이 채널로 연결」 = 리그 시즌의 youtube_channel 저장.
import { useState } from 'react'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'

type Shape = 'vs_quarter' | 'slot_quarter' | 'slot' | 'unknown'
type Result = {
  channel_title: string | null; total: number; no_date: number
  counts: Record<Shape, number>
  rows: Array<{ title: string; date: string | null; shape: Shape; game: number | null; quarter: number | null; teams: [string, string] | null }>
}

const SHAPE_LABEL: Record<Shape, string> = {
  vs_quarter: '대진 + 쿼터',
  slot_quarter: '경기 번호 + 쿼터',
  slot: '경기 번호',
  unknown: '못 읽음',
}
const SHAPE_EXAMPLE: Record<Exclude<Shape, 'unknown'>, string> = {
  vs_quarter: '260905 지피티vs빅현욱 1Q',
  slot_quarter: '261208 오농 1경기 4Q',
  slot: '260919 경기1 · 261201 A:B 3경기',
}

function readOf(r: Result['rows'][number]): string {
  if (r.shape === 'unknown') return r.date ? '경기 번호·쿼터 없음' : '날짜 없음'
  const d = r.date ? r.date.slice(5).replace('-', '/') : ''
  if (r.shape === 'vs_quarter') return `${d} · ${r.teams?.join(' 대 ')} · ${r.quarter}쿼터`
  if (r.shape === 'slot_quarter') return `${d} · ${r.game}경기 · ${r.quarter}쿼터`
  return `${d} · ${r.game}경기`
}

export default function YoutubeTitleCheck({ teamId, leagueIds, initial }: { teamId: string; leagueIds: string[]; initial: string | null }) {
  const [channel, setChannel] = useState(initial ?? '')
  const [busy, setBusy] = useState<'check' | 'save' | 'sync' | null>(null)
  const [res, setRes] = useState<Result | null>(null)

  async function check() {
    if (!channel.trim()) return
    setBusy('check'); setRes(null)
    try {
      const r = await fetch(`/api/admin/clubs/${teamId}/title-check?channel=${encodeURIComponent(channel.trim())}`)
      const j = await r.json()
      if (!r.ok) toast.error(j.error ?? '분석 실패')
      else setRes(j)
    } catch { toast.error('연결이 끊겼어요') }
    setBusy(null)
  }

  async function syncNow() {
    setBusy('sync')
    try {
      const r = await fetch(`/api/admin/clubs/${teamId}/video-schedule`, { method: 'POST' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) toast.error(j.error ?? '실패했어요')
      else toast.success(`일정 ${j.added}개 날짜 추가 · 영상 붙인 날짜 ${j.synced}개`)
    } catch { toast.error('연결이 끊겼어요') }
    setBusy(null)
  }

  async function save() {
    if (!channel.trim() || leagueIds.length === 0) return
    setBusy('save')
    try {
      const results = await Promise.all(leagueIds.map(id => fetch(`/api/leagues/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ youtube_channel: channel.trim() }),
      })))
      if (results.every(r => r.ok)) toast.success('채널을 연결했어요')
      else toast.error('일부 시즌에 저장하지 못했어요')
    } catch { toast.error('연결이 끊겼어요') }
    setBusy(null)
  }

  const readable = res ? res.total - res.counts.unknown : 0

  return (
    <div className="space-y-3 border-t border-[var(--mm-rule)] pt-3">
      <p className="text-sm font-bold text-[var(--mm-ink)]">유튜브 채널</p>
      <div className="flex flex-wrap gap-2">
        <input
          value={channel} onChange={e => setChannel(e.target.value)}
          placeholder="@채널이름 또는 채널 주소"
          className="min-h-11 flex-1 min-w-[12rem] rounded-lg border border-[var(--mm-rule)] bg-[var(--mm-panel)] px-3 text-sm"
        />
        <button onClick={check} disabled={busy !== null || !channel.trim()} className="inline-flex items-center gap-1 min-h-11 px-4 rounded-lg border border-[var(--mm-rule)] text-sm font-bold disabled:opacity-50">
          {busy === 'check' && <Loader2 size={16} className="animate-spin" aria-hidden />} 제목 규칙 분석
        </button>
        <button onClick={save} disabled={busy !== null || !channel.trim() || leagueIds.length === 0} className="inline-flex items-center gap-1 min-h-11 px-4 rounded-lg bg-[var(--mm-yellow)] text-[var(--mm-black)] text-sm font-bold disabled:opacity-50">
          {busy === 'save' && <Loader2 size={16} className="animate-spin" aria-hidden />} 이 채널로 연결
        </button>
        <button onClick={syncNow} disabled={busy !== null || !initial} className="inline-flex items-center gap-1 min-h-11 px-4 rounded-lg border border-[var(--mm-border)] text-sm font-bold disabled:opacity-50">
          {busy === 'sync' && <Loader2 size={16} className="animate-spin" aria-hidden />} 지금 영상 연동
        </button>
      </div>
      <p className="text-xs text-[var(--mm-muted)] break-keep">제목 규칙은 따로 정하지 않아요. 날짜마다 제목을 보고 저절로 골라요. 매일 밤 저절로 연동돼요 · 바로 하려면 「지금 영상 연동」.</p>

      {res && (
        <div className="space-y-2">
          <p className="text-sm text-[var(--mm-ink)] break-keep">
            <b>{res.channel_title ?? '채널'}</b> 최근 영상 {res.total}개 중 <b>{readable}개</b> 자동 연결 가능.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(['slot_quarter', 'slot', 'vs_quarter', 'unknown'] as Shape[]).map(k => (
              <div key={k} className="rounded-lg bg-[var(--mm-panel-alt)] p-2 text-center">
                <p className="text-xs text-[var(--mm-muted)] whitespace-nowrap">{SHAPE_LABEL[k]}</p>
                <p className={`text-lg font-black ${k === 'unknown' && res.counts[k] > 0 ? 'text-red-600' : 'text-[var(--mm-ink)]'}`}>{res.counts[k]}</p>
              </div>
            ))}
          </div>
          <ul className="space-y-1 text-xs">
            {res.rows.map((r, i) => (
              <li key={i} className="flex flex-wrap gap-x-2 border-b border-[var(--mm-rule)] py-1 last:border-0">
                <span className="text-[var(--mm-ink)] break-keep">{r.title}</span>
                <span className={`${r.shape === 'unknown' ? 'text-red-600' : 'text-[var(--mm-muted)]'} whitespace-nowrap`}>→ {readOf(r)}</span>
              </li>
            ))}
          </ul>
          {res.counts.unknown > 0 && (
            <p className="text-xs text-[var(--mm-muted)] break-keep">
              못 읽은 제목은 경기 기록 화면에서 직접 붙여요. 읽히는 모양: {Object.values(SHAPE_EXAMPLE).join(' / ')}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
