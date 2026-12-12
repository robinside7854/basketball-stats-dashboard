-- 2026-12-12 운영진: 스틸 턴오버 종류에 dribble(드리블) 추가.
ALTER TABLE league_game_events DROP CONSTRAINT IF EXISTS league_game_events_tov_kind_check;
ALTER TABLE league_game_events ADD CONSTRAINT league_game_events_tov_kind_check
  CHECK (tov_kind IS NULL OR tov_kind IN ('pass','catch','dribble','violation','offensive_foul'));
