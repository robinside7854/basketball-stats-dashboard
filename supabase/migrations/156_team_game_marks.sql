-- 2026-12-19 사용자: 파란날개(팀 트리)도 하이라이트에서 「숏폼에 담기」로 숏폼 후보 장면을 모은다.
-- 리그의 league_game_marks 와 같은 모양 — 한 장면 = 기록(game_events) 하나. 팀 PIN 편집 모드에서만 쓴다.
CREATE TABLE IF NOT EXISTS team_game_marks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  game_id uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  game_event_id uuid NOT NULL REFERENCES game_events(id) ON DELETE CASCADE,
  quarter int,
  video_timestamp double precision,
  youtube_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS team_game_marks_event_uniq ON team_game_marks(game_event_id);
CREATE INDEX IF NOT EXISTS team_game_marks_team_idx ON team_game_marks(team_id, created_at);
-- 서버(service role)만 읽고 쓴다 — 정책 없음 = anon 차단
ALTER TABLE team_game_marks ENABLE ROW LEVEL SECURITY;
