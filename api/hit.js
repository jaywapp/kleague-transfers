// POST /api/hit: 방문 기록 한 줄을 남긴다. IP·이름·쿠키는 저장하지 않는다.
// 접속 정보는 Vercel 환경 변수 TRACK_DATABASE_URL(visits 표에 INSERT만 되는 계정)에만 둔다.
import { neon } from '@neondatabase/serverless';

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|monitor/i;
const clip = (v, n) => (typeof v === 'string' && v ? v.slice(0, n) : null);

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).end(); }
  res.setHeader('Cache-Control', 'no-store');
  const url = process.env.TRACK_DATABASE_URL;
  if (!url || BOT.test(req.headers['user-agent'] || '')) return res.status(204).end();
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
  const view = clip(b.w, 80);
  try {
    const sql = neon(url);
    await sql`INSERT INTO visits (kind, view, vid, ref_host, device, app, country, host)
              VALUES (${kind}, ${view}, ${vid}, ${ref}, ${device}, ${app}, ${country}, ${host})`;
  } catch (e) {
    console.error('api/hit failed', e && e.message);
  }
  return res.status(204).end();
}
