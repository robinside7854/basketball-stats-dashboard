-- 2026-12-09 운영진: 턴오버 종류.
--   스틸로 생긴 턴오버 = pass(패스) · catch(캐치) / 혼자 낸 턴오버(턴오버 버튼) = violation(바이얼레이션) · offensive_foul(공격자 파울).
ALTER TABLE league_game_events ADD COLUMN IF NOT EXISTS tov_kind text
  CHECK (tov_kind IS NULL OR tov_kind IN ('pass','catch','violation','offensive_foul'));
ALTER TABLE league_game_events_archive ADD COLUMN IF NOT EXISTS tov_kind text;
