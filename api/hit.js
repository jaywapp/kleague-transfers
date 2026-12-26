// POST /api/hit: 방문 기록 한 줄을 남긴다. IP·이름·쿠키는 저장하지 않는다.
// 접속 정보는 Vercel 환경 변수 TRACK_DATABASE_URL(visits 표에 INSERT만 되는 계정)에만 둔다.
import { neon } from '@neondatabase/serverless';
import { sameOrigin, limiter } from './_guard.js';

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|monitor/i;
// 화면이 보내는 값만 받는다: home, 구단·기자 id, p:이름, donate:open|copy
const VIEW = /^(?:[a-z][a-z0-9-]{1,29}|p:[\p{L}\p{M}\p{N} .·'’-]{1,40}|donate:(?:open|copy))$/u;
const perIp = limiter(120, 60_000);
const clip = (v, n) => (typeof v === 'string' && v ? v.slice(0, n) : null);

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).end(); }
  res.setHeader('Cache-Control', 'no-store');
  const url = process.env.TRACK_DATABASE_URL;
  if (!url || BOT.test(req.headers['user-agent'] || '')) return res.status(204).end();
  if (!sameOrigin(req)) return res.status(403).end();
  if (perIp.blocked(req)) return res.status(429).end();
  perIp.add(req);
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
  if (!b || typeof b !== 'object') b = {};
  const kind = b.k === 'view' ? 'view' : 'page';
  const vid = typeof b.v === 'string' && /^[a-z0-9-]{8,40}$/i.test(b.v) ? b.v : null;
  const host = clip(String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase(), 100);
  let ref = null;
  try { if (b.r) { const h = new URL(String(b.r)).hostname.toLowerCase(); if (h && h !== host) ref = h.slice(0, 100); } } catch {}
  const device = b.d === 'm' ? 'mobile' : 'desktop';
  const app = b.a === true;
  const country = clip(req.headers['x-vercel-ip-country'], 2);
  const view = typeof b.w === 'string' && VIEW.test(b.w) ? b.w : null;
  // 모르는 화면 값은 버린다. 첫 방문(page)은 방문자 수에 필요해 화면 값만 비우고 남긴다.
  if (b.w && !view && kind === 'view') return res.status(204).end();
  try {
    const sql = neon(url);
    await sql`INSERT INTO visits (kind, view, vid, ref_host, device, app, country, host)
              VALUES (${kind}, ${view}, ${vid}, ${ref}, ${device}, ${app}, ${country}, ${host})`;
    // 90일이 지난 기록을 가끔 지운다. 지우는 범위는 DB 함수 안에 고정돼 있다(db/visits.sql).
    if (Math.random() < 0.01) await sql`SELECT purge_visits()`;
  } catch (e) {
    console.error('api/hit failed', e && e.message);
  }
  return res.status(204).end();
}
