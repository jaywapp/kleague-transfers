// GET /api/donate: 개발팁(후원) 안내. 값은 Jay가 Vercel 환경 변수에 직접 넣는다.
// DONATE_BANK(은행), DONATE_ACCOUNT(계좌번호), DONATE_HOLDER(예금주), DONATE_LINK(송금 링크, https만), DONATE_MSG(안내 문구)
const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

export default function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', 'GET, HEAD'); return res.status(405).end(); }
  const e = process.env;
  let link = clip(e.DONATE_LINK, 300);
  try { if (link && new URL(link).protocol !== 'https:') link = ''; } catch { link = ''; }
  const out = {
    bank: clip(e.DONATE_BANK, 40),
    account: clip(e.DONATE_ACCOUNT, 40),
    holder: clip(e.DONATE_HOLDER, 40),
    link,
    msg: clip(e.DONATE_MSG, 200),
  };
  out.on = Boolean(out.account || out.link);
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
  return res.status(200).json(out);
}
