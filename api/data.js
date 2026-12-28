// GET /api/data: Neon DB를 읽어 화면용 JSON을 돌려준다.
// 접속 정보는 Vercel 환경 변수 DATABASE_URL(읽기 전용 계정)에만 둔다.
import { neon } from '@neondatabase/serverless';
import { Q, REQUIRED } from './_queries.js';
import { build } from './_build.js';

// 같은 함수 인스턴스가 마지막으로 온전히 만든 응답. DB가 잠깐 실패할 때 대신 돌려준다.
let last = null;

// 온전하지 않은 응답은 x-kl-fallback으로 표시한다. 서비스 워커(sw.js)는 이 표시가 있으면 저장하지 않는다.
//   stale: 예전에 성공한 응답, partial: 일부 쿼리가 빠진 응답
function fallback(res, kind, data) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('x-kl-fallback', kind);
  return res.status(200).json(data);
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', 'GET, HEAD'); return res.status(405).end(); }
  const url = process.env.DATABASE_URL;
  if (!url) return res.status(500).json({ error: 'not_configured' });
  try {
    const sql = neon(url);
    const keys = Object.keys(Q);
    const got = await Promise.allSettled(keys.map(k => sql.query(Q[k])));
    const failed = keys.filter((k, i) => got[i].status === 'rejected');
    failed.forEach(k => { const e = got[keys.indexOf(k)].reason; console.error('api/data query failed', k, e && e.message); });
    if (failed.some(k => REQUIRED.has(k))) throw new Error(`required query failed: ${failed.join(', ')}`);
    const data = build(Object.fromEntries(keys.map((k, i) => [k, got[i].value || []])));
    if (failed.length) return last ? fallback(res, 'stale', last) : fallback(res, 'partial', data);
    last = data;
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=600');
    return res.status(200).json(data);
  } catch (e) {
    console.error('api/data failed', e && e.message);
    if (last) return fallback(res, 'stale', last);
    return res.status(502).json({ error: 'db_unavailable' });
  }
}
