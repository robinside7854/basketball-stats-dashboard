// 동호회 운영 설정 값 검사 — CEO 콘솔·동호회 설정이 같이 쓴다(2026-12-15).
import type { ClubSettings } from './features'
import { cleanBoxCols } from '@/lib/boxscore/columns'

export function cleanSettings(raw: unknown): Partial<ClubSettings> | string {
  if (!raw || typeof raw !== 'object') return '운영 설정 형식이 맞지 않아요'
  const r = raw as Record<string, unknown>
  const out: Partial<ClubSettings> = {}
  if ('game_weekday' in r) { const n = Number(r.game_weekday); if (!Number.isInteger(n) || n < 0 || n > 6) return '경기 요일이 맞지 않아요'; out.game_weekday = n }
  if ('capacity' in r) { if (r.capacity === null || r.capacity === '') out.capacity = null; else { const n = Number(r.capacity); if (!Number.isInteger(n) || n < 2 || n > 200) return '정원은 2~200 사이로'; out.capacity = n } }
  if ('team_count' in r) { const n = Number(r.team_count); if (!Number.isInteger(n) || n < 2 || n > 12) return '팀 수는 2~12 사이로'; out.team_count = n }
  if ('rotation' in r) { if (r.rotation !== 'winner_stays' && r.rotation !== 'none') return '대진 방식이 맞지 않아요'; out.rotation = r.rotation }
  if ('record_fouls' in r) out.record_fouls = r.record_fouls === true
  if ('ft_mode' in r) { if (r.ft_mode !== 'one_shot_2' && r.ft_mode !== 'standard') return '자유투 방식이 맞지 않아요'; out.ft_mode = r.ft_mode }
  if ('tov_kind_prompt' in r) out.tov_kind_prompt = r.tov_kind_prompt === true
  if ('starter_rule' in r) { if (r.starter_rule !== 'exact5' && r.starter_rule !== 'up_to_5') return '선발 인원 규칙이 맞지 않아요'; out.starter_rule = r.starter_rule }
  if ('boxscore_cols' in r) out.boxscore_cols = r.boxscore_cols === null ? null : cleanBoxCols(r.boxscore_cols)
  if ('roster_mode' in r) {
    const ok = ['quarter_draft', 'monthly_regular', 'fixed']
    if (!Array.isArray(r.roster_mode) || r.roster_mode.some(v => !ok.includes(String(v)))) return '소속 방식이 맞지 않아요'
    out.roster_mode = r.roster_mode as ClubSettings['roster_mode']
  }
  if ('bank_reserved_words' in r) {
    if (!Array.isArray(r.bank_reserved_words)) return '입금자명 금지어 형식이 맞지 않아요'
    out.bank_reserved_words = r.bank_reserved_words.map(v => String(v).trim()).filter(v => v.length >= 2).slice(0, 10)
  }
  if ('instagram_url' in r) {
    const v = String(r.instagram_url ?? '').trim()
    if (!v) out.instagram_url = null
    else if (/^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._]{1,30}\/?$/.test(v)) out.instagram_url = v
    else return '인스타그램 주소는 https://www.instagram.com/아이디/ 모양이어야 해요'
  }
  return out
}
