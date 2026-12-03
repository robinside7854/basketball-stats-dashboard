-- 2026-12-03 운영진: 사회자 목소리는 세션을 만들 때 어드민이 정한다(진행 중엔 못 바꿈)
alter table league_drafts add column if not exists voice_on boolean not null default false;
