// Visitor country for Doña Lupe. US is the only country that changes price, crisis line, or legal copy.
// Missing or unknown geo falls back to Mexico / MXN.

const ISO2 = /^[A-Z]{2}$/;

export function normalizeCountry(raw: string | null | undefined): string | null {
  const c = (raw ?? '').trim().toUpperCase();
  if (!ISO2.test(c) || c === 'XX' || c === 'T1' || c === 'ZZ') return null;
  return c;
}

/** Prefer edge geo headers. Client country is used only when the edge did not send a country. */
export function visitorCountry(req: Request, bodyCountry?: string | null): string | null {
  const headers = ['cf-ipcountry', 'x-vercel-ip-country', 'x-country-code'];
  for (const name of headers) {
    const fromHeader = normalizeCountry(req.headers.get(name));
    if (fromHeader) return fromHeader;
  }
  return normalizeCountry(bodyCountry);
}

export function isUsVisitor(country: string | null | undefined): boolean {
  return (country ?? '').toUpperCase() === 'US';
}
