// AI 분석 채팅 (2026-11-29 운영진) — 승인 회원 전용 · 제미나이.
//   GET  = 내 최근 분석 10개
//   POST {question} = 질문 → 답, 기록 저장(10개 넘으면 오래된 것 지움)
//   하루 한도 DAILY_LIMIT(기록 표의 오늘 행 수 — 지운 것은 안 세므로 created_at 기준 7일만 남기고 지운다).
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/admin'
import { getApprovedSession } from '@/lib/auth/guard'
import { featureOnForLeague } from '@/lib/club/settings'
import { buildLeagueContext } from '@/lib/ai/leagueContext'
import { getClubName } from '@/lib/league/clubName'

export const maxDuration = 60
const KEEP = 10
const DAILY_LIMIT = 20
// 답 틀(2026-11-29) — 틀을 강제해야 라이트 모델이 괄호를 어긋나게 닫아 글이 그대로 보이는 일이 없다.
//   unit 은 고르기로만(자유 글이면 같은 말을 끝없이 되풀이했다)
const ANSWER_SCHEMA = {"type": "OBJECT", "properties": {"title": {"type": "STRING"}, "summary": {"type": "STRING"}, "blocks": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {"type": {"type": "STRING", "enum": ["bar", "line", "table", "points"]}, "title": {"type": "STRING"}, "unit": {"type": "STRING", "enum": ["%", "점", "개", "회", "없음"]}, "data": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {"label": {"type": "STRING"}, "value": {"type": "NUMBER"}}, "required": ["label", "value"]}}, "columns": {"type": "ARRAY", "items": {"type": "STRING"}}, "rows": {"type": "ARRAY", "items": {"type": "ARRAY", "items": {"type": "STRING"}}}, "items": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {"tag": {"type": "STRING", "enum": ["강점", "약점", "공략", "개선"]}, "text": {"type": "STRING"}}, "required": ["tag", "text"]}}}, "required": ["type"]}}}, "required": ["title", "blocks", "summary"]}
// 가장 값싼 최신 모델(2026-11-29 운영진) — flash-lite-latest 는 구글이 새 라이트 모델로 자동으로 옮긴다
const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-lite-latest'

type Ctx = { params: Promise<{ leagueId: string }> }

async function guard(leagueId: string) {
  if (!(await featureOnForLeague(leagueId, 'ai'))) return { err: NextResponse.json({ error: 'AI 분석이 꺼져 있어요' }, { status: 404 }) }
  const s = await getApprovedSession(leagueId)
  if (!s) return { err: NextResponse.json({ error: '회원 로그인 필요' }, { status: 401 }) }
  return { s }
}

export async function GET(_req: Request, { params }: Ctx) {
  const { leagueId } = await params
  const g = await guard(leagueId)
  if (g.err) return g.err
  const { data } = await createClient().from('ai_chat_history')
    .select('id, question, answer, created_at').eq('league_id', leagueId).eq('account_id', g.s.uid)
    .order('created_at', { ascending: false }).limit(KEEP)
  return NextResponse.json({ history: data ?? [], ready: !!process.env.GEMINI_API_KEY, limit: DAILY_LIMIT })
}

export async function POST(req: Request, { params }: Ctx) {
  const { leagueId } = await params
  const g = await guard(leagueId)
  if (g.err) return g.err
  const key = process.env.GEMINI_API_KEY
  if (!key) return NextResponse.json({ error: 'AI 분석 준비 중' }, { status: 503 })
  const body = await req.json().catch(() => ({})) as { question?: string }
  const question = (body.question ?? '').trim().slice(0, 500)
  if (question.length < 2) return NextResponse.json({ error: '질문을 적어 주세요' }, { status: 400 })

  const sb = createClient()
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString()
  const { count } = await sb.from('ai_chat_history').select('id', { count: 'exact', head: true })
    .eq('account_id', g.s.uid).gte('created_at', since)
  if ((count ?? 0) >= DAILY_LIMIT) return NextResponse.json({ error: `하루 ${DAILY_LIMIT}번까지 · 내일 다시` }, { status: 429 })

  const [context, club] = await Promise.all([buildLeagueContext(leagueId, g.s.pid), getClubName(leagueId).catch(() => null)])
  const system = [
    `너는 아마추어 농구 동호회${club ? `「${club}」` : ''}의 전력 분석가다. 회원이 묻는 선수 공략법·팀 약점·매치업·내 기록을 아래 기록 표만 근거로 한국어로 답한다.`,
    '근거: 표에 있는 숫자만 쓴다. 새로 꾸며 내지 않는다. 표에 없는 선수·정보는 「기록에 없음」.',
    '형식(꼭 지킨다): 줄글 대화 금지. 그림·표 먼저, 글은 짧게. 아래 JSON 하나만 돌려준다.',
    '{"title":"12자 안 제목","blocks":[...],"summary":"한 줄 결론(40자 안)"}',
    'blocks 는 2~4개, 순서는 논리적으로(현황 → 근거 → 공략·개선). 종류:',
    '  {"type":"bar","title":"…","unit":"%|점|개","data":[{"label":"이름","value":숫자}]}  — 선수·팀 비교(2~8개)',
    '  {"type":"line","title":"…","unit":"…","data":[{"label":"분기·날짜","value":숫자}]}  — 흐름',
    '  {"type":"table","title":"…","columns":["…"],"rows":[["…"]]}  — 여러 지표 한눈에(행 8개 안)',
    '  {"type":"points","title":"…","items":[{"tag":"강점|약점|공략|개선","text":"20자 안 명사형 한 줄 (근거 숫자)"}]}  — 3~5개',
    'bar 또는 line 차트를 반드시 하나 넣는다(비교 대상: 같은 팀 동료·상대 팀·리그 다른 선수). 표는 필요할 때만. 문장은 「~입니다」 대신 명사형으로 짧게.',
    'points 에는 「강점」 태그를 반드시 하나 넣는다.',
    '사람을 깎아내리지 않는다 — 약점은 「공략」·「개선」으로, 강점도 하나는 넣는다. 개인 정보·외모·나이 이야기 금지.',
    '득점에는 동호회 규칙(+1 보너스·자유투 1구 2점)이 섞여 있어 NBA 수치와 비교하지 않는다.',
  ].join('\n')

  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: `# 기록 표\n${context}\n\n# 질문\n${question}` }] }],
      generationConfig: { temperature: 0.3, maxOutputTokens: 3000, responseMimeType: 'application/json', responseSchema: ANSWER_SCHEMA },
    }),
  }).catch(() => null)
  if (!res?.ok) {
    await sb.from('ai_questions').insert({ league_id: leagueId, account_id: g.s.uid, league_player_id: g.s.pid, question, ok: false }).then(() => {}, () => {})
    console.error('[ai/chat] gemini', res?.status, (await res?.text().catch(() => ''))?.slice(0, 300))
    return NextResponse.json({ error: `AI 응답 실패(${res?.status ?? '연결'}) · 잠시 뒤 다시` }, { status: 502 })
  }
  const j = await res.json() as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] }
  const answer = (j.candidates?.[0]?.content?.parts ?? []).filter(p => !p.thought).map(p => p.text ?? '').join('').trim()
  if (!answer) return NextResponse.json({ error: 'AI 응답 없음 · 질문을 바꿔 다시' }, { status: 502 })

  // 질문 영구 보관(2026-11-29 운영진, 142) — 답은 안 남긴다. 표가 없어도 채팅은 계속된다
  await sb.from('ai_questions').insert({ league_id: leagueId, account_id: g.s.uid, league_player_id: g.s.pid, question, ok: true }).then(() => {}, () => {})
  const { data: row } = await sb.from('ai_chat_history')
    .insert({ league_id: leagueId, account_id: g.s.uid, question, answer })
    .select('id, question, answer, created_at').single()
  // 최근 KEEP 개만 화면용으로 남긴다 — 하루 한도 세기용으로 하루치는 지우지 않는다
  const { data: old } = await sb.from('ai_chat_history').select('id, created_at')
    .eq('account_id', g.s.uid).eq('league_id', leagueId).order('created_at', { ascending: false }).range(KEEP, 200)
  const drop = (old ?? []).filter(o => o.created_at < since).map(o => o.id)
  if (drop.length) await sb.from('ai_chat_history').delete().in('id', drop)
  return NextResponse.json({ item: row })
}
