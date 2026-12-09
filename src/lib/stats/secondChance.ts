// 세컨드 찬스 득점 판정 — 정본 (2026-12-09 운영진 요청 · 선수 카드 플레이스타일).
//
// 정의: **공격 리바운드 뒤, 공격권이 넘어가기 전에 같은 팀이 넣은 점수** — 야투·앤드원·자유투 모두(NBA 와 같다).
//   · 공격권이 넘어간 것으로 보는 때 = 상대 팀 기록이 하나라도 나옴 · 우리 팀 수비 리바운드·스틸(그 사이 상대가 공을 가졌다).
//   · 우리 팀이 야투를 넣으면 그 공격은 끝난다 — 그 뒤로는 같은 공격의 앤드원·자유투만 센다.
//   · 시간 한도 24초(영상 시각, 공격 제한 시간). 실측(2026-12-09 미라클 정규전): 공격 리바운드 뒤 같은 팀 다음 득점까지
//     가운데 값 3초 · 90% 가 14초 안.
//   · 같은 경기 · 같은 쿼터 안에서만 비교(쿼터마다 영상이 따로). 영상 시각이 없는 기록은 판정하지 않는다.
// 점수는 이 함수가 매기지 않는다 — 호출부가 scorePoints + isPlusOneFor 로 센 점수를 세컨드 찬스 몫으로도 더한다.
// ⚠ 판정식을 화면·라우트에서 다시 쓰지 말 것. 이 함수 하나만 쓴다(속공 fastBreak.ts 와 같은 방식).
import { isScoreTrigger, type FastBreakEvent } from './fastBreak'

export const SECOND_CHANCE_WINDOW_SEC = 24

/** 세컨드 찬스 득점인 기록 id 모음 */
export function secondChanceIds(events: readonly FastBreakEvent[], windowSec = SECOND_CHANCE_WINDOW_SEC): Set<string> {
  const groups = new Map<string, FastBreakEvent[]>()
  for (const e of events) {
    if (typeof e.video_timestamp !== 'number') continue
    if (e.type === 'sub_in' || e.type === 'sub_out') continue
    const k = `${e.league_game_id}|${e.quarter ?? ''}`
    const arr = groups.get(k)
    if (arr) arr.push(e)
    else groups.set(k, [e])
  }
  const out = new Set<string>()
  for (const list of groups.values()) {
    // 같은 초면 공격 리바운드를 먼저 본다(잡자마자 넣은 장면)
    list.sort((a, b) => (a.video_timestamp! - b.video_timestamp!) || (Number(b.type === 'oreb') - Number(a.type === 'oreb')))
    // team → { 리바운드 시각, 이미 야투를 넣었나 }
    const open = new Map<string, { t: number; madeFg: boolean }>()
    for (const e of list) {
      const t = e.video_timestamp!
      const team = e.team_id
      if (!team) continue
      for (const other of [...open.keys()]) if (other !== team) open.delete(other)
      if (e.type === 'oreb') { open.set(team, { t, madeFg: false }); continue }
      if (e.type === 'dreb' || e.type === 'steal') { open.delete(team); continue }
      const o = open.get(team)
      if (!o) continue
      if (t - o.t > windowSec) { open.delete(team); continue }
      if (!isScoreTrigger(e.type, e.result)) continue
      const isFg = e.type.startsWith('shot_')
      if (isFg && o.madeFg) { open.delete(team); continue }   // 넣고 난 뒤의 새 야투 = 다른 공격
      out.add(String(e.id))
      if (isFg) o.madeFg = true
    }
  }
  return out
}
