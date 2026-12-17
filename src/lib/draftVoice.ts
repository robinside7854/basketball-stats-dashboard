'use client'
// 드래프트 사회자 목소리 (2026-12-03 운영진) — 박현욱 님 목소리를 AI(Qwen3 TTS)로 합성한 wav.
//
// 파일: public/draft-voice/<id>.wav (목록 정본 docs/draft-voice/lines.json)
//   고정 멘트(welcome·lottery_open·lottery_go·lottery_done·draft_start·round_1~5·clock_10·pick_made·auto_pick·draft_end)
//   팀 「OO 팀은,」 = team_<team_id> · 선수 「OOO 선수를 지명했습니다!」 = player_<league_player_id>
// 기본은 **꺼짐**(이 기기 localStorage) — 여러 기기가 같이 틀면 소리가 겹친다. 빔·스피커 한 대에서만 켠다.
// 파일이 없으면(새 선수 등) 그 조각만 건너뛴다.

import { duckBgm } from './draftSound'
import { isMuted } from './draftSounds'
const KEY = 'draft_voice_on'
let on: boolean | null = null
const queue: string[] = []
let playing: HTMLAudioElement | null = null
// 말하는 중인지 — 나레이션 중엔 추첨 단추를 잠근다(2026-12-06 운영진 「누르면 음성이 밀린다」)
const speakSubs = new Set<() => void>()
let speakingNow = false
function emitSpeaking() {
  const v = !!playing || queue.length > 0
  if (v === speakingNow) return
  speakingNow = v
  for (const f of speakSubs) { try { f() } catch { /* ignore */ } }
}
export function isSpeaking() { return speakingNow }
export function subscribeSpeaking(f: () => void) { speakSubs.add(f); return () => { speakSubs.delete(f) } }
// 폰 브라우저는 「누른 순간」에 처음 재생한 소리 칸만 나중에도 재생을 허락한다(아이폰은 특히).
// 그래서 켜기 단추를 누를 때 이 칸 하나를 열어 두고, 이후 모든 조각을 이 칸으로 튼다(2026-12-03 — 폰에서 하나도 안 났다).
let shared: HTMLAudioElement | null = null
let turn = 0
let onFail: ((id: string) => void) | null = null
export function onVoiceFail(cb: ((id: string) => void) | null) { onFail = cb }
/** 새로고침 뒤(켜 둔 상태)에는 첫 터치 때 소리 없이 칸을 열어 둔다 */
// 소리 없이 여는 중이면 다음 조각은 그게 끝난 뒤에 튼다 — 안 그러면 음소거된 채 재생되거나 여는 쪽이 멈춰 버린다
let priming: Promise<void> | null = null
/** 소리 칸이 이미 열렸나(이 탭에서 한 번 눌렀나) */
export function voiceReady() { return !!shared }
export function primeVoice() {
  if (typeof window === 'undefined' || shared) return
  const a = new Audio('/draft-voice/pick_made.wav')
  a.muted = true
  shared = a
  priming = a.play().then(() => { a.pause(); a.muted = false; a.currentTime = 0 }).catch(() => { a.muted = false }).finally(() => { priming = null })
}
/** 켜기 단추를 누른 그 순간(사용자 손짓 안)에 불러야 한다 */
export function unlockVoice(firstId = 'welcome') {
  if (typeof window === 'undefined') return
  if (!shared) shared = new Audio()
  shared.preload = 'auto'
  queue.length = 0
  playing = null
  queue.push(firstId)
  next()
}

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
  duckBgm(false)
  queue.length = 0
  if (playing) { try { playing.pause() } catch { /* ignore */ } playing = null }
  emitSpeaking()
}

let unduckTimer: number | undefined
function next() {
  if (playing) return
  if (priming) { void priming.then(() => next()); return }
  const id = queue.shift()
  // 말이 끝나도 배경음악은 잠깐(0.9초) 기다렸다 되돌린다 — 곧바로 다음 멘트가 오면 음악이 들쭉날쭉했다(2026-12-17)
  if (!id) { window.clearTimeout(unduckTimer); unduckTimer = window.setTimeout(() => { if (!playing && !queue.length) duckBgm(false) }, 900); emitSpeaking(); return }
  window.clearTimeout(unduckTimer)
  duckBgm(true)
  const a = shared ?? new Audio()
  // 같은 소리 칸을 돌려 쓰므로 「이 조각의 차례」인지는 번호로 가린다(지난 조각의 늦은 실패 알림이 다음 조각을 끊지 않게)
  const my = ++turn
  a.src = blobs.get(id) ?? `/draft-voice/${id}.wav`
  playing = a
  const done = () => { if (turn === my && playing === a) { playing = null; next() } }
  // 선수 녹음이 없으면(새로 들어온 선수) 이름 대신 「지명했습니다!」
  const failed = (err?: unknown) => {
    if (turn !== my || playing !== a) return
    playing = null
    // 재생 자체를 막힌 경우(NotAllowedError)는 알린다 — 파일 없음(새 선수)은 조용히 대체
    const name = (err as { name?: string } | undefined)?.name
    if (name === 'AbortError') { if (!queue.length) duckBgm(false); emitSpeaking(); return }
    if (name === 'NotAllowedError') { onFail?.(id); queue.length = 0; duckBgm(false); emitSpeaking(); return }
    if (id.startsWith('player_')) queue.unshift('pick_made')
    // 그 팀 타임아웃 녹음이 아직 없으면 팀 이름 없는 문장으로
    if (id.startsWith('timeout_')) queue.unshift('timeout')
    next()
  }
  a.onended = done
  a.onerror = () => failed()
  a.play().catch(failed)
  // 소리가 멈춰 끝 알림이 안 오면 단추가 영영 잠긴다 — 가장 긴 멘트(약 9초)의 두 배쯤에서 다음으로
  window.setTimeout(() => { if (turn === my && playing === a) { try { a.pause() } catch { /* ignore */ } playing = null; next() } }, 20_000)
  emitSpeaking()
}

/** 조각들을 차례로 말한다. 밀린 게 많으면(3개 넘게) 오래된 것은 버린다 — 늦은 안내는 헷갈린다. */
// 미리 받아 두기(2026-12-03 운영진 「팀·선수 사이 간격」) — 다음 조각을 그 자리에서 받느라 생기던 틈을 없앤다.
// 받은 파일은 메모리 주소(blob)로 들고 있다가 바로 꽂는다. 없는 파일(새 선수)은 404 라 저장하지 않는다.
const blobs = new Map<string, string>()
const fetching = new Set<string>()
function prefetch(ids: (string | null | undefined)[]) {
  if (typeof window === 'undefined') return
  for (const id of ids) {
    if (!id || blobs.has(id) || fetching.has(id)) continue
    fetching.add(id)
    fetch(`/draft-voice/${id}.wav`).then(r => (r.ok ? r.blob() : null)).then(b => { if (b && !blobs.has(id)) blobs.set(id, URL.createObjectURL(b)) }).catch(() => {}).finally(() => fetching.delete(id))
  }
}

/** 드래프트 시작 때 남은 선수·팀 녹음을 한꺼번에 받아 둔다(목소리가 켜진 기기만) */
export function prefetchVoice(ids: string[]) { if (isVoiceOn()) prefetch(ids) }

export function say(...ids: (string | null | undefined)[]) {
  // 화면 위 소리 끄기를 누른 기기는 목소리도 끈다(2026-12-04 점검 — 끄기를 눌러도 사회자가 말했다)
  if (!isVoiceOn() || isMuted()) return
  prefetch(ids)
  for (const id of ids) if (id) queue.push(id)
  while (queue.length > 5) queue.shift()
  next()
}

/** 몇 초 뒤에 말하기 — 1라운드 공개 연출은 이름을 늦게 보여 준다(이름을 먼저 말하면 김이 샌다) */
export function sayLater(ms: number, ...ids: (string | null | undefined)[]) {
  if (!isVoiceOn() || isMuted()) return
  prefetch(ids)
  window.setTimeout(() => say(...ids), ms)
}

/** 팀 멘트는 그 팀 「이름」으로 녹음돼 있다 — 분기마다 이름이 바뀌므로 팀 id 가 아니라 화면 이름으로 고른다.
 *  (2026-12-13) 27.1Q 이름 굿모닝·올스타 추가 — 파일이 아직 없으면 그 조각만 건너뛴다(lines.json 에 문장 있음).
 *  드래프트 화면은 짧은 이름(챗지피)을 쓰므로 짧은 이름도 같은 녹음에 잇는다. */
export const TEAM_NAME_CLIPS: Record<string, string> = {
  챗지피지기: 'team_0f739dff-4298-4c6a-b36c-646557634b9e',
  챗지피: 'team_0f739dff-4298-4c6a-b36c-646557634b9e',
  락다운: 'team_75140c73-204c-47ee-9930-c69d56b20186',
  빅현욱: 'team_b31ea3b1-c422-4cff-a188-4bb5587d7470',
  굿모닝: 'team_goodmorning',
  올스타: 'team_allstar',
  // 27.1Q 실제 팀 이름(2026-12-14 운영진) — 녹음은 사용자 PC 에서 박현욱 님 목소리로 합성해 넣는다
  훕모닝: 'team_hoopmorning',
  스마일: 'team_smile',
  낭만불패: 'team_nangmanbulpae',
}
export function teamClip(_teamId: string, shownName: string | null | undefined): string | null {
  return (shownName && TEAM_NAME_CLIPS[shownName.normalize('NFC').trim()]) || null
}

/** 타임아웃(+15초) 방송(2026-12-14 운영진) — 「OO팀이 타임아웃을 신청했습니다. 15초 추가 시간이 부여됩니다.」
 *  팀마다 한 문장 통째 녹음(조각을 이으면 「팀은,」 녹음이라 말이 어색하다). 그 팀 녹음이 없으면 팀 이름 없는 문장(timeout). */
export const TIMEOUT_CLIPS: Record<string, string> = {
  훕모닝: 'timeout_hoopmorning',
  스마일: 'timeout_smile',
  낭만불패: 'timeout_nangmanbulpae',
}
export function timeoutClips(shownName: string | null | undefined): string[] {
  const own = shownName ? TIMEOUT_CLIPS[shownName.normalize('NFC').trim()] : undefined
  return own ? [own] : ['timeout']
}
