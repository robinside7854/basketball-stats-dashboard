-- 2026-12-03 운영진: 옛 5코드 포지션(PG·SG·SF·PF) 영구 정리 → 가드·포워드·센터(G·F·C)
-- 여러 개면 겹치지 않게 묶는다("PG,SG" → "G"). 리그 선수(league_players)만 — 파란날개 players 는 건드리지 않는다.
update league_players lp set position = sub.np
from (
  select id, string_agg(g, ',' order by ord) as np from (
    select id, g, min(ord) ord from (
      select id, case upper(trim(p)) when 'PG' then 'G' when 'SG' then 'G' when 'SF' then 'F' when 'PF' then 'F' else upper(trim(p)) end g, ord
      from league_players, unnest(string_to_array(position, ',')) with ordinality as t(p, ord)
      where position ~ '(PG|SG|SF|PF)'
    ) a group by id, g
  ) b group by id
) sub
where lp.id = sub.id;
