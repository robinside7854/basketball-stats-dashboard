// AI 분석 질문 단추 (2026-12-01 운영진 — FAQ형 챗봇 조사 ①②③)
//   회원은 단추에 있는 질문을 주로 누른다(첫 3일 회원 질문 9개 중 6개가 예시 단추) → 주제별로 늘린다.
//   한 주제에 4개 이하(추천 질문은 5개 이하가 고르기 쉽다).
//   {p} = 선수 고르기 빈칸 — 누르면 이름 목록이 뜬다.
// 화면·서버가 같이 쓴다(순수 함수만). 질문 글은 서버의 미리 조회 규칙(gameLog presetTools)이 알아듣는 말로 쓴다.

export type TopicQ = string // '{p}' 가 들어 있으면 선수 고르기
export type Topic = { key: string; label: string; qs: TopicQ[] }

export const TOPICS: Topic[] = [
  { key: 'me', label: '나', qs: ['내 강점 살리는 법', '내 약점과 개선점', '요즘 내 흐름'] },
  { key: 'vs', label: '맞대결', qs: ['내가 유독 밀리는 상대', '내가 잘 이기는 상대', '나는 누구랑 같이 뛸 때 잘 이기나', '{p}와 나의 맞대결'] },
  { key: 'stop', label: '상대 공략', qs: ['득점 1위 선수 막는 법', '{p} 막는 법', '{p} 강점과 약점'] },
  { key: 'team', label: '우리 팀', qs: ['우리 팀 약점 3가지', '우리 팀 강점 3가지'] },
]
/** 순위 질문 — 「순위」 주제 단추는 2026-12-05 운영진 결정으로 뺐다(7일 60개 중 2개 · 리더보드와 겹침).
 *  직접 쓴 순위 질문의 「이어서 물어보기」에만 쓴다. 서버 순위 조회(rankStatOf)는 그대로. */
export const RANK_QS = ['이번 분기 득점 순위', '이번 분기 3점 성공률 순위', '이번 분기 리바운드 순위']

/** 첫 화면 큰 카드(2026-12-05 운영진) — 7일 동안 가장 많이 물은 셋. 대화가 없을 땐 주제 단추에서 이 셋을 뺀다 */
export const FEATURED_QS: { q: string; hint: string }[] = [
  { q: '내 강점 살리는 법', hint: '내 기록에서 잘하는 것' },
  { q: '내 약점과 개선점', hint: '리그 평균과 비교' },
  { q: '우리 팀 약점 3가지', hint: '지금 분기 우리 팀' },
]
export const ALL_TOPIC_QS = TOPICS.flatMap(t => t.qs)
export const needsPlayer = (q: TopicQ) => q.includes('{p}')
/** 받침 있으면 「과」, 없으면 「와」 — 「김영준과」·「김로빈과」·「유승원과」·「이대원과」 */
export function withWa(name: string): string {
  const c = name.charCodeAt(name.length - 1)
  const hasFinal = c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0
  return `${name}${hasFinal ? '과' : '와'}`
}
export const fillPlayer = (q: TopicQ, name: string) => q.replace('{p}와', withWa(name)).replace('{p}', name)

/** 끝이 잘린 질문(「김민수와」)·너무 짧은 질문 — 보내기 전에 막는다(하루 한도를 쓰지 않게) */
export function incompleteQuestion(q: string): string | null {
  const t = q.trim()
  if (t.length < 4) return '조금 더 적어 주세요'
  if (/(와|과|랑|이랑|하고|의)$/.test(t)) return '질문이 끝나지 않았어요. 조금 더 적어 주세요'
  return null
}

type Call = { name: string; args: Record<string, unknown>; block?: Record<string, unknown> }

/** 답 아래 「이어서 물어보기」 — 어떤 조회를 했는지로 정한다(AI 가 지어내지 않음 · 비용 0). 최대 3개 */
export function followUps(question: string, calls: Call[], me?: string | null): string[] {
  const q = question.replace(/\s/g, '')
  const out: string[] = []
  const add = (x: string | null | undefined) => {
    if (x && x.replace(/\s/g, '') !== q && !out.includes(x) && out.length < 3) out.push(x)
  }
  const thisQuarter = /이번분기|지금분기/.test(q)
  const firstRow = (c: Call) => {
    const rows = c.block?.rows as string[][] | undefined
    return rows?.[0]?.[0]
  }
  for (const c of calls) {
    const player = c.args.player as string | undefined
    const mine = !!me && player === me
    if (c.name === 'opponents') {
      const top = firstRow(c)
      if (mine) {
        add(c.args.order === 'strong' ? '내가 유독 밀리는 상대' : '내가 잘 이기는 상대')
        if (top) add(`${withWa(top)} 나의 맞대결`)
      } else if (player) add(`${player} 강점과 약점`)
      if (!thisQuarter) add(mine ? (c.args.order === 'strong' ? '이번 분기 내가 잘 이기는 상대' : '이번 분기 내가 유독 밀리는 상대') : null)
    } else if (c.name === 'player_matchup') {
      const other = c.args.other as string | undefined
      if (mine && other) { add(`${other} 막는 법`); add('내가 유독 밀리는 상대') }
      else if (other) add(`${other} 강점과 약점`)
    } else if (c.name === 'duo') {
      add(mine ? '내가 유독 밀리는 상대' : null); add(mine ? '요즘 내 흐름' : null)
    } else if (c.name === 'rankings') {
      // 순위 → 같은 주제의 다른 순위 (2026-12-01)
      for (const x of RANK_QS) add(x)
    } else if (c.name === 'player_game_log') {
      add(mine ? '내 약점과 개선점' : null); add(mine ? '내 강점 살리는 법' : null)
    }
  }
  if (!calls.length) {
    // 조회 없이 답한 질문 — 단추 질문일 때만 같은 주제의 다른 질문으로 잇는다(자유 질문엔 붙이지 않는다)
    const topic = TOPICS.find(t => t.qs.some(x => !needsPlayer(x) && x.replace(/\s/g, '') === q))
    for (const x of topic?.qs ?? []) if (!needsPlayer(x)) add(x)
    if (topic?.key === 'me') add('내가 유독 밀리는 상대')
  }
  return out
}
