-- 2픽부터도 총무가 버튼을 눌러야 추첨이 돈다(2026-12-06 운영진).
-- 누른 시각을 차례로 쌓는다 — [0] = 2픽 추첨을 누른 때, [1] = 3픽 …
ALTER TABLE league_drafts
  ADD COLUMN IF NOT EXISTS draw_next_at TIMESTAMPTZ[] NOT NULL DEFAULT '{}';
COMMENT ON COLUMN league_drafts.draw_next_at IS '2픽부터 총무가 「N픽 추첨」을 누른 시각들 — 비어 있으면 1픽 뒤에서 대기';
