// GET /api/cron/warm-cards — Vercel Cron, 2분마다(2026-12-06 2차 — 5분이면 배포·기록 수정 뒤 빈 시간이 길었다) (2026-12-06 운영진 「선수 카드 대기가 길다」).
//
// 선수 카드는 리그 단위 묶음 캐시(lib/stats/playerCardBundle.ts)를 읽는다. 기록·설정을 바꾸면 그 캐시가 비워지고,
// 그 뒤 처음 카드를 연 사람이 리그 전체 경기 기록을 다시 계산하느라 10~14초를 기다렸다(실측 — 평소 0.4~1초).
// 이 cron 이 카드가 여는 기간(전체 · 올해 시작한 분기 전부 · 여러 해면 올해 시즌)의 묶음을 미리 채워 둔다.
// 캐시가 차 있으면 읽기 한 번으로 끝난다(리그마다 ISR 읽기 약 5~6회 · 하루 약 4천 회 = 한도의 1% 남짓).
// 빈 캐시 계산은 리그 기록을 한 번만 읽는다(lib/stats/leagueEventsShared.ts).
//
// 인증: Authorization: Bearer ${CRON_SECRET} (Vercel Cron 자동 주입)

import { createClient } from '@/lib/supabase/admin'
import { NextResponse } from 'next/server'
import { getPlayerCardBundle, type CardQuarter } from '@/lib/stats/playerCardBundle'
import { pickCurrentQuarter } from '@/lib/league/currentQuarter'
import { warmRecaps } from '@/lib/recap/loadRecap'
import { RECAP_WARM_UNTIL, RECAP_YEAR } from '@/lib/recap/config'

export const maxDuration = 120

export async function GET(req: Request) {
  const expected = `Bearer ${process.env.CRON_SECRET ?? ''}`
  if (!process.env.CRON_SECRET || (req.headers.get('authorization') ?? '') !== expected) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 })
  }
  const supabase = createClient()
  // 최근 60일 안에 기록이 시작된 경기가 있는 리그만 — 쉬는 리그까지 데우지 않는다
  const since = new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10)
  const { data: recent, error } = await supabase
    .from('league_games').select('league_id, date, is_complete').eq('is_started', true).gte('date', since)
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  const leagueIds = [...new Set((recent ?? []).map(r => r.league_id as string))]
  const { data: leagues } = await supabase.from('leagues').select('id, mode').in('id', leagueIds.length ? leagueIds : ['00000000-0000-0000-0000-000000000000'])

  const results: Array<{ leagueId: string; ms: number; warmed: number; recap?: number; error?: string }> = []
  for (const lg of (leagues ?? []) as Array<{ id: string; mode: string | null }>) {
    if (lg.mode === 'tournament') continue
    const t0 = Date.now()
    try {
      const { data: qrows } = await supabase.from('league_quarters')
        .select('id, year, quarter, is_current, start_date, end_date, kind').eq('league_id', lg.id)
      const qs = (qrows ?? []) as CardQuarter[]
      const lq = qs.filter(q => q.kind !== 'tournament')
      const cur = pickCurrentQuarter(lq)
      const today0 = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10)
      const years = new Set(lq.filter(q => !q.start_date || q.start_date <= today0).map(q => q.year))
      // 카드가 여는 기간 — 전체 · 올해 시작한 분기 전부(분기를 바꿔 열어도 바로) · 여러 해면 올해 시즌
      //   (2026-12-06) 종전엔 지금 분기 하나만 데워, 지난 분기로 바꿔 연 카드는 빈 캐시를 다시 계산했다.
      const todayKst = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10)
      const jobs: Array<Parameters<typeof getPlayerCardBundle>[2]> = [{}]
      if (cur) {
        const earlySeason = todayKst.slice(5) < '04-01'
        for (const q of lq) {
          // 새 시즌 첫 석 달은 지난 시즌 4분기도 데운다(2026-12-26 — 해가 바뀐 직후엔 지난 시즌을 더 많이 연다)
          const lastQ4 = earlySeason && q.year === cur.year - 1 && q.quarter === 4
          if ((q.year !== cur.year && !lastQ4) || !q.start_date || q.start_date > todayKst) continue
          jobs.push({ quarterId: q.id })
        }
        if (years.size > 1) jobs.push({ season: cur.year }, ...(earlySeason ? [{ season: cur.year - 1 }] : []))
      }
      // 같은 안쪽 캐시(리그 이벤트 등)를 나눠 쓰므로 하나씩 — 동시에 돌리면 빈 캐시를 세 번 계산한다
      for (const o of jobs) await getPlayerCardBundle(lg.id, qs, o)
      // 시즌 리캡(2026-12-22) — 경기를 기록하는 동안은 쉰다(기록 한 줄마다 모두 다시 만들게 된다)
      const recording = (recent ?? []).some(g => g.league_id === lg.id && g.date === todayKst && !g.is_complete)
      const recap = todayKst <= RECAP_WARM_UNTIL && !recording ? (await warmRecaps(lg.id, RECAP_YEAR)).made : 0
      results.push({ leagueId: lg.id, ms: Date.now() - t0, warmed: jobs.length, recap })
    } catch (e) {
      results.push({ leagueId: lg.id, ms: Date.now() - t0, warmed: 0, error: e instanceof Error ? e.message : String(e) })
    }
  }
  return NextResponse.json({ ok: true, results })
}
