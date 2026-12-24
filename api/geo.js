// Vercel serverless: visitor country from the edge header. Used by donalupe.app for USD vs MXN.
// Missing header returns country: null so the client falls back to Mexico / MXN.
export default function handler(req, res) {
  const raw = String(req.headers['x-vercel-ip-country'] || '').trim().toUpperCase();
  const country = /^[A-Z]{2}$/.test(raw) && raw !== 'XX' ? raw : null;
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.status(200).json({ country, us: country === 'US' });
}
