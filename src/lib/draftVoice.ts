'use client'
// 드래프트 사회자 목소리 (2026-12-03 운영진) — 박현욱 님 목소리를 AI(Qwen3 TTS)로 합성한 wav.
//
// 파일: public/draft-voice/<id>.wav (목록 정본 docs/draft-voice/lines.json)
//   고정 멘트(welcome·lottery_open·lottery_go·lottery_done·draft_start·round_1~5·clock_10·pick_made·auto_pick·draft_end)
//   팀 「OO 팀은,」 = team_<team_id> · 선수 「OOO 선수를 지명했습니다!」 = player_<league_player_id>
// 기본은 **꺼짐**(이 기기 localStorage) — 여러 기기가 같이 틀면 소리가 겹친다. 빔·스피커 한 대에서만 켠다.
// 파일이 없으면(새 선수 등) 그 조각만 건너뛴다.

const KEY = 'draft_voice_on'
let on: boolean | null = null
const queue: string[] = []
let playing: HTMLAudioElement | null = null

export function isVoiceOn(): boolean {
  if (on === null) {
    try { on = localStorage.getItem(KEY) === '1' } catch { on = false }
  }
  return on
}

export function setVoiceOn(v: boolean) {
  on = v
  try { localStorage.setItem(KEY, v ? '1' : '0') } catch { /* ignore */ }
  if (!v) stopVoice()
}

export function stopVoice() {
  queue.length = 0
  if (playing) { try { playing.pause() } catch { /* ignore */ } playing = null }
}

function next() {
  if (playing) return
  const id = queue.shift()
  if (!id) return
  const a = new Audio(`/draft-voice/${id}.wav`)
  playing = a
  const done = () => { if (playing === a) { playing = null; next() } }
  // 선수 녹음이 없으면(새로 들어온 선수) 이름 대신 「지명했습니다!」
  const failed = () => { if (playing === a) { playing = null; if (id.startsWith('player_')) queue.unshift('pick_made'); next() } }
  a.onended = done
  a.onerror = failed
  a.play().catch(failed)
}

/** 조각들을 차례로 말한다. 밀린 게 많으면(3개 넘게) 오래된 것은 버린다 — 늦은 안내는 헷갈린다. */
export function say(...ids: (string | null | undefined)[]) {
  if (!isVoiceOn()) return
  for (const id of ids) if (id) queue.push(id)
  while (queue.length > 3) queue.shift()
  next()
}

/** 몇 초 뒤에 말하기 — 1라운드 공개 연출은 이름을 늦게 보여 준다(이름을 먼저 말하면 김이 샌다) */
export function sayLater(ms: number, ...ids: (string | null | undefined)[]) {
  if (!isVoiceOn()) return
  window.setTimeout(() => say(...ids), ms)
}

/** 팀 멘트는 그 팀 이름으로 녹음돼 있다 — 화면의 팀 이름이 녹음과 다르면(분기마다 이름이 바뀐다) 말하지 않는다 */
export const RECORDED_TEAM_NAMES: Record<string, string> = {
  '0f739dff-4298-4c6a-b36c-646557634b9e': '챗지피지기',
  '75140c73-204c-47ee-9930-c69d56b20186': '락다운',
  'b31ea3b1-c422-4cff-a188-4bb5587d7470': '빅현욱',
}
export function teamClip(teamId: string, shownName: string | null | undefined): string | null {
  return RECORDED_TEAM_NAMES[teamId] && RECORDED_TEAM_NAMES[teamId] === shownName ? `team_${teamId}` : null
}
