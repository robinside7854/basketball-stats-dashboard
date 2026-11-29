-- 143 · AI 질문 보관에 답·조회 도구도 남긴다 (2026-11-29 운영진 「당분간 질문과 답을 같이 모아 품질 개선에」)
-- 지우지 않는 보관 표(ai_questions)라 화면용 기록(ai_chat_history, 최근 10개)과 별개로 계속 쌓인다.
alter table ai_questions add column if not exists answer text;
alter table ai_questions add column if not exists tools jsonb;
