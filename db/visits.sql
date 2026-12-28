-- visits 표 보존 기간(#16)과 인덱스(#21). 운영 DB에 소유자 계정으로 한 번 실행한다. 여러 번 실행해도 된다.

-- 90일이 지난 방문 기록만 지우는 함수. 기간을 인자로 받지 않아 추적 계정이 다른 행을 지울 수 없다.
create or replace function purge_visits() returns void
language sql security definer set search_path = pg_catalog, public as $$
  delete from public.visits where at < now() - interval '90 days';
$$;
revoke all on function purge_visits() from public;
grant execute on function purge_visits() to kl_tracker;

-- 재방문 계산용. at 인덱스(visits_at_idx)는 이미 있다.
create index if not exists visits_vid_at_idx on public.visits (vid, at);
