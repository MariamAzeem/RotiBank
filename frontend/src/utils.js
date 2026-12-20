// Small helpers shared across screens.

export const money = (n) => `Rs ${Number(n ?? 0).toLocaleString('en-PK')}`;

export const fmtDateTime = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return '—';
  return d.toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
};

export const fmtTime = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return '—';
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};

// "2h 15m left" / "Ended"
export const timeLeft = (iso) => {
  if (!iso) return '';
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'Ended';
  const mins = Math.floor(ms / 60000);
  if (mins < 60) return `${Math.max(mins, 1)}m left`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `${h}h ${mins % 60}m left`;
  return `${Math.floor(h / 24)}d ${h % 24}h left`;
};

// <input type="datetime-local"> value <-> ISO (UTC)
export const toLocalInput = (date) => {
  const d = new Date(date);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const inFuture = (hours) => toLocalInput(Date.now() + hours * 3600 * 1000);
export const localInputToIso = (v) => (v ? new Date(v).toISOString() : undefined);

export const discountPct = (orig, disc) => {
  if (!orig || !disc || orig <= disc) return 0;
  return Math.round(((orig - disc) / orig) * 100);
};

export const CATEGORIES = ['Bakery', 'Meals', 'Fast food', 'Desserts', 'Groceries', 'Drinks', 'Other'];

const EMOJI = [
  [/bak|bread|roti|naan|croissant|bun|cake|pastr|donut/i, '🥐'],
  [/biryani|rice|pulao/i, '🍛'],
  [/meal|curry|karahi|dinner|lunch/i, '🍲'],
  [/burger|fast|fries|sandwich/i, '🍔'],
  [/pizza/i, '🍕'],
  [/dessert|sweet|ice|mithai/i, '🍰'],
  [/fruit|veg|grocer|produce/i, '🥬'],
  [/drink|juice|tea|coffee|chai/i, '🥤'],
  [/salad/i, '🥗'],
];
export const foodEmoji = (listing) => {
  const text = `${listing?.category || ''} ${listing?.title || ''}`;
  for (const [re, em] of EMOJI) if (re.test(text)) return em;
  return '🍽️';
};

// The engine's "nextStep" shape is not fixed in the guide, so render it defensively.
export const describeNextStep = (next) => {
  if (!next) return '';
  if (typeof next === 'string') return next;
  const what = next.label || next.message || next.action || next.type || next.step || '';
  const when = next.at || next.time || next.when;
  return [what, when ? `at ${fmtDateTime(when)}` : ''].filter(Boolean).join(' ');
};

export const initials = (name = '') =>
  name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase() || '?';
