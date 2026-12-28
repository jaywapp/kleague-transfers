// POST /api/stats: 운영자 전용 방문 통계. 본문 {key, range: 1|7|30}.
// 열쇠 문구는 Jay가 Vercel 환경 변수 STATS_KEY에 직접 넣는다(8자 이상이어야 열리고, 16자 이상을 권한다). 비어 있으면 통계는 꺼져 있다.
// 읽기는 TRACK_DATABASE_URL(visits 표 INSERT·SELECT만 되는 계정)로 한다. 이름·IP는 애초에 저장하지 않는다.
import { neon } from '@neondatabase/serverless';
import { createHash, timingSafeEqual } from 'node:crypto';
import { sameOrigin, limiter, readBody } from './_guard.js';

const h = s => createHash('sha256').update(String(s)).digest();
const wrong = limiter(5, 10 * 60_000); // 10분에 5번 틀리면 막는다
const sleep = ms => new Promise(r => setTimeout(r, ms));
const DAY = "(at AT TIME ZONE 'Asia/Seoul')::date";
const TODAY = "(now() AT TIME ZONE 'Asia/Seoul')::date";
// k일 전 0시(한국 시간)를 timestamptz로. at을 그대로 비교해야 인덱스를 쓴다.
const since = k => `((${TODAY} - ${k})::timestamp AT TIME ZONE 'Asia/Seoul')`;
const NOT_TIP = "coalesce(view,'') NOT LIKE 'donate:%'";
// 한국 시간 하루에 12개 시간대 이상 기록을 남긴 방문자는 사람이 아니라 자동 접속으로 보고 모든 집계에서 뺀다.
// 기록은 지우지 않으므로 기준을 바꾸면 지난 통계에도 바로 적용된다.
const AUTO_HOURS = 12;
const AUTO = `SELECT DISTINCT vid FROM (
    SELECT vid FROM visits WHERE vid IS NOT NULL
    GROUP BY vid, ${DAY} HAVING count(DISTINCT date_trunc('hour', at)) >= ${AUTO_HOURS}) a`;
const HUMAN = "coalesce(vid,'') <> ALL($1::text[])";

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).end(); }
  const want = process.env.STATS_KEY || '';
  const url = process.env.TRACK_DATABASE_URL;
  if (want.length < 8 || !url) return res.status(503).json({ error: 'not_configured' });
  if (!sameOrigin(req)) return res.status(403).json({ error: 'bad_origin' });
  if (wrong.blocked(req)) return res.status(429).json({ error: 'too_many' });
  const b = readBody(req);
  if (!b) return res.status(400).json({ error: 'bad_body' });
  if (!timingSafeEqual(h(want), h(b.key || ''))) { wrong.add(req); await sleep(800); return res.status(401).json({ error: 'bad_key' }); }
  const r = [1, 7, 30].includes(Number(b.range)) ? Number(b.range) : 7;
  const FROM = since(r - 1);
  try {
    const sql = neon(url);
    const auto = (await sql.query(AUTO)).map(x => x.vid);
    const q = s => sql.query(s, [auto]);
    const [kpi, days, top, ppl, refs, dev, tip, skip] = await Promise.all([
      q(`SELECT
           count(DISTINCT vid) FILTER (WHERE at >= ${since(0)}) AS v_today,
           count(DISTINCT vid) FILTER (WHERE at >= ${since(1)} AND at < ${since(0)}) AS v_yest,
           count(*) FILTER (WHERE at >= ${since(0)} AND ${NOT_TIP}) AS pv_today,
           count(*) FILTER (WHERE at >= ${since(1)} AND at < ${since(0)} AND ${NOT_TIP}) AS pv_yest,
           count(DISTINCT vid) FILTER (WHERE at >= ${since(6)}) AS v_7,
           count(DISTINCT vid) FILTER (WHERE at < ${since(6)}) AS v_prev7
         FROM visits WHERE at >= ${since(13)} AND ${HUMAN}`),
      q(`SELECT to_char(d, 'YYYY-MM-DD') AS d, coalesce(v.n, 0) AS n
         FROM generate_series(${TODAY} - 13, ${TODAY}, interval '1 day') AS d
         LEFT JOIN (SELECT ${DAY} AS day, count(DISTINCT vid) AS n FROM visits WHERE at >= ${since(13)} AND ${HUMAN} GROUP BY 1) v ON v.day = d::date
         ORDER BY d`),
      q(`SELECT view AS k, count(*) AS n FROM visits
         WHERE at >= ${FROM} AND ${HUMAN} AND view IS NOT NULL AND view <> '' AND view <> 'home'
           AND view NOT LIKE 'p:%' AND view NOT LIKE 'donate:%'
         GROUP BY view ORDER BY n DESC LIMIT 5`),
      q(`SELECT substr(view, 3) AS k, count(*) AS n FROM visits
         WHERE at >= ${FROM} AND ${HUMAN} AND view LIKE 'p:%'
         GROUP BY view ORDER BY n DESC LIMIT 5`),
      q(`SELECT coalesce(ref_host, '') AS k, count(DISTINCT vid) AS n FROM visits
         WHERE at >= ${FROM} AND ${HUMAN} AND kind = 'page'
         GROUP BY 1 ORDER BY n DESC LIMIT 5`),
      q(`SELECT count(DISTINCT vid) FILTER (WHERE device = 'mobile' AND NOT app) AS mobile,
                count(DISTINCT vid) FILTER (WHERE device = 'desktop' AND NOT app) AS desktop,
                count(DISTINCT vid) FILTER (WHERE app) AS app
         FROM visits WHERE at >= ${FROM} AND ${HUMAN}`),
      q(`SELECT count(*) FILTER (WHERE view = 'donate:open') AS open,
                count(*) FILTER (WHERE view = 'donate:copy') AS copy
         FROM visits WHERE at >= ${FROM} AND ${HUMAN}`),
      q(`SELECT count(*) AS n FROM visits WHERE at >= ${FROM} AND vid = ANY($1::text[])`),
    ]);
    const back = await q(`WITH r AS (SELECT DISTINCT vid FROM visits WHERE vid IS NOT NULL AND at >= ${since(6)} AND ${HUMAN}),
             c AS (SELECT count(DISTINCT ${DAY}) AS days FROM visits JOIN r USING (vid) GROUP BY vid)
      SELECT count(*) AS total, count(*) FILTER (WHERE days >= 2) AS back FROM c`);
    // count()는 문자열로 온다. 이름(k)과 날짜(d)는 숫자처럼 보여도 그대로 둔다.
    const n = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v == null || k === 'k' || k === 'd' ? v : Number(v)]));
    return res.status(200).json({
      range: r,
      weak_key: want.length < 16,
      at: new Date().toISOString(),
      kpi: { ...n(kpi[0]), ...n(back[0]) },
      days: days.map(n),
      clubs: top.map(n),
      people: ppl.map(n),
      refs: refs.map(n),
      device: n(dev[0]),
      tip: n(tip[0]),
      auto_hits: Number(skip[0].n),
    });
  } catch (e) {
    console.error('api/stats failed', e && e.message);
    return res.status(502).json({ error: 'db_unavailable' });
  }
}
