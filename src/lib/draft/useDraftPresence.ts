'use client'
// 드래프트 라이브 접속자(2026-12-17 운영진) — 지금 이 세션 화면을 보고 있는 사람 수 + 「OO 님이 접속했습니다」.
//
// Supabase Realtime 의 presence(접속 표시)를 쓴다 — 표·DB 쓰기 없이 소켓 연결로만 센다.
//   · 한 사람 = 한 명(선수 id 를 열쇠로) — 탭을 여러 개 열어도 1명.
//   · 접속 알림은 「새로 들어온 사람」만 — 이미 있던 사람(처음 들어왔을 때 받은 목록)·다른 탭·
//     폰 화면이 잠깐 꺼졌다 돌아온 것(3분 안)은 알리지 않는다.
//   · 실시간 연결이 안 되면 숫자는 0(안 보임) — 진행에는 영향 없다.
import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

export interface PresenceJoin { id: string; name: string }

const REJOIN_QUIET_MS = 3 * 60_000
const SETTLE_MS = 2500

export function useDraftPresence(draftId: string | null | undefined, me: { pid: string; name: string } | null) {
  const [count, setCount] = useState(0)
  const [joins, setJoins] = useState<PresenceJoin[]>([])
  const seq = useRef(0)
  const pid = me?.pid ?? null
  const name = me?.name ?? null

  useEffect(() => {
    if (!draftId || !pid) return
    const sb = createClient()
    const ch = sb.channel(`draft_live_${draftId}`, { config: { presence: { key: pid } } })
    let settled = false
    let settleTimer: number | undefined
    const leftAt = new Map<string, number>()
    const sync = () => setCount(Object.keys(ch.presenceState()).length)
    ch.on('presence', { event: 'sync' }, sync)
      .on('presence', { event: 'join' }, ({ key, currentPresences, newPresences }) => {
        // 처음 받은 목록(이미 있던 사람)은 알리지 않는다
        if (!settled || key === pid) return
        // 같은 사람의 다른 탭
        if ((currentPresences?.length ?? 0) > 0) return
        const gone = leftAt.get(key)
        if (gone != null && Date.now() - gone < REJOIN_QUIET_MS) return
        const who = (newPresences?.[0] as { name?: string } | undefined)?.name
        if (!who) return
        setJoins(prev => [...prev, { id: `join-${key}-${++seq.current}`, name: who }].slice(-20))
      })
      .on('presence', { event: 'leave' }, ({ key, currentPresences }) => {
        if ((currentPresences?.length ?? 0) === 0) leftAt.set(key, Date.now())
      })
      .subscribe(status => {
        if (status !== 'SUBSCRIBED') return
        // 다시 연결될 때도 받은 목록을 「새로 들어옴」으로 읽지 않게 잠깐 멈춘다
        settled = false
        void ch.track({ name: name ?? '회원' })
        window.clearTimeout(settleTimer)
        settleTimer = window.setTimeout(() => { settled = true }, SETTLE_MS)
      })
    return () => {
      window.clearTimeout(settleTimer)
      setCount(0)
      try { void sb.removeChannel(ch) } catch { /* ignore */ }
    }
  }, [draftId, pid, name])

  return { count, joins }
}
