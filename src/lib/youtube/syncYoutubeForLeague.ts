// YouTube 자동 매핑 로직 — 리그의 채널 핸들 + 날짜 → 그날 경기에 영상 붙이기
//
// 사용처 — **수동 하나뿐** (2026-10-11 운영진 결정: 영상 연동은 수동으로 한다)
//   POST /api/leagues/[leagueId]/youtube-sync — 기록 화면의 「YouTube 연동」 버튼
//   ~~주간 cron · 경기 시작 훅 · 일정 탭 일괄 연동~~ 은 삭제했다. 번호형은 영상이 비어 있는 경기만 채운다.
//
// 제목 규칙이 두 가지다 (2026-09-07, 2026-09-19 갱신)
//   ┌ 쿼터형 `260905 지피티vs빅현욱 1Q` → **대진 + 쿼터**. 경기 1행 + league_game_videos 로 붙는다.
//   └ 옛 번호형 `260919 경기3`          → 그날 3번 슬롯의 대표 영상 한 칸.
//     번호형은 10/10 부터 날짜가 8자리다 — `20261010 경기 1` (운영진: "한동안 이 방식").
//     날짜 6자리·8자리 모두 읽고 모두 검색한다(searchByDate.ts).
//
//   **어느 쪽도 폐기되지 않았다.** 업로더의 습관이 날마다 다르다 — 9/5 는 쿼터형이었고
//   9/19 는 다시 번호형(`260919 경기1` ~ `경기9`)이었다. 그래서 규칙은 **날짜마다** 고른다:
//     titleRule 'auto'(기본) = 그날 영상에 쿼터형이 하나라도 있으면 쿼터형, 아니면 번호형
//     titleRule 'legacy'     = 번호형으로 강제 (제목이 섞인 날의 탈출구)
//     titleRule 'quarter'    = 쿼터형으로 강제
//   ⚠ 한 날짜 안에서 두 규칙을 **동시에** 적용하지는 않는다. 섞으면 같은 영상이 대표와 쿼터에
//     이중으로 붙어 화면마다 다른 것이 재생된다. 고르되, 고르지 않은 쪽 영상이 몇 개였는지는
//     ruleCounts 로 알려서 화면이 "다른 규칙으로 다시 연동" 을 권할 수 있게 한다.
//
// ⚠ (2026-10-10 갱신) 번호형에서 칸이 모자라면 **그 날짜의 친선 여부를 상속해** 칸을 늘린다(mapLegacyVideos).
//   쿼터형 경로는 여전히 슬롯을 만들지 않는다. 아래는 원래 이유 —
// ⚠ 이 함수는 **슬롯(경기 행)을 새로 만들지 않는다.** 영상 때문에 슬롯을 만들면 is_exhibition
//   기본값 false 로 들어가 친선 날짜에 정규전 슬롯이 끼고, 거기 기록한 게 순위·개인 스탯에
//   섞인다(2026-08-22 실제 사고). 빈 슬롯이 이미 있으면 그 칸을 **쓰기만** 한다.
//
// 주의: YOUTUBE_API_KEY 쿼터 절약을 위해 caller 가 스킵 조건(youtube_channel 유무·오늘 게임 유무)을 미리 필터링해야 한다.

import { featureOnForLeague } from '@/lib/club/settings'
import type { SupabaseClient } from '@supabase/supabase-js'
import { parseQuarterTitle, parseSlotTitle, normalizeName, type QuarterTitle } from './videoTitle'
import { searchChannelVideosByDate } from './searchByDate'
import { loadTeamNameIndex, type TeamNameIndex } from './teamNameIndex'
import { pickRepresentative } from './gameVideo'

const YT_API = 'https://www.googleapis.com/youtube/v3'

/** 제목 해석 규칙. 'auto' 는 그날 영상을 보고 고른다. */
export type TitleRule = 'auto' | 'quarter' | 'legacy'

/** 그날 영상 중 각 규칙으로 **읽히는** 제목의 수. 어느 규칙을 쓸지 고른 근거이자, 화면이
 *  "다른 규칙으로 다시 연동" 을 권할지 판단하는 값이다. */
export interface RuleCounts {
  quarter: number
  legacy: number
}

export type SyncOutcome =
  | {
      ok: true
      mapped: number
      totalVideos: number
      channelId: string
      details: SyncDetail[]
      mode: 'quarter' | 'legacy'
      dryRun?: boolean
      /** 못 붙인 영상 수. **0 이 아니면 절반만 붙은 것이다** — 호출부는 이것을 반드시 보여줘야 한다. */
      skipped: number
      /** 못 붙인 이유(중복 제거). 운영자가 할 조치가 여기에 들어 있다. */
      skippedReasons: string[]
      ruleCounts: RuleCounts
      /** 이 날짜에 **몇 칸이 모자라서** 못 붙였는가. 0 보다 크면 화면이 칸 추가를 권한다.
       *  영상 때문에 슬롯을 만들지 않는다는 규칙(2026-08-22 사고)은 그대로다 — 만드는 것은
       *  사람이 누르는 「+ 추가」 뿐이고, 여기서는 **몇 칸이 필요한지 알려 주기만** 한다. */
      needSlots: number
    }
  | {
      ok: false
      reason: string
      channelId?: string
      searchedVideos?: number
      foundTitles?: string[]
      ruleCounts?: RuleCounts
      needSlots?: number
    }

/**
 * 못 붙인 영상 집계.
 *
 * ⚠ 이 함수가 있는 이유 (2026-09-17)
 *   9/12 영상 9개 중 3개만 붙었는데 화면에는 `3개 경기 YouTube 연동 완료` 라는 **성공 토스트**만
 *   떴다. 나머지 6개는 업로더가 팀 표기를 바꿔(`락다운`→`굿모닝`, `지피티`→`챗지피`) 이름을
 *   못 찾은 것이었고, 그 사유는 details 안에만 남아 아무도 보지 않았다. 사람이 재생목록을
 *   눈으로 세어 보고서야 드러났다 — 에러가 없으니 검사도 통과한다.
 *   **부분 성공은 성공이 아니다.** mapped 만 보고 성공을 말하지 않는다.
 */
function summarizeSkipped(details: SyncDetail[]): { skipped: number; skippedReasons: string[] } {
  const bad = details.filter(d => d.action.startsWith('skipped:') || d.action.startsWith('err:'))
  const reasons = [...new Set(bad.map(d => d.action.replace(/^(skipped|err):/, '')))]
  return { skipped: bad.length, skippedReasons: reasons }
}

export interface SyncDetail {
  title: string
  url: string
  /** 'updated' | 'created' | 'assigned-teams' | 'skipped:이유' | 'err:메시지' (dry-run 이면 'dry:' 접두) */
  action: string
  /** 옛 번호형에서 읽은 경기 번호 */
  gameNum?: number
  slotNum?: number | null
  quarter?: number | null
}

interface VideoItem {
  videoId: string
  title: string
  url: string
  publishedAt: string
}

interface GameRow {
  id: string
  slot_num: number | null
  home_team_id: string | null
  away_team_id: string | null
  is_started: boolean | null
  quarter_id: string | null
}

// 채널 핸들(@xxx), 채널 URL(youtube.com/@xxx), 채널 ID(UCxxx) 모두 처리
export async function getChannelId(
  input: string,
  apiKey: string
): Promise<{ id: string | null; debug: string[] }> {
  const debug: string[] = []

  if (/^UC[\w-]{22}$/.test(input.trim())) {
    debug.push(`direct channelId: ${input.trim()}`)
    return { id: input.trim(), debug }
  }

  let handle = input.trim()
  const urlMatch = input.match(/youtube\.com\/(?:channel\/(UC[\w-]{22})|(?:@|c\/)?([\w가-힣.-]+))/)
  if (urlMatch) {
    if (urlMatch[1]) {
      debug.push(`extracted channelId from URL: ${urlMatch[1]}`)
      return { id: urlMatch[1], debug }
    }
    handle = '@' + urlMatch[2].replace(/^@/, '')
  }

  const clean = handle.replace(/^@/, '')

  let res = await fetch(`${YT_API}/channels?part=id&forHandle=${encodeURIComponent('@' + clean)}&key=${apiKey}`)
  let json = await res.json()
  debug.push(`forHandle(@${clean}): ${res.status}, items:${json.items?.length ?? 0}${json.error ? ` err:${json.error.message}` : ''}`)
  if (json.items?.length) return { id: json.items[0].id, debug }

  res = await fetch(`${YT_API}/channels?part=id&forUsername=${encodeURIComponent(clean)}&key=${apiKey}`)
  json = await res.json()
  debug.push(`forUsername(${clean}): ${res.status}, items:${json.items?.length ?? 0}`)
  if (json.items?.length) return { id: json.items[0].id, debug }

  res = await fetch(`${YT_API}/search?part=snippet&type=channel&q=${encodeURIComponent(handle)}&maxResults=5&key=${apiKey}`)
  json = await res.json()
  debug.push(`search(${handle}): ${res.status}, items:${json.items?.length ?? 0}`)
  if (json.items?.length) return { id: json.items[0].snippet.channelId, debug }

  return { id: null, debug }
}

/**
 * 그 날짜로 채널 영상을 찾는다 — 검색 자체는 `searchByDate.ts` 가 한다(목록 라우트와 공용).
 * 날짜 표기 두 가지(`261010` · `20261010`)를 모두 찾는다.
 */
async function searchVideos(channelId: string, dateStr: string, apiKey: string): Promise<{ videos: VideoItem[]; error: string | null }> {
  const { videos, error } = await searchChannelVideosByDate(channelId, dateStr, apiKey)
  return { videos: videos.map(v => ({ videoId: v.videoId, title: v.title, publishedAt: v.publishedAt, url: v.url })), error }
}

/**
 * 지정 리그의 channelHandle + date 조합으로 영상 매핑.
 *
 * @param opts.dryRun true 면 **아무것도 저장하지 않고** 무엇을 하려 했는지만 details 로 돌려준다.
 *                    제목 규칙이 바뀔 때마다 운영 데이터로 먼저 확인하기 위한 통로다.
 * @param opts.titleRule 제목 해석 규칙을 손으로 고른다. 기본 'auto'.
 *                    ⚠ 자동 판정은 **그날 제목이 한 규칙으로만 쓰였다**는 전제 위에 있다.
 *                    섞여 올라온 날(쿼터형 1개 + 번호형 8개)에는 다수가 아니라 쿼터형이 이기므로,
 *                    운영자가 번호형으로 되돌릴 수 있어야 한다.
 */
export async function syncYoutubeForLeague(
  supabase: SupabaseClient,
  leagueId: string,
  channelHandle: string,
  date: string,
  apiKey: string,
  opts: { dryRun?: boolean; titleRule?: TitleRule } = {},
): Promise<SyncOutcome> {
  const dryRun = opts.dryRun === true
  const titleRule: TitleRule = opts.titleRule ?? 'auto'

  // 0. 대회 묶음에서는 돌지 않는다.
  //
  //   대회는 슬롯 번호에 의미가 없고(같은 날 1·2경기가 그냥 등록 순서다), 상대가 외부 팀이라
  //   제목의 팀명을 우리 팀 표에서 찾을 수도 없다. 대회의 연동 경로는 기록 화면의
  //   "목록에서 고르기"(쿼터별 칸) 하나로 못 박는다.
  //   여기서 막는 이유: 수동 버튼·주간 cron·경기 시작 훅 세 경로가 전부 이 함수를 지난다.
  //   호출부마다 조건을 달면 하나를 빠뜨렸을 때 그 경로로만 오배정이 되살아난다.
  const { data: lg, error: lgErr } = await supabase
    .from('leagues')
    .select('mode')
    .eq('id', leagueId)
    .maybeSingle()
  if (lgErr) return { ok: false, reason: `리그 확인 실패: ${lgErr.message}` }
  if (lg?.mode === 'tournament') {
    return {
      ok: false,
      reason: '대회는 영상 자동 매핑을 쓰지 않습니다. 기록 화면에서 경기를 고른 뒤 쿼터별로 "목록에서 고르기"로 연결하세요.',
    }
  }

  if (!(await featureOnForLeague(leagueId, 'youtube'))) return { ok: false, reason: '이 동호회는 영상 연동이 꺼져 있어요' }

  // 1. 채널 ID
  const { id: channelId } = await getChannelId(channelHandle, apiKey)
  if (!channelId) return { ok: false, reason: `채널을 찾을 수 없습니다: ${channelHandle}` }

  // 2. 영상 목록 검색
  const { videos, error: searchError } = await searchVideos(channelId, date, apiKey)
  if (videos.length === 0) {
    return {
      ok: false,
      reason: searchError
        ? `YouTube 검색에 실패했습니다: ${searchError}`
        : `이 날짜(${date})에 올라온 영상을 찾지 못했습니다`,
      channelId, searchedVideos: 0,
    }
  }

  // 3. 제목 해석 — 두 규칙 중 **하나**를 고른다.
  //
  //   'auto' 의 기준은 다수결이 아니라 "쿼터형이 하나라도 있는가" 다. 쿼터형 제목은 대진·쿼터를
  //   명시하므로 오독할 여지가 거의 없는 반면, 번호형은 숫자 하나에 기대고 있어 쿼터 번호를
  //   경기 번호로 읽는 사고(2026-08-22)가 실제로 났다. 확실한 쪽을 택한다.
  //   대신 고르지 않은 쪽이 몇 개였는지를 ruleCounts 로 남겨, 화면이 "번호형으로 다시 연동"을
  //   권할 수 있게 한다.
  const quarterItems: Array<{ video: VideoItem; parsed: QuarterTitle }> = []
  for (const v of videos) {
    const parsed = parseQuarterTitle(v.title)
    if (parsed) quarterItems.push({ video: v, parsed })
  }
  const ruleCounts: RuleCounts = {
    quarter: quarterItems.length,
    legacy: videos.filter(v => parseSlotTitle(v.title) != null).length,
  }

  const useQuarter = titleRule === 'quarter' ? true
    : titleRule === 'legacy' ? false
    : quarterItems.length > 0

  if (useQuarter) {
    if (quarterItems.length === 0) {
      return {
        ok: false,
        reason: `영상 ${videos.length}개 중 '대진 + 쿼터' 제목(\`260919 지피티vs빅현욱 1Q\`)이 하나도 없습니다.`
          + (ruleCounts.legacy > 0 ? ` '경기 번호' 규칙으로는 ${ruleCounts.legacy}개를 읽을 수 있습니다 — 그 규칙으로 다시 연동해 보세요.` : ''),
        channelId,
        searchedVideos: videos.length,
        foundTitles: videos.slice(0, 10).map(v => v.title),
        ruleCounts,
      }
    }
    return mapQuarterVideos(supabase, leagueId, date, channelId, videos, quarterItems, dryRun, ruleCounts)
  }
  return mapLegacyVideos(supabase, leagueId, date, channelId, videos, dryRun, ruleCounts)
}

// ────────────────────────────────────────────────────────────────────────────
// 쿼터형 — `260905 지피티vs빅현욱 1Q`
// ────────────────────────────────────────────────────────────────────────────

const pairKey = (a: string, b: string) => [a, b].sort().join('|')

async function mapQuarterVideos(
  supabase: SupabaseClient,
  leagueId: string,
  date: string,
  channelId: string,
  allVideos: VideoItem[],
  items: Array<{ video: VideoItem; parsed: QuarterTitle }>,
  dryRun: boolean,
  ruleCounts: RuleCounts,
): Promise<SyncOutcome> {
  const details: SyncDetail[] = []
  // 대진은 있는데 붙일 칸이 없어 못 붙인 수. 화면이 「칸 N개 늘리고 다시 연동」을 권하는 근거다.
  let needSlots = 0

  // 3-1. 그날 슬롯
  const { data: gamesRaw, error: gErr } = await supabase
    .from('league_games')
    .select('id, slot_num, home_team_id, away_team_id, is_started, quarter_id')
    .eq('league_id', leagueId)
    .eq('date', date)
    .order('slot_num', { ascending: true })
  if (gErr) return { ok: false, reason: `DB error: ${gErr.message}`, channelId, ruleCounts }

  const games = (gamesRaw ?? []) as GameRow[]
  if (games.length === 0) {
    return {
      ok: false,
      reason: `${date} 에 경기 슬롯이 없습니다. 기록 화면에서 날짜를 먼저 여세요 — 영상 연동은 슬롯을 새로 만들지 않습니다.`,
      channelId,
      searchedVideos: allVideos.length,
      ruleCounts,
    }
  }

  // 3-2. 팀 이름 색인 (분기 팀명 + 별칭 포함)
  const quarterId = games.find(g => g.quarter_id)?.quarter_id ?? (await lookupQuarterId(supabase, leagueId, date))
  const onGameTeamIds = games.flatMap(g => [g.home_team_id, g.away_team_id]).filter((x): x is string => !!x)
  const index = await loadTeamNameIndex(supabase, leagueId, date, quarterId, onGameTeamIds)

  // 3-3. 제목의 팀명 → 팀 id. 못 풀면 그 영상은 버리고 이유를 남긴다.
  type Resolved = { video: VideoItem; quarter: number; teamA: string; teamB: string }
  const resolved: Resolved[] = []
  for (const { video, parsed } of items) {
    const a = index.resolve(parsed.teamA)
    const b = index.resolve(parsed.teamB)
    const bad = [
      a.kind !== 'ok' ? { raw: parsed.teamA, r: a } : null,
      b.kind !== 'ok' ? { raw: parsed.teamB, r: b } : null,
    ].filter(Boolean) as Array<{ raw: string; r: ReturnType<TeamNameIndex['resolve']> }>

    if (bad.length > 0) {
      const msgs = bad.map(({ raw, r }) => {
        if (r.kind === 'ambiguous') return `'${raw}' 는 팀 여러 개와 맞습니다`
        const s = index.suggest(raw)
        return s
          ? `'${raw}' 를 아는 팀이 없습니다 (혹시 ${s.name}? 설정 → 팀 별칭에 등록하세요)`
          : `'${raw}' 를 아는 팀이 없습니다 (설정 → 팀 별칭에 등록하세요)`
      })
      details.push({ title: video.title, url: video.url, quarter: parsed.quarter, action: `skipped:${msgs.join(' / ')}` })
      continue
    }
    resolved.push({
      video, quarter: parsed.quarter,
      teamA: (a as { kind: 'ok'; teamId: string }).teamId,
      teamB: (b as { kind: 'ok'; teamId: string }).teamId,
    })
  }

  // 쿼터형 날짜에 섞여 있는 옛 번호형 제목은 처리하지 않는다 — 이중 배정을 막는다.
  for (const v of allVideos) {
    if (items.some(i => i.video.videoId === v.videoId)) continue
    details.push({
      title: v.title, url: v.url,
      action: 'skipped:쿼터 표기가 없는 제목입니다 (이 날짜는 \'대진 + 쿼터\' 규칙으로 처리했습니다 — '
        + '번호형 제목이면 \'경기 번호\' 규칙으로 다시 연동하세요)',
    })
  }

  // 3-4. 대진별로 묶는다. 업로드가 이른 대진부터 처리해야 빈 슬롯을 경기 순서대로 채운다.
  const groups = new Map<string, { teamA: string; teamB: string; videos: Resolved[]; firstUpload: string }>()
  for (const r of resolved) {
    const key = pairKey(r.teamA, r.teamB)
    const g = groups.get(key)
    if (g) {
      g.videos.push(r)
      if (r.video.publishedAt && r.video.publishedAt < g.firstUpload) g.firstUpload = r.video.publishedAt
    } else {
      groups.set(key, { teamA: r.teamA, teamB: r.teamB, videos: [r], firstUpload: r.video.publishedAt || '9999' })
    }
  }
  const ordered = [...groups.values()].sort((x, y) => x.firstUpload.localeCompare(y.firstUpload))

  // 3-5. 대진 → 슬롯
  const claimed = new Set<string>()
  const touchedGames = new Set<string>()
  let mapped = 0

  for (const group of ordered) {
    const key = pairKey(group.teamA, group.teamB)
    const matches = games.filter(
      g => g.home_team_id && g.away_team_id && pairKey(g.home_team_id, g.away_team_id) === key,
    )

    let target: GameRow | null = null

    if (matches.length === 1) {
      target = matches[0]
    } else if (matches.length > 1) {
      // ⚠ 같은 대진이 하루에 두 번 이상이면 어느 쪽인지 알 수 없다. 승자 잔류 로테이션 시절에는
      //   흔한 일이었다. 추측해서 붙이면 조용히 틀리므로 손으로 고르게 넘긴다.
      const slots = matches.map(m => m.slot_num).join('·')
      for (const r of group.videos) {
        details.push({
          title: r.video.title, url: r.video.url, quarter: r.quarter,
          action: `skipped:같은 대진이 ${matches.length}칸(슬롯 ${slots})에 있어 어디인지 알 수 없습니다 — 목록에서 고르기로 연결하세요`,
        })
      }
      continue
    } else {
      // 팀이 아직 안 정해진 빈 슬롯을 하나 가져다 쓴다 — 이것이 "자동 팀 매핑"이다.
      //   ⚠ 기록이 시작된 경기의 팀은 절대 건드리지 않는다. 팀만 바꾸면
      //     league_game_events.team_id 가 무관한 팀을 가리켜 그 선수들이 박스스코어에서 사라진다
      //     (그 이관은 POST /games/[gameId]/reassign-teams 가 한다).
      const empty = games.find(
        g => !g.home_team_id && !g.away_team_id && !g.is_started && !claimed.has(g.id),
      )
      if (!empty) {
        needSlots++
        for (const r of group.videos) {
          details.push({
            title: r.video.title, url: r.video.url, quarter: r.quarter,
            action: `skipped:${index.displayName(group.teamA)} vs ${index.displayName(group.teamB)} 대진의 슬롯이 없고 비어 있는 슬롯도 없습니다`
              + ` (이 날짜는 ${games.length}칸) — 기록 화면에서 칸을 늘린 뒤 다시 연동하세요`,
          })
        }
        continue
      }
      claimed.add(empty.id)
      if (!dryRun) {
        const { error } = await supabase
          .from('league_games')
          .update({ home_team_id: group.teamA, away_team_id: group.teamB })
          .eq('id', empty.id)
          .eq('league_id', leagueId)
        if (error) {
          details.push({ title: `(팀 배정) 슬롯 ${empty.slot_num}`, url: '', slotNum: empty.slot_num, action: `err:${error.message}` })
          continue
        }
      }
      empty.home_team_id = group.teamA
      empty.away_team_id = group.teamB
      target = empty
      details.push({
        title: `${index.displayName(group.teamA)} vs ${index.displayName(group.teamB)}`,
        url: '',
        slotNum: empty.slot_num,
        action: dryRun ? 'dry:assigned-teams' : 'assigned-teams',
      })
    }

    // 3-6. 쿼터 영상 저장
    const usedQuarters = new Set<number>()
    for (const r of group.videos.sort((a, b) => a.quarter - b.quarter)) {
      if (usedQuarters.has(r.quarter)) {
        details.push({
          title: r.video.title, url: r.video.url, quarter: r.quarter, slotNum: target.slot_num,
          action: `skipped:같은 대진에 ${r.quarter}쿼터 영상이 둘 이상입니다`,
        })
        continue
      }
      usedQuarters.add(r.quarter)

      if (dryRun) {
        details.push({ title: r.video.title, url: r.video.url, quarter: r.quarter, slotNum: target.slot_num, action: 'dry:updated' })
        mapped++
        continue
      }

      const { error } = await supabase
        .from('league_game_videos')
        .upsert({
          league_game_id: target.id,
          quarter: r.quarter,
          youtube_url: r.video.url,
          start_offset: 0,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'league_game_id,quarter' })

      details.push({
        title: r.video.title, url: r.video.url, quarter: r.quarter, slotNum: target.slot_num,
        action: error ? `err:${error.message}` : 'updated',
      })
      if (!error) { mapped++; touchedGames.add(target.id) }
    }
  }

  // 3-7. 대표 영상 재동기화
  //   ⚠ league_games.youtube_url 을 비워 두면 안 된다. 하이라이트 로더 여러 곳이
  //     `.not('youtube_url','is',null)` 로 "영상 있는 경기"를 고르므로, 쿼터 영상만 넣고
  //     이 컬럼을 안 채우면 그 경기가 화면에서 통째로 사라진다.
  if (!dryRun) {
    for (const gameId of touchedGames) {
      const { data: rows, error } = await supabase
        .from('league_game_videos')
        .select('quarter, youtube_url, start_offset')
        .eq('league_game_id', gameId)
      if (error) {
        details.push({ title: '(대표 영상 재설정)', url: '', action: `err:${error.message}` })
        continue
      }
      const rep = pickRepresentative((rows ?? []) as Array<{ quarter: number; youtube_url: string; start_offset: number | null }>)
      if (rep) {
        await supabase
          .from('league_games')
          .update({ youtube_url: rep.url, youtube_start_offset: rep.startOffset })
          .eq('id', gameId)
          .eq('league_id', leagueId)
      }
    }
  }

  if (mapped === 0) {
    return {
      ok: false,
      reason: `영상 ${allVideos.length}개를 찾았지만 붙일 수 있는 것이 없었습니다. `
        + details.filter(d => d.action.startsWith('skipped')).slice(0, 3).map(d => d.action.replace(/^skipped:/, '')).join(' / '),
      channelId,
      searchedVideos: allVideos.length,
      foundTitles: allVideos.slice(0, 10).map(v => v.title),
      ruleCounts,
      needSlots,
    }
  }

  return {
    ok: true, mapped, totalVideos: allVideos.length, channelId, details, mode: 'quarter', dryRun,
    ruleCounts, needSlots,
    ...summarizeSkipped(details),
  }
}

/** 그날 경기에 quarter_id 가 없을 때 날짜로 분기를 찾는다 (분기 팀명 override 를 쓰기 위해). */
async function lookupQuarterId(supabase: SupabaseClient, leagueId: string, date: string): Promise<string | null> {
  const { data } = await supabase
    .from('league_quarters')
    .select('id')
    .eq('league_id', leagueId)
    .eq('kind', 'quarter')
    .lte('start_date', date)
    .gte('end_date', date)
    .limit(1)
    .maybeSingle()
  return data?.id ?? null
}

// ────────────────────────────────────────────────────────────────────────────
// 옛 번호형 — `260801 경기 3` (과거 날짜 재연동용으로 남긴다)
// ────────────────────────────────────────────────────────────────────────────

async function mapLegacyVideos(
  supabase: SupabaseClient,
  leagueId: string,
  date: string,
  channelId: string,
  videos: VideoItem[],
  dryRun: boolean,
  ruleCounts: RuleCounts,
): Promise<SyncOutcome> {
  const details: SyncDetail[] = []
  // quarter 가 있으면 `1경기 4Q` 형(2026-12-15 오농) — 그 번호 칸의 쿼터 영상(league_game_videos)으로 붙인다.
  const matched: Array<{ video: VideoItem; gameNum: number; quarter: number | null; pair: [string, string] | null }> = []
  const seen = new Map<string, VideoItem>()

  // 대진별 번호(`A:B 3경기` · `B:C 3경기`, 2026-12-15 오농) — 같은 번호가 다른 대진에 또 나오면
  //   번호가 「그날 몇 번 칸」이 아니라 「그 대진 안의 몇 번째」다. 그때는 (대진, 번호)마다 칸을 따로 주고
  //   칸 순서는 그 묶음의 가장 이른 업로드 시각으로 정한다(업로더가 경기 순서대로 올린다).
  const preParsed = videos.map(v => ({ v, p: parseSlotTitle(v.title) }))
  const numPairs = new Map<number, Set<string>>()
  for (const { p } of preParsed) {
    if (!p?.pair) continue
    const k = [normalizeName(p.pair[0]), normalizeName(p.pair[1])].sort().join('|')
    const set = numPairs.get(p.gameNum) ?? new Set<string>()
    set.add(k); numPairs.set(p.gameNum, set)
  }
  const pairMode = [...numPairs.values()].some(s => s.size > 1)
  const slotOfKey = new Map<string, number>()
  if (pairMode) {
    const first = new Map<string, { at: string; n: number }>()
    for (const { v, p } of preParsed) {
      if (!p) continue
      const k = `${p.pair ? [normalizeName(p.pair[0]), normalizeName(p.pair[1])].sort().join('|') : '-'}#${p.gameNum}`
      const cur = first.get(k)
      const at = v.publishedAt || '9999'
      if (!cur || at < cur.at) first.set(k, { at, n: p.gameNum })
    }
    ;[...first.entries()].sort((a, b) => a[1].at.localeCompare(b[1].at) || a[1].n - b[1].n)
      .forEach(([k], i) => slotOfKey.set(k, i + 1))
  }

  // ⚠ 못 읽은 제목·중복 번호를 **조용히 버리지 않는다** (2026-09-17 의 교훈).
  //   예전에는 여기서 `continue` 만 하고 끝나 details 에 흔적이 없었다. 그러면 영상 9개 중
  //   3개만 붙어도 화면은 `3개 연동 완료` 라는 성공 토스트만 띄운다 — 나머지 6개가 어디로
  //   갔는지 아무도 모른다. 버리는 이유를 남겨야 부분 성공이 부분 성공으로 보인다.
  for (const v of videos) {
    const parsedSlot = parseSlotTitle(v.title)
    const pair = parsedSlot?.pair ?? null
    const quarter = parsedSlot?.quarter ?? null
    const gameNum = parsedSlot == null ? null
      : pairMode ? slotOfKey.get(`${pair ? [normalizeName(pair[0]), normalizeName(pair[1])].sort().join('|') : '-'}#${parsedSlot.gameNum}`) ?? null
      : parsedSlot.gameNum
    if (gameNum == null) {
      details.push({
        title: v.title, url: v.url,
        action: `skipped:제목에서 경기 번호를 읽지 못했습니다 (\`${date.replace(/-/g, '')} 경기 3\` 형식)`,
      })
      continue
    }
    const key = `${gameNum}:${quarter ?? 0}`
    const dup = seen.get(key)
    if (dup) {
      details.push({
        title: v.title, url: v.url, gameNum, quarter,
        action: `skipped:${gameNum}경기${quarter ? ` ${quarter}쿼터` : ''} 영상이 둘 이상입니다 ('${dup.title}' 을 먼저 붙였습니다) — 목록에서 고르기로 연결하세요`,
      })
      continue
    }
    seen.set(key, v)
    matched.push({ video: v, gameNum, quarter, pair })
  }

  if (matched.length === 0) {
    return {
      ok: false,
      reason: `제목에서 경기 번호나 대진을 읽을 수 있는 영상이 없습니다 (${videos.length}개 검색됨). `
        + `기록 화면에서 슬롯을 고른 뒤 "목록에서 고르기"로 직접 연결하세요.`,
      channelId,
      searchedVideos: videos.length,
      foundTitles: videos.slice(0, 10).map(v => v.title),
      ruleCounts,
    }
  }

  // 칸이 모자라면 **자동으로 늘린다** (2026-10-10, 사용자 요청 — 기본 3칸이라 영상이 3개까지만 붙었다).
  //   종전엔 사람이 「+ 추가」를 눌러야 했다. 2026-08-22 사고(영상이 만든 칸이 정규전으로 들어가
  //   친선 날짜에 섞임)의 원인은 is_exhibition 을 안 넘긴 것이었으므로, 「+ 추가」와 똑같이
  //   **그 날짜의 친선 여부를 상속**해서 만든다. 그 날짜에 칸이 하나도 없으면 상속할 근거가 없으니
  //   만들지 않는다(기록 화면에서 날짜를 열면 칸이 먼저 생긴다).
  if (!dryRun) {
    const { data: cur } = await supabase
      .from('league_games')
      .select('slot_num, is_exhibition')
      .eq('league_id', leagueId)
      .eq('date', date)
    const rows = (cur ?? []) as { slot_num: number | null; is_exhibition: boolean | null }[]
    if (rows.length > 0) {
      const have = new Set(rows.map(r => r.slot_num))
      const isExhibition = rows.some(r => r.is_exhibition === true)
      const missing = [...new Set(matched.map(m => m.gameNum))].filter(n => !have.has(n)).sort((a, b) => a - b)
      if (missing.length > 0) {
        const { error: insErr } = await supabase.from('league_games').insert(missing.map(n => ({
          league_id: leagueId, date, slot_num: n, round_num: n,
          home_score: 0, away_score: 0, is_complete: false, is_started: false,
          is_exhibition: isExhibition,
        })))
        // 23505 = 동시에 같은 번호가 생긴 경우 — 이미 있으니 그대로 진행한다
        if (insErr && insErr.code !== '23505') {
          details.push({ title: '(칸 자동 추가)', url: '', action: `err:${insErr.message}` })
        } else if (!insErr) {
          details.push({ title: `(칸 자동 추가) ${missing.join('·')}경기`, url: '', action: 'slots-added' })
        }
      }
    }
  }

  const { data: existingGames, error: gErr } = await supabase
    .from('league_games')
    .select('id, slot_num, youtube_url')
    .eq('league_id', leagueId)
    .eq('date', date)
    .order('id', { ascending: true })
  if (gErr) return { ok: false, reason: `DB error: ${gErr.message}`, channelId, ruleCounts }

  const slotToId = new Map<number, string>()
  const slotUrl = new Map<number, string | null>()
  for (const g of (existingGames ?? []) as { id: string; slot_num: number; youtube_url: string | null }[]) {
    if (!slotToId.has(g.slot_num)) { slotToId.set(g.slot_num, g.id); slotUrl.set(g.slot_num, g.youtube_url) }
  }
  const slotCount = slotToId.size
  const maxSlot = Math.max(0, ...slotToId.keys())

  // 제목의 대진(`A:B`)이 이 리그 팀 이름과 그대로 맞으면 팀이 빈 · 기록 전 칸에 채운다(오농 = 팀 A·B·C).
  //   ⚠ 팀이 이미 있거나 기록이 시작된 칸은 건드리지 않는다(이벤트 team_id 와 어긋남 — 이관은 reassign-teams).
  if (!dryRun && matched.some(m => m.pair)) {
    const { data: lts } = await supabase.from('league_teams').select('id, name').eq('league_id', leagueId).is('exhibition_date', null)
    const byName = new Map(((lts ?? []) as Array<{ id: string; name: string }>).map(t => [normalizeName(t.name), t.id]))
    const { data: gs } = await supabase.from('league_games').select('id, slot_num, home_team_id, away_team_id, is_started').eq('league_id', leagueId).eq('date', date)
    const done = new Set<number>()
    for (const m of matched) {
      if (!m.pair || done.has(m.gameNum)) continue
      done.add(m.gameNum)
      const g = ((gs ?? []) as Array<{ id: string; slot_num: number; home_team_id: string | null; away_team_id: string | null; is_started: boolean | null }>).find(x => x.slot_num === m.gameNum)
      const home = byName.get(normalizeName(m.pair[0])); const away = byName.get(normalizeName(m.pair[1]))
      if (!g || !home || !away || g.is_started || g.home_team_id || g.away_team_id) continue
      const { error } = await supabase.from('league_games').update({ home_team_id: home, away_team_id: away }).eq('id', g.id)
      if (!error) details.push({ title: `(팀 채움) ${m.gameNum}경기 ${m.pair[0]}:${m.pair[1]}`, url: '', action: 'assigned-teams' })
    }
  }

  const touchedGames = new Set<string>()
  for (const { video, gameNum, quarter } of matched) {
    if (!slotToId.has(gameNum)) {
      // 위 자동 추가가 실패했거나(dry-run 포함) 그 날짜에 칸이 하나도 없던 경우만 여기로 온다.
      //   **몇 번 칸이 없는지**를 남겨 사람이 「+ 추가」로 늘릴 수 있게 한다.
      details.push({
        title: video.title, url: video.url, gameNum,
        action: `skipped:${gameNum}경기 슬롯이 없습니다 (이 날짜는 ${slotCount}칸) — 기록 화면에서 칸을 늘린 뒤 다시 연동하세요`,
      })
      continue
    }
    // ⚠ 이미 영상이 붙은 경기는 덮어쓰지 않는다 (2026-10-11, 영상 수동 연동 전환).
    //   운영진이 목록에서 직접 고른 영상을 번호대로 다시 덮어쓰던 문제가 있었다.
    //   바꾸려면 기록 화면에서 그 경기의 영상을 지우고 다시 붙인다.
    // 쿼터 영상(`1경기 4Q`) — 그 칸의 그 쿼터에 이미 영상이 있으면 그대로 둔다
    if (quarter != null) {
      const gameId = slotToId.get(gameNum)!
      const { data: had } = await supabase
        .from('league_game_videos').select('youtube_url')
        .eq('league_game_id', gameId).eq('quarter', quarter).maybeSingle()
      const hadUrl = (had as { youtube_url?: string } | null)?.youtube_url
      if (hadUrl) {
        details.push({ title: video.title, url: video.url, gameNum, slotNum: gameNum, quarter, action: hadUrl === video.url ? 'kept:이미 연결됨' : 'kept:이미 다른 영상이 붙어 있어 그대로 뒀습니다' })
        continue
      }
      if (dryRun) {
        details.push({ title: video.title, url: video.url, gameNum, slotNum: gameNum, quarter, action: 'dry:updated' })
        continue
      }
      const { error } = await supabase.from('league_game_videos').upsert({
        league_game_id: gameId, quarter, youtube_url: video.url, start_offset: 0, updated_at: new Date().toISOString(),
      }, { onConflict: 'league_game_id,quarter' })
      details.push({ title: video.title, url: video.url, gameNum, slotNum: gameNum, quarter, action: error ? `err:${error.message}` : 'updated' })
      if (!error) touchedGames.add(gameId)
      continue
    }
    const existingUrl = slotUrl.get(gameNum)
    if (existingUrl) {
      details.push({
        title: video.title, url: video.url, gameNum, slotNum: gameNum,
        action: existingUrl === video.url ? 'kept:이미 연결됨' : 'kept:이미 다른 영상이 붙어 있어 그대로 뒀습니다',
      })
      continue
    }
    if (dryRun) {
      details.push({ title: video.title, url: video.url, gameNum, slotNum: gameNum, action: 'dry:updated' })
      continue
    }
    const { error } = await supabase
      .from('league_games')
      .update({ youtube_url: video.url })
      .eq('league_id', leagueId)
      .eq('date', date)
      .eq('slot_num', gameNum)
    details.push({ title: video.title, url: video.url, gameNum, slotNum: gameNum, action: error ? `err:${error.message}` : 'updated' })
  }

  // 쿼터 영상을 붙인 칸은 대표 영상(league_games.youtube_url)을 가장 이른 쿼터로 맞춘다 — 비워 두면 하이라이트에서 그 경기가 사라진다
  for (const gameId of touchedGames) {
    const { data: rows } = await supabase
      .from('league_game_videos').select('quarter, youtube_url, start_offset').eq('league_game_id', gameId)
    const rep = pickRepresentative((rows ?? []) as Array<{ quarter: number; youtube_url: string; start_offset: number | null }>)
    if (rep) {
      await supabase.from('league_games')
        .update({ youtube_url: rep.url, youtube_start_offset: rep.startOffset })
        .eq('id', gameId).eq('league_id', leagueId)
    }
  }

  // 「+ 추가」는 max(slot_num)+1 로 뒤에 붙이므로, 필요한 칸 수는 "가장 큰 경기 번호 - 지금 마지막 번호".
  //   중간 번호가 비어 있는 경우(슬롯을 지운 날)는 추가로 메워지지 않는다 — 그 건은 details 에
  //   번호가 그대로 남아 있으니 사람이 보고 판단한다.
  const maxGameNum = Math.max(...matched.map(m => m.gameNum))
  const needSlots = Math.max(0, maxGameNum - maxSlot)

  const mapped = details.filter(d => !d.action.startsWith('err') && !d.action.startsWith('skipped') && !d.action.startsWith('kept') && d.action !== 'slots-added').length
  return {
    ok: true, mapped, totalVideos: videos.length, channelId, details, mode: 'legacy', dryRun,
    ruleCounts, needSlots,
    ...summarizeSkipped(details),
  }
}
