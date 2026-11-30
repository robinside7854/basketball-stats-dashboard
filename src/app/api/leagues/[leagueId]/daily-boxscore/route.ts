import { NextResponse } from 'next/server'
import { canViewLeague } from '@/lib/auth/guard'
import { getCachedDailyBoxscore } from '@/lib/stats/dailyBoxscore'

// GET /api/leagues/[leagueId]/daily-boxscore?date=YYYY-MM-DD
export async function GET(
  req: Request,
  { params }: { params: Promise<{ leagueId: string }> }
) {
  const { leagueId } = await params
  // 팀 비공개 전환 시 화면만 막으면 API 로 뚫린다 — 데이터 계층에서 재확인
  if (!(await canViewLeague(req, leagueId))) {
    return NextResponse.json({ error: 'login_required' }, { status: 401 })
  }
  const { searchParams } = new URL(req.url)
  const date = searchParams.get('date')
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: 'date required' }, { status: 400 })

  // 2026-10-26 (점검 MVP 3): 그날 계산을 리그·날짜 단위로 캐시한다(종전엔 요청마다 이벤트 전량 재집계,
  //   홈 「지난 토요일 나」와 박스스코어 화면이 같은 날을 두 번 계산했다). 기록·경기·선수 수정 API 가
  //   `league-{id}`/`-games`/`-events` 태그를 무효화한다(stale-while-revalidate — 수정 직후 첫 요청은 이전 값일 수 있다). 인가(canViewLeague)는 위에서
  //   요청마다 따로 한다 — 캐시에는 로그인과 무관한 리그 공용 데이터만 들어간다.
  const body = await getCachedDailyBoxscore(leagueId, date)
  return NextResponse.json(body, { headers: { 'Cache-Control': 'private, no-store' } })
}
