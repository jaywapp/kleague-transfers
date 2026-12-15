// GET /api/data: Neon DB를 읽어 화면용 JSON을 돌려준다.
// 접속 정보는 Vercel 환경 변수 DATABASE_URL(읽기 전용 계정)에만 둔다.
import { neon } from '@neondatabase/serverless';
import { Q } from './_queries.js';
import { build } from './_build.js';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', 'GET, HEAD'); return res.status(405).end(); }
  const url = process.env.DATABASE_URL;
  if (!url) return res.status(500).json({ error: 'not_configured' });
  try {
    const sql = neon(url);
    const keys = Object.keys(Q);
    const rows = await Promise.all(keys.map(k => sql.query(Q[k])));
    const data = build(Object.fromEntries(keys.map((k, i) => [k, rows[i]])));
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=600');
    return res.status(200).json(data);
  } catch (e) {
    console.error('api/data failed', e && e.message);
    return res.status(502).json({ error: 'db_unavailable' });
  }
}
