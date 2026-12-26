// POST /api/admin/clubs/player — 선수 개인 프로필 만들기 (2026-12-26)
//   동호회와 별개로 엘리트 선수 한 명의 대회 기록을 쌓는 묶음. 구조는 기존 그대로:
//   동호회 한 줄(teams) + 대회 묶음(leagues.mode='tournament') + 우리 팀 한 개 + 선수 + (선택) 등번호 동료.
//   다른 점은 teams.settings.solo_player_id 하나 — 홈이 선수 프로필로, 경기 최종 점수는 손으로.
//   { player_name, team_name, org_slug, number?, position?, height_cm?, birth6?, teammate_numbers?, make_account? }
//   늘 비공개로 만든다(미성년 선수 — 보호자 동의 뒤 로그인한 사람만 본다).
import { NextResponse } from 'next/server'
import { randomInt } from 'node:crypto'
import { createClient } from '@/lib/supabase/admin'
import { requireCeoSession } from '@/lib/auth/ceo'
import { birthFromYymmdd } from '@/lib/auth/loginId'
import { hashPassword } from '@/lib/auth/password'
import { logAudit } from '@/lib/audit'
import type { ClubFeatures, ClubSettings } from '@/lib/club/features'

const SLUG_RE = /^[a-z][a-z0-9-]{1,29}$/
const RESERVED = new Set(['admin', 'api', 'league', 'guide', 'youth', 'senior', 'login', 'new', 'draft', 'r'])

const SOLO_FEATURES: ClubFeatures = {
  wallet: false, rsvp: false, draft: false, youtube: true, tournament: true,
  uniform_photos: false, bank_auto: false, monthly_roster: false, team_stats: false, awards: false,
}

export async function POST(req: Request) {
  if (!await requireCeoSession()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const b = await req.json().catch(() => null) as Record<string, unknown> | null
  if (!b) return NextResponse.json({ error: '요청이 올바르지 않아요' }, { status: 400 })

  const str = (v: unknown, max: number) => typeof v === 'string' ? v.normalize('NFC').trim().slice(0, max) : ''
  const playerName = str(b.player_name, 20)
  const teamName = str(b.team_name, 20)
  const orgSlug = str(b.org_slug, 30).toLowerCase()
  const position = str(b.position, 4).toUpperCase() || null
  const birth6 = str(b.birth6, 6)
  const numOrNull = (v: unknown, lo: number, hi: number) => {
    if (v === null || v === undefined || v === '') return null
    const n = Number(v)
    return Number.isInteger(n) && n >= lo && n <= hi ? n : NaN
  }
  const number = numOrNull(b.number, 0, 99)
  const height = numOrNull(b.height_cm, 80, 230)
  // 동료는 이름 없이 등번호만(다른 미성년 선수의 이름을 쌓지 않는다)
  const mates = Array.from(new Set(
    String(b.teammate_numbers ?? '').split(/[^0-9]+/).filter(Boolean).map(Number)
      .filter(n => Number.isInteger(n) && n >= 0 && n <= 99 && n !== number),
  )).slice(0, 20)

  const errors: string[] = []
  if (!playerName) errors.push('선수 이름을 넣어 주세요')
  if (!teamName) errors.push('소속 팀 이름을 넣어 주세요')
  if (!SLUG_RE.test(orgSlug) || RESERVED.has(orgSlug)) errors.push('주소는 영문 소문자로 시작하고 영문·숫자·하이픈 2~30자예요')
  if (Number.isNaN(number)) errors.push('등번호는 0~99예요')
  if (Number.isNaN(height)) errors.push('키는 80~230 사이로')
  if (position && !['G', 'F', 'C'].includes(position)) errors.push('포지션은 G·F·C 중 하나예요')
  const birth = birth6 ? birthFromYymmdd(birth6) : null
  if (birth6 && !birth) errors.push('생년월일 6자리가 날짜가 아니에요')
  const makeAccount = b.make_account === true
  if (makeAccount && !birth) errors.push('로그인 계정을 만들려면 생년월일 6자리가 필요해요')
  if (errors.length) return NextResponse.json({ error: errors.join(' · ') }, { status: 400 })

  const sb = createClient()
  const { data: dup } = await sb.from('teams').select('id').eq('org_slug', orgSlug).limit(1)
  if (dup?.length) return NextResponse.json({ error: `이미 쓰는 주소예요 — ${orgSlug}` }, { status: 409 })

  const created: { team?: string; league?: string } = {}
  const fail = async (msg: string) => {
    if (created.league) {
      await sb.from('league_user_accounts').delete().eq('league_id', created.league)
      await sb.from('league_players').delete().eq('league_id', created.league)
      await sb.from('league_teams').delete().eq('league_id', created.league)
      await sb.from('leagues').delete().eq('id', created.league)
    }
    if (created.team) await sb.from('teams').delete().eq('id', created.team)
    return NextResponse.json({ error: msg }, { status: 500 })
  }

  const settings: Partial<ClubSettings> = {
    capacity: null, team_count: 2, rotation: 'none', roster_mode: ['fixed'], bank_reserved_words: [],
    // 정식 대회 규칙 — 자유투 1구 1점 · 선발은 기록할 사람만(1~5명)
    ft_mode: 'standard', starter_rule: 'up_to_5', tov_kind_prompt: true,
  }
  const { data: team, error: tErr } = await sb.from('teams').insert({
    org_slug: orgSlug, sub_slug: 'main', name: playerName, is_active: true, is_public: false,
    edit_pin: String(randomInt(1000, 10000)), settings, features: SOLO_FEATURES,
  }).select('id').single()
  if (tErr || !team) return fail('프로필을 만들지 못했어요')
  created.team = team.id

  const kst = new Date(Date.now() + 9 * 3600_000)
  const { data: league, error: lErr } = await sb.from('leagues').insert({
    team_id: team.id, org_slug: orgSlug, slug: 'profile', name: `${playerName} 대회 기록`,
    season_year: kst.getUTCFullYear(), start_date: kst.toISOString().slice(0, 10), mode: 'tournament',
    games_per_round: 1, status: 'active',
  }).select('id, rules').single()
  if (lErr || !league) return fail('대회 묶음을 만들지 못했어요')
  created.league = league.id
  // +1 보너스 없음(동호회 자체 규칙) — 기본 규칙에 값이 들어 있어도 0 으로 둔다
  const rules = (league.rules ?? null) as { plus_one_bonus?: { amount?: number; applies_to?: string[] } } | null
  if (rules?.plus_one_bonus && rules.plus_one_bonus.amount !== 0) {
    await sb.from('leagues').update({ rules: { ...rules, plus_one_bonus: { ...rules.plus_one_bonus, amount: 0 } } }).eq('id', league.id)
  }

  const { error: ltErr } = await sb.from('league_teams').insert({ league_id: league.id, name: teamName, is_external: false })
  if (ltErr) return fail('소속 팀을 만들지 못했어요')

  const { data: ps, error: pErr } = await sb.from('league_players').insert([
    { league_id: league.id, team_id: team.id, name: playerName, number, position, height_cm: height, birth_date: birth },
    ...mates.map(n => ({ league_id: league.id, team_id: team.id, name: `${n}번`, number: n, position: null, height_cm: null, birth_date: null })),
  ]).select('id, name')
  const me = (ps ?? []).find(p => p.name === playerName)
  if (pErr || !me) return fail('선수를 넣지 못했어요')

  const { error: sErr } = await sb.from('teams').update({ settings: { ...settings, solo_player_id: me.id } }).eq('id', team.id)
  if (sErr) return fail('프로필 설정을 저장하지 못했어요')

  if (makeAccount && birth) {
    const { error: aErr } = await sb.from('league_user_accounts').insert({
      league_id: league.id, team_id: team.id, league_player_id: me.id, login_id: playerName,
      password_hash: hashPassword(birth6), status: 'approved', role: 'member',
      approved_at: new Date().toISOString(), approved_by: 'CEO(선수 프로필 만들기)',
    })
    if (aErr) return fail('로그인 계정을 만들지 못했어요')
  }

  await logAudit({ req, action: 'club.create', targetTable: 'teams', targetId: team.id, leagueId: league.id,
    detail: { template: 'player', teammates: mates.length, account: makeAccount } })

  return NextResponse.json({ team_id: team.id, league_id: league.id, path: `/league/${orgSlug}/profile`, account: makeAccount }, { status: 201 })
}
