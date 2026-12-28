// 화면에 필요한 데이터를 Neon에서 읽는 쿼리. 날짜는 문자열로, id는 텍스트로 꺼낸다.
export const Q = {
  // 화면의 기준일: 이동이나 출처가 마지막으로 바뀐 날(한국 시간). 수집이 멈추면 이 날짜도 멈춘다.
  updated: `select to_char(greatest((select max(updated_at) from transfers), (select max(retrieved_at) from sources)) at time zone 'Asia/Seoul','YYYY-MM-DD') as d`,
  meta: `select key, value from site_meta`,
  window: `select season, kind::text as kind, to_char(opens_on,'YYYY-MM-DD') as opens, to_char(closes_on,'YYYY-MM-DD') as closes from transfer_windows order by season desc, id desc limit 1`,
  // 감독: 가장 최근 공식 선임(이적 기록)이 있으면 그 이름, 없으면 구단 표의 manager_ko.
  // 수집 계정이 구단 표를 못 고쳐도 공식 선임이 들어가면 바로 화면에 보이게 한다 (#10, #12).
  // 리그: 현재 이적시장 시즌까지의 구단별 최신 시즌 값. 새 시즌 행이 아직 없으면 지난 시즌 값을 쓴다.
  clubs: `select c.id, c.short_ko, c.name_ko, c.color, coalesce(mp.name_ko, c.manager_ko) as manager_ko, cs.league::text as league
    from clubs c left join lateral (select league from club_seasons where club_id=c.id
      and season <= (select max(season) from transfer_windows) order by season desc limit 1) cs on true
    left join v_current_managers vm on vm.club_id=c.id left join people mp on mp.id=vm.person_id
    order by c.sort_order nulls last, c.id`,
  moves: `select t.id::text as id, t.person_id::text as pid, p.name_ko as p, t.role::text as role, t.type::text as type, t.status::text as status,
      t.from_club_id as fi, coalesce(fc.short_ko, t.from_raw) as f, t.to_club_id as ti, coalesce(tc.short_ko, t.to_raw) as "to",
      to_char(t.announced_on,'YYYY-MM-DD') as d, t.contract_until as u, t.note, p.position_detail as det,
      (select s.id::text from transfer_sources ts join sources s on s.id=ts.source_id
         where ts.transfer_id=t.id and s.kind <> 'wiki' order by s.published_at desc nulls last, s.id limit 1) as src
    from transfers t join people p on p.id=t.person_id
    left join clubs fc on fc.id=t.from_club_id left join clubs tc on tc.id=t.to_club_id
    where t.status <> 'cancelled'
    order by t.announced_on desc nulls last, t.created_at, t.id`,
  sources: `select id::text as id, publisher, title, url, to_char(published_at at time zone 'Asia/Seoul','YYYY-MM-DD') as d from sources where kind <> 'wiki' order by id`,
  people: `select id::text as id, name_ko, role::text as role, to_char(birth_date,'YYYY-MM-DD') as b, nationality, position_group::text as pos,
      position_detail as det, height_cm as h, ext_ids->>'profile' as src, career_stale
    from people where birth_date is not null order by name_ko`,
  career: `select person_id::text as pid, club_raw, start_year, end_year from career_entries order by person_id, sort_order, id`,
  photos: `select person_id::text as pid, url, license, author, file_page from v_photos_public order by person_id, id`,
  videos: `select person_id::text as pid, channel, title, url, to_char(published_at,'YYYY-MM-DD') as d from videos order by person_id, published_at desc nulls last, id`,
  reporters: `select id, name, full_name, channel_url, status, source_labels, to_char(checked_on,'YYYY-MM-DD') as checked from reporters order by id`,
  reports: `select r.id::text as id, r.person_id::text as pid, coalesce(p.name_ko, r.person_name, '') as p, to_char(r.reported_on,'YYYY-MM-DD') as d, r.platform, r.trace,
      r.claim, r.original_url, r.repost_url, r.paywalled, r.reporter
    from reporter_reports r left join people p on p.id=r.person_id order by r.reported_on desc nulls last, r.id`,
};

// 이것이 없으면 화면이 틀리거나 비는 쿼리. 나머지는 실패해도 빈 값으로 두고 화면을 그린다.
export const REQUIRED = new Set(['clubs', 'moves', 'sources']);
