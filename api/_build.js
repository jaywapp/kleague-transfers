// 쿼리 결과를 화면(index.html)이 쓰는 data.json 모양으로 바꾼다.
// 엠블럼 파일이 없는 구단(상무: 2027 연맹 직영, 공식 엠블럼 미정)
const NO_EMBLEM = new Set(['sangmu']);
const ROLE = { manager: 'M', coach: 'M', staff: 'M', player: 'P' };
const yrs = (s, e) => s == null ? '' : e == null ? `${s}–` : s === e ? `${s}` : `${s}–${e}`;
const put = (o, k, v) => { if (v !== null && v !== undefined && v !== '') o[k] = v; };
const byPid = rows => rows.reduce((m, r) => ((m[r.pid] ||= []).push(r), m), {});

export function build(r) {
  const meta = Object.fromEntries(r.meta.map(x => [x.key, x.value]));
  const w = r.window[0] || {};
  const out = {
    meta: {
      season: w.season, window: w.kind,
      registration: w.opens && w.closes ? `${w.opens}~${w.closes}` : undefined,
      built_at: (r.updated[0] || {}).d || undefined,
      ...meta, live: true,
    },
    // 시즌 명단에 없는 구단은 lg를 빈 값으로 둔다. 화면은 이동 기록을 남긴 채 '불참 구단'으로 따로 묶는다.
    clubs: r.clubs.map(c => ({ id: c.id, s: c.short_ko, n: c.name_ko, c: c.color, m: c.manager_ko, lg: (c.league || '').replace('K', ''), e: NO_EMBLEM.has(c.id) ? null : `emblems/${c.id}.png` })),
    moves: r.moves.map(m => {
      const o = { pid: m.pid, p: m.p, r: ROLE[m.role] || 'P', t: m.type, st: m.status };
      put(o, 'fi', m.fi); put(o, 'f', m.f); put(o, 'ti', m.ti); put(o, 'to', m.to);
      put(o, 'd', m.d); put(o, 'u', m.u); o.src = m.src || 'nw'; put(o, 'note', m.note);
      // 감독·코치·스태프 구분(rl)과 세부 직책(det). 코치는 생년월일이 없어 people에 안 실릴 수 있어 이동에 함께 싣는다.
      if (o.r === 'M') { o.rl = m.role; put(o, 'det', m.det); }
      return o;
    }),
    sources: Object.fromEntries(r.sources.map(s => [s.id, { pub: s.publisher, title: s.title, url: s.url, d: s.d }])),
    people: {},
    reporters: {},
  };
  const car = byPid(r.career), ph = byPid(r.photos), vid = byPid(r.videos);
  // 동명이인이 서로 덮어쓰지 않게 인물 id를 키로 쓰고 이름은 n에 싣는다.
  for (const p of r.people) {
    const o = { n: p.name_ko, r: p.role, b: p.b, nat: p.nationality || [] };
    put(o, 'pos', p.pos); put(o, 'det', p.det); put(o, 'h', p.h);
    o.car = (car[p.id] || []).map(c => [yrs(c.start_year, c.end_year), c.club_raw]);
    put(o, 'src', p.src);
    const f = (ph[p.id] || [])[0];
    if (f) o.ph = { u: f.url, a: f.author, l: f.license, pg: f.file_page };
    if (p.career_stale) o.stale = true;
    if (vid[p.id]) o.vids = vid[p.id].map(v => ({ ch: v.channel, t: v.title, u: v.url, d: v.d || '' }));
    out.people[p.id] = o;
  }
  for (const rp of r.reporters) {
    // 보도 표에는 기자 id가 없어 이름으로 잇는다. full_name은 비어 있을 수 있다.
    const who = (rp.full_name || '').replace(/ 기자$/, '');
    out.reporters[rp.id] = {
      name: rp.name, who: rp.full_name, ch: rp.channel_url, checked: rp.checked, status: rp.status, srcs: rp.source_labels || [],
      reports: r.reports.filter(x => (who && x.reporter === who) || x.reporter === rp.name).map(x => {
        const o = { d: x.d, pf: x.platform, tr: x.trace, p: x.p, c: x.claim };
        put(o, 'pid', x.pid); put(o, 'u', x.original_url); put(o, 'ru', x.repost_url); if (x.paywalled) o.paid = true;
        return o;
      }),
    };
  }
  return out;
}
