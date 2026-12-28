// 쓰기 API(hit, stats)를 함께 지키는 도구.
import { createHash } from 'node:crypto';

// 브라우저가 이 사이트에서 보낸 요청인지 본다. 브라우저는 POST에 Origin을 항상 붙인다.
export function sameOrigin(req) {
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin') return false;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
  try { return new URL(req.headers.origin).host.toLowerCase() === host; } catch { return false; }
}

// 요청 본문을 객체로 읽는다. Vercel은 잘못된 JSON이면 req.body를 읽는 순간 예외를 던진다. 해석할 수 없으면 null.
export function readBody(req) {
  try {
    const b = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    return b && typeof b === 'object' ? b : null;
  } catch { return null; }
}

// 주소별 횟수 제한. 함수 인스턴스마다 따로 세므로 1차 방어이고, 전체 제한은 Vercel WAF에서 건다.
// IP는 해시로 바꿔 메모리에만 잠깐 두고 어디에도 저장하지 않는다.
export function limiter(max, windowMs, maxKeys = 5000) {
  const seen = new Map();
  const id = req => createHash('sha256').update(String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '')).digest('base64');
  const live = k => { const e = seen.get(k); if (e && e.until <= Date.now()) { seen.delete(k); return undefined; } return e; };
  return {
    blocked: req => (live(id(req))?.n || 0) >= max,
    add(req) {
      const k = id(req), e = live(k);
      if (e) { e.n++; return; }
      if (seen.size >= maxKeys) seen.delete(seen.keys().next().value);
      seen.set(k, { n: 1, until: Date.now() + windowMs });
    },
  };
}
