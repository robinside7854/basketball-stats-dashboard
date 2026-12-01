// AI 분석 채팅 (2026-11-29 운영진) — 승인 회원 전용 · 제미나이.
//   GET  = 내 최근 분석 10개
//   POST {question} = 질문 → 답, 기록 저장(10개 넘으면 오래된 것 지움)
//   하루 한도 DAILY_LIMIT(기록 표의 오늘 행 수 — 지운 것은 안 세므로 created_at 기준 7일만 남기고 지운다).
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/admin'
import { getApprovedSession } from '@/lib/auth/guard'
import { featureOnForLeague } from '@/lib/club/settings'
import { buildLeagueContext, buildPlayerBlocks } from '@/lib/ai/leagueContext'
import { TOOL_DECLARATIONS, runTool, presetTools, pickablePlayers } from '@/lib/ai/gameLog'
import { followUps, incompleteQuestion } from '@/lib/ai/questionTopics'
import { getClubName } from '@/lib/league/clubName'

export const maxDuration = 60
const KEEP = 10
const DAILY_LIMIT = 20
// 답 틀(2026-11-29) — 틀을 강제해야 라이트 모델이 괄호를 어긋나게 닫아 글이 그대로 보이는 일이 없다.
//   unit 은 고르기로만(자유 글이면 같은 말을 끝없이 되풀이했다)
const ANSWER_SCHEMA = {"type": "OBJECT", "properties": {"title": {"type": "STRING"}, "basis": {"type": "STRING"}, "summary": {"type": "STRING"}, "blocks": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {"type": {"type": "STRING", "enum": ["text", "bar", "line", "table", "points"]}, "title": {"type": "STRING"}, "body": {"type": "STRING"}, "unit": {"type": "STRING", "enum": ["%", "점", "개", "회", "없음"]}, "data": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {"label": {"type": "STRING"}, "value": {"type": "NUMBER"}}, "required": ["label", "value"]}}, "columns": {"type": "ARRAY", "items": {"type": "STRING"}}, "rows": {"type": "ARRAY", "items": {"type": "ARRAY", "items": {"type": "STRING"}}}, "items": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {"tag": {"type": "STRING", "enum": ["강점", "약점", "공략", "개선"]}, "text": {"type": "STRING"}}, "required": ["tag", "text"]}}}, "required": ["type"]}}}, "required": ["basis", "blocks"]}
// 가장 값싼 최신 모델(2026-11-29 운영진) — flash-lite-latest 는 구글이 새 라이트 모델로 자동으로 옮긴다
const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-lite-latest'

/** 내용 칸이 빈 블록을 버린다. 남는 블록이 없으면 '' (2026-11-29 — 라이트 모델이 제목만 있는 표를 냈다) */
function cleanAnswer(raw: string): string {
  try {
    const a = JSON.parse(raw) as { title?: string; summary?: string; blocks?: Record<string, unknown>[] }
    const full = (b: Record<string, unknown>) => {
      const has = (k: string) => Array.isArray(b[k]) && (b[k] as unknown[]).length > 0
      switch (b.type) {
        case 'text': return typeof b.body === 'string' && b.body.trim().length > 0
        case 'bar': case 'line': return has('data')
        case 'table': return has('columns') && has('rows')
        case 'points': return has('items')
        default: return false
      }
    }
    const blocks = (a.blocks ?? []).filter(full)
    if (!blocks.length) return ''
    return JSON.stringify({ ...a, blocks })
  } catch { return '' }
}

/** 틀이 깨지거나 빈 답에서 글 조각이라도 건진다 — 「응답 없음」 대신 글 한 덩이로 (2026-11-29) */
function salvage(raw: string): string {
  const texts = [...raw.matchAll(/"(?:title|summary|body|text)"\s*:\s*"((?:[^"\\]|\\.){4,})"/g)]
    .map(m => m[1].replace(/\\n/g, '\n').replace(/\\"/g, '"'))
  const uniq = [...new Set(texts)].slice(0, 8)
  return uniq.length ? JSON.stringify({ blocks: [{ type: 'text', body: uniq.join('\n') }] }) : ''
}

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
  const [{ data }, players] = await Promise.all([
    createClient().from('ai_chat_history')
      .select('id, question, answer, created_at').eq('league_id', leagueId).eq('account_id', g.s.uid)
      .order('created_at', { ascending: false }).limit(KEEP),
    // 질문 단추의 선수 고르기 목록(2026-12-01) — 나는 빼고
    pickablePlayers(leagueId, g.s.pid).catch(() => [] as string[]),
  ])
  return NextResponse.json({ history: data ?? [], ready: !!process.env.GEMINI_API_KEY, limit: DAILY_LIMIT, players })
}

export async function POST(req: Request, { params }: Ctx) {
  const { leagueId } = await params
  const g = await guard(leagueId)
  if (g.err) return g.err
  const key = process.env.GEMINI_API_KEY
  if (!key) return NextResponse.json({ error: 'AI 분석 준비 중' }, { status: 503 })
  const body = await req.json().catch(() => ({})) as { question?: string }
  const question = (body.question ?? '').trim().slice(0, 500)
  const short = incompleteQuestion(question)
  if (short) return NextResponse.json({ error: short }, { status: 400 })

  const sb = createClient()
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString()
  const { count } = await sb.from('ai_chat_history').select('id', { count: 'exact', head: true })
    .eq('account_id', g.s.uid).gte('created_at', since)
  if ((count ?? 0) >= DAILY_LIMIT) return NextResponse.json({ error: `하루 ${DAILY_LIMIT}번까지 · 내일 다시` }, { status: 429 })

  const [baseCtx, club, pb] = await Promise.all([
    buildLeagueContext(leagueId, g.s.pid), getClubName(leagueId).catch(() => null),
    buildPlayerBlocks(leagueId, question, g.s.pid).catch(() => ({ blocks: [], note: '' })),
  ])
  // 선수 질문이면 리그 평균 대조표를 서버가 붙이고, AI 에게도 같은 숫자를 준다 — AI 는 공략·해석만
  const context = pb.note ? `${baseCtx}\n\n## 질문 속 선수 · 리그 평균 대조(서버 계산, 이 숫자를 근거로)\n${pb.note}` : baseCtx
  // 기억(2026-11-29 운영진 「후속 질문」) — 최근 대화 3개를 앞 차례로 넣고, 지난 질문들로 관심사를 알려 준다.
  //   모델을 학습시키는 게 아니라 질문할 때마다 이 회원의 기록을 같이 보낸다.
  const [{ data: recent }, { data: pastQ }] = await Promise.all([
    sb.from('ai_chat_history').select('question, answer').eq('account_id', g.s.uid).eq('league_id', leagueId)
      .order('created_at', { ascending: false }).limit(3),
    sb.from('ai_questions').select('question').eq('account_id', g.s.uid).eq('league_id', leagueId)
      .order('created_at', { ascending: false }).limit(15),
  ])
  const prior = [...(recent ?? [])].reverse().flatMap(r => [
    { role: 'user', parts: [{ text: String(r.question) }] },
    { role: 'model', parts: [{ text: String(r.answer).slice(0, 1500) }] },
  ])
  const interests = (pastQ ?? []).length
    ? `\n\n## 이 회원이 전에 물은 것(관심사)\n${(pastQ ?? []).map(q => `- ${String(q.question).slice(0, 80)}`).join('\n')}`
    : ''

  const system = [
    `너는 아마추어 농구 동호회${club ? `「${club}」` : ''}의 친근한 전력 분석가다. 회원의 질문에 아래 기록 표만 근거로 한국어로 답한다.`,
    '근거: 표에 있는 숫자만 쓴다. 꾸며 내지 않는다. 표에 없는 선수·정보는 「기록에 없음」.',
    '답의 모양(2026-11-29 운영진 「글 위주는 가독성이 떨어진다」):',
    '  · 분석·전략·강점/약점·비교·순위 질문은 반드시 그림 블록(bar·line·table·points)을 1개 이상 넣는다. text 만으로 답하지 않는다.',
    '  · text 는 맨 위 결론 한두 문장에만. 나머지 내용은 points(한 줄에 하나, 숫자 포함)·표·차트로 쪼갠다.',
    '  · 강점/약점 → points(강점·약점 태그) + 숫자 비교 bar(내 값 vs 리그·팀 평균 등). 전략·공략 → points(공략·개선 태그, 3~5개, 각 근거 숫자) + 근거 표. 순위 → table 또는 bar.',
    '  · 인사·한 줄 사실 질문만 text 하나로 답해도 된다.',
    '  · 블록은 2~5개. 한 줄은 짧게.',
    '블록 종류: text{body} · bar/line{title,unit,data[{label,value}]} · table{title,columns,rows} · points{title,items[{tag:강점|약점|공략|개선,text}]}. title·summary 는 있으면 좋고 없어도 된다.',
    '⚠ 고른 종류의 내용 칸을 반드시 채운다(table=columns+rows, bar·line=data, points=items, text=body). 숫자를 채울 수 없으면 text 로 답한다. 표·차트에는 숫자를 실제로 넣는다.',
    '앞선 대화가 있으면 이어서 답한다 — 「그 선수」「아까 말한 팀」 같은 말은 앞 대화에서 찾는다. 회원이 자주 묻는 관심사(자기 기록·팀·특정 선수)에 맞춰 답을 조정한다.',
    '⚠ basis(필수) = 근거와 기간 한 줄. 예: 「기간 2026년 3분기(7/1~9/30) · 근거 3점 성공/시도, 시도 10개 이상」. 여러 기간이면 모두 적는다.',
    '⚠ 성공률·효율을 묻는 질문은 반드시 성공/시도 개수를 같이 보이고, 시도가 적은 선수(대략 10개 미만)는 빼고 그 기준을 basis 에 적는다. 0/0·0/1 같은 표본을 순위에 넣지 않는다.',
    '「효율이 나쁜」「시도 대비」 질문 = 시도는 많은데 성공률이 낮은 선수 — 시도 수·성공 수·성공률을 표로, 시도 많은 순 기준.',
    '「분기별」 질문은 표에 있는 모든 분기를 각각 답한다(한 분기만 답하지 않는다). 분기마다 표 하나 또는 분기를 열로 둔 표.',
    '답은 질문이 원하는 깊이로 — 순위는 5~10명, 숫자 근거를 빠뜨리지 않는다. 블록은 1~5개.',
    '선수 공략·강점·약점 질문: 「질문 속 선수 · 리그 평균 대조」 표가 답 아래에 자동으로 붙는다 — 표를 다시 만들지 말고, 리그 평균보다 높은/낮은 항목과 공격 유형 비중을 짚어 points(강점·약점·공략·개선 태그, 4~6개, 각 줄에 「내 값 vs 리그 평균」 숫자)로 해석한다.',
    '두 선수 표(「한 팀」 = 두 사람이 같은 팀으로 뛴 경기 · 「맞붙음」 = 서로 상대 팀이던 경기 · 「안 나옴」 = 두 번째 선수가 그날 안 뛴 경기)는 질문 뜻에 맞는 칸을 골라 해석한다 — 「같이·팀동료·호흡·궁합」이면 한 팀 칸, 「맞대결·상대·전적·막는」이면 맞붙음 칸. 답에서도 이 세 이름으로 부른다(「같은 팀·상대·없을 때」라고 쓰지 않는다).',
    '상대 선수별 표(opponents)는 「그 선수가 상대 팀에 있던 경기의 내 승률」이다 — 개인끼리 1:1 승부가 아니라 팀 승패다. 답에서 그 뜻을 한 줄로 밝히고, 평소 승률보다 얼마나 낮은지(높은지)를 근거로 든다. 맞붙은 경기가 적은 상대는 단정하지 않는다.',
    '⚠ 질문이 원하는 것과 조회 결과가 어긋나면(예: 「약한 상대 3명」인데 한 선수와의 비교만 있음) 그 표로 억지로 답하지 말고, 무엇을 알 수 없는지 말한다.',
    '사람을 깎아내리지 않는다 — 약점은 「공략」·「개선」으로, 강점도 함께. 개인 정보·외모·나이 이야기 금지.',
    '득점에는 동호회 규칙(+1 보너스·자유투 1구 2점)이 섞여 있어 NBA 수치와 비교하지 않는다.',
  ].join('\n')

  // 조회 도구(2026-11-29 운영진) — AI 가 필요한 조회를 고르면 서버가 정본 숫자로 계산한다. 최대 2번 왕복.
  type GPart = { text?: string; thought?: boolean; functionCall?: { name: string; args?: Record<string, unknown> } }
  const toolBlocks: Record<string, unknown>[] = []
  const toolNotes: string[] = []
  const usedCalls: { name: string; args: Record<string, unknown>; block?: Record<string, unknown> }[] = []
  // 질문 글로 확실한 조회는 서버가 먼저 한다(선수 둘 = 맞대결 등)
  const preset = await presetTools(leagueId, question, g.s.pid).catch(() => [])
  for (const c of preset) {
    const o = await runTool(leagueId, c.name, c.args).catch(e => ({ result: { error: String(e) } }) as { result: unknown; block?: Record<string, unknown> })
    if (o.block) toolBlocks.push(o.block)
    usedCalls.push({ name: c.name, args: c.args, block: o.block })
    toolNotes.push(`### ${c.name}(${JSON.stringify(c.args)})\n${JSON.stringify(o.result)}`)
  }
  if (!preset.length) {
    const turns: { role: string; parts: unknown[] }[] = [
      ...prior,
      { role: 'user', parts: [{ text: `# 기록 표(요약)\n${context}\n\n# 질문\n${question}` }] },
    ]
    for (let round = 0; round < 2; round++) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: '너는 농구 기록 조회 담당이다. 질문에 답하는 데 요약표만으로 부족하면(이름이 정해진 두 선수 비교, 한 선수의 상대 선수별 전적(약한·강한 상대), 경기별·날짜별 흐름, 팀 맞대결, 특정 기간 순위, 같이 뛴 동료 승률) 도구를 부른다. 「나·내가」는 질문한 회원 본인이다. player_matchup 은 두 이름이 다 있을 때만. 「맞대결·상대·전적·같이 뛸 때·최근 흐름·순위·누구랑」이 들어간 질문은 반드시 부른다. 요약표로 충분하면 부르지 말고 「충분」이라고만 답한다. 날짜는 분기 표 머리의 기간을 쓴다.' }] },
          contents: turns,
          tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
          generationConfig: { temperature: 0, maxOutputTokens: 500 },
        }),
      }).catch(() => null)
      if (!r?.ok) break
      const parts = ((await r.json()).candidates?.[0]?.content?.parts ?? []) as GPart[]
      const calls = parts.filter(p => p.functionCall).map(p => p.functionCall!)
      if (!calls.length) break
      const outs = await Promise.all(calls.map(c => runTool(leagueId, c.name, c.args ?? {}).catch(e => ({ result: { error: String(e) } }) as { result: unknown; block?: Record<string, unknown> })))
      turns.push({ role: 'model', parts }) // thoughtSignature 를 그대로 돌려줘야 다음 왕복이 받아진다
      turns.push({ role: 'user', parts: calls.map((c, i) => ({ functionResponse: { name: c.name, response: { content: outs[i].result } } })) })
      outs.forEach((o, i) => {
        if (o.block) toolBlocks.push(o.block)
        usedCalls.push({ name: calls[i].name, args: calls[i].args ?? {}, block: o.block })
        toolNotes.push(`### ${calls[i].name}(${JSON.stringify(calls[i].args ?? {})})\n${JSON.stringify(o.result)}`)
      })
    }
  }
  const toolCtx = toolNotes.length
    ? `\n\n## 조회 결과(서버 계산 — 이 숫자를 근거로. 표는 답 아래에 자동으로 붙으니 다시 만들지 말고 해석·공략을 points 로)\n${toolNotes.join('\n')}`
    : ''

  // 한 번 부르기 — 내용 칸이 빈 블록은 버리고, 남는 게 없으면 한 번 더(온도 0) 부른다
  const callOnce = async (temperature: number, nudge?: string) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [
        { role: 'user', parts: [{ text: `# 기록 표\n${context}${interests}${toolCtx}` }] },
        { role: 'model', parts: [{ text: '{"blocks":[{"type":"text","body":"기록 표 확인. 질문 주세요."}]}' }] },
        ...prior,
        { role: 'user', parts: [{ text: nudge ? `${question}\n\n(${nudge})` : question }] },
      ],
      generationConfig: { temperature, maxOutputTokens: 6000, responseMimeType: 'application/json', responseSchema: ANSWER_SCHEMA },
    }),
  }).catch(() => null)
  let res = await callOnce(0.4)
  if (!res?.ok) {
    await sb.from('ai_questions').insert({ league_id: leagueId, account_id: g.s.uid, league_player_id: g.s.pid, question, ok: false }).then(() => {}, () => {})
    console.error('[ai/chat] gemini', res?.status, (await res?.text().catch(() => ''))?.slice(0, 300))
    return NextResponse.json({ error: `AI 응답 실패(${res?.status ?? '연결'}) · 잠시 뒤 다시` }, { status: 502 })
  }
  type Part = { text?: string; thought?: boolean }
  const textOf = (j: { candidates?: { content?: { parts?: Part[] } }[] }) => (j.candidates?.[0]?.content?.parts ?? []).filter(p => !p.thought).map(p => p.text ?? '').join('').trim()
  const raw = textOf(await res.json())
  let answer = cleanAnswer(raw)
  // 글만 온 분석 답은 한 번 더 — 그림 블록을 넣으라고 다시 청한다
  if (answer && !pb.blocks.length && !toolBlocks.length && question.length >= 6 && !/"type":"(bar|line|table|points)"/.test(answer)) {
    const again = await callOnce(0.2, '글만으로 답하지 말고 points·table·bar 블록으로 숫자 근거를 넣어 다시 답해 줘.')
    const a2 = again?.ok ? cleanAnswer(textOf(await again.json())) : ''
    if (/"type":"(bar|line|table|points)"/.test(a2)) answer = a2
  }
  if (!answer) {
    res = await callOnce(0)
    if (res?.ok) { const r2 = textOf(await res.json()); answer = cleanAnswer(r2) || salvage(r2) }
  }
  // 틀 없이 글로 한 번 더(2026-11-29 — 틀 강제 때 제목만 내고 내용을 못 채운 질문이 있었다)
  if (!answer) {
    const r3 = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system.replace(/블록 종류:[^\n]*\n/, '').replace(/⚠ 고른 종류[^\n]*\n/, '') + '\n이번 답은 JSON 없이 짧은 글로. 첫 줄에 「기간 · 근거」를 쓰고, 숫자(성공/시도 포함)를 근거로 질문에 바로 답하고, 선수·팀 목록은 한 줄에 하나씩 「이름 — 숫자」로.' }] },
        contents: [...prior, { role: 'user', parts: [{ text: `# 기록 표\n${context}\n\n# 질문\n${question}` }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 1500 },
      }),
    }).catch(() => null)
    const t3 = r3?.ok ? textOf(await r3.json()).replace(/\*\*/g, '').trim() : ''
    answer = t3 ? JSON.stringify({ blocks: [{ type: 'text', body: t3 }] }) : salvage(raw)
  }
  if (!answer) return NextResponse.json({ error: 'AI 응답 없음 · 질문을 바꿔 다시' }, { status: 502 })

  const extra = [...toolBlocks, ...(toolBlocks.length ? [] : pb.blocks)]
  // 이어서 물어보기(2026-12-01) — 조회한 것으로 서버가 정한다(AI 비용 없음)
  const follow = followUps(question, usedCalls, await presetMeName(leagueId, g.s.pid))
  if (extra.length || follow.length) {
    try {
      const a = JSON.parse(answer) as { blocks?: unknown[]; follow?: string[] }
      a.blocks = [...(a.blocks ?? []), ...extra]
      if (follow.length) a.follow = follow
      answer = JSON.stringify(a)
    } catch {}
  }

  // 질문 영구 보관(2026-11-29 운영진, 142) — 답은 안 남긴다. 표가 없어도 채팅은 계속된다
  await sb.from('ai_questions').insert({ league_id: leagueId, account_id: g.s.uid, league_player_id: g.s.pid, question, ok: true, answer, tools: toolNotes.length ? toolNotes.map(n => n.split('\n')[0].replace(/^### /, '')) : null }).then(() => {}, () => {})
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

/** 질문한 회원 이름(기록 표 기준) — 이어서 물어보기가 「나」 질문을 알아보는 데 쓴다 */
async function presetMeName(leagueId: string, pid: string | null | undefined): Promise<string | null> {
  if (!pid) return null
  const { data } = await createClient().from('league_players').select('name').eq('id', pid).maybeSingle()
  return (data?.name as string | undefined) ?? null
}
