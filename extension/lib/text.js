// Text helpers: normalising companies and titles, matching skill terms in postings.
(function (g) {
  const JT = g.JT;
  const T = (JT.text = {});

  const COMPANY_SUFFIX = /\b(ltd|limited|plc|inc|llc|llp|gmbh|corp|corporation|co|company|group|holdings|uk|the)\b\.?/g;

  T.companyKey = (name) =>
    String(name || '')
      .toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/\(.*?\)/g, ' ')
      .replace(/[^a-z0-9 ]+/g, ' ')
      .replace(COMPANY_SUFFIX, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  // Words that don't change what the role is (location noise, filler, punctuation).
  const TITLE_NOISE = new Set([
    'remote', 'hybrid', 'onsite', 'on', 'site', 'uk', 'london', 'manchester', 'emea', 'europe',
    'the', 'a', 'an', 'and', 'of', 'for', 'to', 'in', 'at', 'with', 'm', 'f', 'd', 'x', 'w',
    'permanent', 'perm', 'full', 'time', 'fulltime', 'immediate', 'start', 'urgent', 'new',
  ]);
  const TITLE_SYNONYMS = [
    [/\bfull[\s-]?stack\b/g, 'fullstack'],
    [/\bfront[\s-]?end\b/g, 'frontend'],
    [/\bback[\s-]?end\b/g, 'backend'],
    [/\bsr\b\.?/g, 'senior'],
    [/\bjr\b\.?/g, 'junior'],
    [/\beng\b\.?/g, 'engineer'],
    [/\bdev\b/g, 'engineer'],
    [/\bdeveloper\b/g, 'engineer'],
    [/\bprogrammer\b/g, 'engineer'],
    [/\bswe\b/g, 'software engineer'],
    [/\bc#/g, 'csharp'],
    [/\.net\b/g, 'dotnet'],
    [/\bnode\.?js\b/g, 'node'],
    [/\bthree\.?js\b/g, 'threejs'],
  ];

  T.titleTokens = (title) => {
    let s = String(title || '').toLowerCase();
    for (const [re, rep] of TITLE_SYNONYMS) s = s.replace(re, rep);
    s = s.replace(/[^a-z0-9#+ ]+/g, ' ');
    return new Set(s.split(/\s+/).filter((w) => w && !TITLE_NOISE.has(w)));
  };

  // Jaccard similarity of normalised title words, 0..1.
  T.titleSimilarity = (a, b) => {
    const A = T.titleTokens(a);
    const B = T.titleTokens(b);
    if (!A.size || !B.size) return 0;
    let inter = 0;
    for (const w of A) if (B.has(w)) inter++;
    return inter / (A.size + B.size - inter);
  };

  const reCache = new Map();
  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // A term matches as a whole token. Terms like "c#", ".net", "node.js" need custom edges
  // because \b doesn't work around symbols. Terms starting with "=" are case-sensitive.
  T.termRegex = (term) => {
    if (reCache.has(term)) return reCache.get(term);
    const cs = term.startsWith('=');
    const t = cs ? term.slice(1) : term;
    const re = new RegExp(`(^|[^a-z0-9#+.])${escapeRe(t)}(?=$|[^a-z0-9#+]|\\.(?:\\s|$))`, cs ? '' : 'i');
    reCache.set(term, re);
    return re;
  };
  T.hasTerm = (text, term) => T.termRegex(term).test(text);
  T.hasAny = (text, terms) => terms.some((t) => T.hasTerm(text, t));

  T.escapeHtml = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  T.clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();

  T.daysSince = (iso) => (iso ? Math.max(0, (Date.now() - Date.parse(iso)) / JT.DAY) : null);

  // "12 Nov" or "12 Nov 2025" when not this year (UK style).
  T.shortDate = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    const opts = { day: 'numeric', month: 'short' };
    if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
    return d.toLocaleDateString('en-GB', opts);
  };

  T.ago = (iso) => {
    const d = T.daysSince(iso);
    if (d == null) return '';
    if (d < 1) return 'today';
    if (d < 2) return '1d ago';
    if (d < 30) return `${Math.floor(d)}d ago`;
    if (d < 365) return `${Math.floor(d / 30)}mo ago`;
    return `${Math.floor(d / 365)}y ago`;
  };

  // "£95–115k", "£550–650/day", "$160–190k"
  T.money = (n, currency = 'GBP') => {
    const sym = { GBP: '£', USD: '$', EUR: '€' }[currency] || `${currency} `;
    if (n == null) return '';
    if (n >= 1000) return `${sym}${Math.round(n / 1000)}k`;
    return `${sym}${Math.round(n)}`;
  };
  T.moneyRange = (min, max, currency = 'GBP', period = 'year') => {
    const sym = { GBP: '£', USD: '$', EUR: '€' }[currency] || `${currency} `;
    const k = period === 'year' || period === 'month';
    const f = (n) => (k ? `${Math.round(n / 1000)}` : `${Math.round(n)}`);
    const tail = (k ? 'k' : '') + (period === 'day' ? '/day' : period === 'hour' ? '/hr' : period === 'month' ? '/mo' : '');
    if (min && max && Math.round(min) !== Math.round(max)) return `${sym}${f(min)}–${f(max)}${tail}`;
    return `${sym}${f(min || max)}${tail}`;
  };
})(globalThis);
