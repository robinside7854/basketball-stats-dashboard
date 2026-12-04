-- 추첨 두 번째 시작(2026-12-04 운영진): 커튼·총무 안내 뒤 총무가 한 번 더 눌러야 추첨이 돈다.
ALTER TABLE league_drafts
  ADD COLUMN IF NOT EXISTS draw_started_at TIMESTAMPTZ;
COMMENT ON COLUMN league_drafts.draw_started_at IS '추첨 본편 시작 시각 — 총무가 안내 뒤 두 번째 「추첨 시작」을 누른 순간. NULL 이면 안내 끝에서 대기';
