-- 선수 별명(2026-12-03 운영진) — 명단 편집 「선수 별명」에서 적고 드래프트 픽 카드에 쓴다
alter table league_players add column if not exists nickname text;
