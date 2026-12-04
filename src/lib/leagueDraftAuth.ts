// 드래프트 단장 코드 검증 — 기존 leaguePinAuth 패턴 모방
//
// 단장은 어드민이 발급한 코드를 보유한다.
// 코드는 X-Draft-Code 헤더로 전달되며, bcrypt 해시와 비교된다.
// 인증 성공 시 league_draft_codes.last_used_at 이 갱신된다.

import bcrypt from 'bcryptjs'
import { timingSafeEqual } from 'node:crypto'
import { createClient } from '@/lib/supabase/admin'

const BCRYPT_ROUNDS = 12

/**
 * 코드 맞춰보기 — 평문(plain_code)이 저장돼 있으면 그걸로 바로 비교하고(상수시간), 없을 때만 bcrypt.
 * (2026-11-10 리뷰) 채팅이 2.5초마다 코드를 확인하는데, 요청마다 활성 코드 전부를 bcrypt(1개 약 0.2초)로
 * 비교해 서버 시간을 크게 썼다. plain_code 는 어드민 화면이 코드를 다시 보여 주려고 이미 저장하고 있다.
 */
async function codeMatches(plain: string, row: { code_hash: string; plain_code?: string | null }): Promise<boolean> {
  if (row.plain_code) {
    const a = Buffer.from(plain), b = Buffer.from(row.plain_code)
    return a.length === b.length && timingSafeEqual(a, b)
  }
  return bcrypt.compare(plain, row.code_hash)
}

export interface DraftCodeVerifyResult {
  valid: boolean
  codeId?: string
  teamId?: string
  label?: string
  role?: 'manager' | 'supervisor'
  /** 총무 코드의 주인(선수 id) — 운영진 겸 팀장 판정용 */
  playerId?: string | null
}

/**
 * 헤더 X-Draft-Code 의 평문 코드를 추출해 (quarter_id, team_id) 조합의
 * 활성 코드와 일치하는지 검증한다.
 *
 * 일치하면 last_used_at 을 갱신하고 codeId·teamId·label 을 반환.
 * 헤더가 없거나 코드가 틀리면 valid=false.
 */
export async function verifyDraftCode(
  req: Request,
  leagueId: string,
  quarterId: string,
  teamId: string,
): Promise<DraftCodeVerifyResult> {
  const plain = req.headers.get('X-Draft-Code')?.trim()
  if (!plain) return { valid: false }

  const supabase = createClient()
  const { data: rows } = await supabase
    .from('league_draft_codes')
    .select('id, code_hash, plain_code, label, team_id, role')
    .eq('league_id', leagueId)
    .eq('quarter_id', quarterId)
    .eq('team_id', teamId)
    .eq('role', 'manager')
    .eq('is_active', true)
    .limit(1)

  const row = (rows ?? [])[0] as { id: string; code_hash: string; plain_code?: string | null; label: string; team_id: string; role: 'manager' | 'supervisor' } | undefined
  const ok = row ? await codeMatches(plain, row) : false
  if (!row || !ok) {
    // 총무 코드로 팀 몫을 하는 두 경우:
    //  ① 혼자 테스트(2026-12-03 운영진) — 그 분기 세션이 **모두 테스트 세션**이면 모든 팀의 픽·연장·준비를 받는다.
    //  ② 운영진 겸 팀장(2026-12-04 점검) — 운영진은 /me 에서 총무 코드만 받으므로, 실전에서 자기 팀(그 분기 팀장)의
    //     준비·지명을 못 했다. 총무 코드 주인이 이 팀의 그 분기 팀장이면 그 팀 몫으로 받는다. 다른 팀은 여전히 막힌다.
    const sup = await verifySupervisorCode(req, leagueId, quarterId)
    if (!sup.valid) return { valid: false }
    const { data: drs } = await supabase.from('league_drafts').select('is_test').eq('league_id', leagueId).eq('quarter_id', quarterId)
    const list = (drs ?? []) as { is_test?: boolean | null }[]
    const allTest = list.length > 0 && list.every(r => !!r.is_test)
    if (!allTest) {
      if (!sup.playerId) return { valid: false }
      const { data: ld } = await supabase.from('league_team_quarter_leaders')
        .select('team_id').eq('quarter_id', quarterId).eq('team_id', teamId).eq('leader_player_id', sup.playerId).limit(1)
      if (!(ld ?? []).length) return { valid: false }
    }
    return { valid: true, codeId: sup.codeId, teamId, label: sup.label, role: 'manager' }
  }

  // 마지막 사용 시각 갱신 (비차단 — await 으로 처리하지만 빠름)
  await supabase
    .from('league_draft_codes')
    .update({ last_used_at: new Date().toISOString() })
    .eq('id', row.id)

  return { valid: true, codeId: row.id, teamId: row.team_id, label: row.label, role: row.role }
}

/**
 * X-Draft-Code 헤더가 해당 분기의 감독관(supervisor) 코드 중 어느 하나라도
 * 일치하는지 검증. 분기당 감독관 코드는 무제한 발급 가능 — 부총무 등 복수
 * 권한 부여 시 사용. (이전엔 .limit(1) 로 한 명만 인증됐음)
 */
export async function verifySupervisorCode(
  req: Request,
  leagueId: string,
  quarterId: string,
): Promise<DraftCodeVerifyResult> {
  const plain = req.headers.get('X-Draft-Code')?.trim()
  if (!plain) return { valid: false }

  const supabase = createClient()
  const { data: rows } = await supabase
    .from('league_draft_codes')
    .select('id, code_hash, plain_code, label, league_player_id')
    .eq('league_id', leagueId)
    .eq('quarter_id', quarterId)
    .eq('role', 'supervisor')
    .eq('is_active', true)

  for (const row of (rows ?? []) as { id: string; code_hash: string; plain_code?: string | null; label: string; league_player_id?: string | null }[]) {
    if (await codeMatches(plain, row)) {
      await supabase
        .from('league_draft_codes')
        .update({ last_used_at: new Date().toISOString() })
        .eq('id', row.id)
      return { valid: true, codeId: row.id, label: row.label, role: 'supervisor', playerId: row.league_player_id ?? null }
    }
  }
  return { valid: false }
}

/**
 * 평문 코드를 bcrypt 로 해시.
 * 어드민이 새 코드를 발급할 때만 호출.
 */
export async function hashDraftCode(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_ROUNDS)
}

/**
 * 단장 인증 없이 단순히 league_draft_codes 에서 평문이 어떤 팀에 매칭되는지 찾는다.
 * 단장이 처음 코드 입력 시 "어떤 팀의 단장인지" 알려주기 위해 사용.
 *
 * @returns 매칭되면 { codeId, teamId, label }, 못 찾으면 null
 */
export async function lookupDraftCode(
  leagueId: string,
  quarterId: string,
  plain: string,
): Promise<{ codeId: string; teamId: string | null; label: string; role: 'manager' | 'supervisor' } | null> {
  if (!plain) return null
  const supabase = createClient()
  const { data: rows } = await supabase
    .from('league_draft_codes')
    .select('id, code_hash, plain_code, label, team_id, role')
    .eq('league_id', leagueId)
    .eq('quarter_id', quarterId)
    .eq('is_active', true)

  for (const row of (rows ?? []) as { id: string; code_hash: string; plain_code?: string | null; label: string; team_id: string | null; role: 'manager' | 'supervisor' }[]) {
    if (await codeMatches(plain, row)) {
      return { codeId: row.id, teamId: row.team_id, label: row.label, role: row.role ?? 'manager' }
    }
  }
  return null
}
