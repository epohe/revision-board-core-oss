// Standalone scheduling prototype. The caller provides already-assessed evidence.
const HOUR = 3_600_000;
const KEY = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const check = (condition, message) => { if (!condition) throw new TypeError(message); };
const key = v => typeof v === 'string' && KEY.test(v);
function instant(value) {
  const t = Date.parse(value);
  check(typeof value === 'string' && ISO.test(value) && Number.isFinite(t) &&
    new Date(t).toISOString() === value, 'Use canonical UTC instants (YYYY-MM-DDTHH:mm:ss.sssZ)');
  return t;
}

/**
 * Return {status, target?, candidate?, reason?, reviews}. All inputs are read-only.
 * "fresh" describes whether the stated context was new to the learner, not merely
 * whether the prompt was reworded. The engine also checks recorded prior exposure.
 */
export function recommend({ now, scope, criteria, events, candidates, retentionHours = 48 }) {
  const at = instant(now);
  check(key(scope) && Array.isArray(criteria) && criteria.length && criteria.every(key) &&
    new Set(criteria).size === criteria.length, 'Provide a scope and distinct criterion IDs');
  check(Number.isInteger(retentionHours) && retentionHours >= 1 && retentionHours <= 8760,
    'retentionHours must be an integer from 1 to 8760');
  check(Array.isArray(events) && Array.isArray(candidates), 'Provide event and candidate arrays');
  const gap = retentionHours * HOUR;
  const known = new Set(criteria);
  const seen = new Map();
  const observed = new Map();
  const rows = new Map();
  for (const e of events) {
    check(e && [e.id, e.prompt, e.context, e.criterion].every(key) && known.has(e.criterion) &&
      ['hit', 'miss', 'unclear'].includes(e.outcome) &&
      ['unaided', 'hinted', 'unknown'].includes(e.assistance) &&
      typeof e.fresh === 'boolean', 'Invalid evidence event');
    const open = instant(e.openedAt), end = instant(e.assessedAt);
    check(open <= end && end <= at, 'Evidence cannot be reversed or in the future');
    const signature = JSON.stringify([e.prompt, e.context, e.criterion, e.outcome, e.assistance, e.fresh, open, end]);
    if (seen.has(e.id)) {
      check(seen.get(e.id) === signature, 'Conflicting evidence for the same event ID');
      continue;
    }
    seen.set(e.id, signature);
    const identity = JSON.stringify([e.criterion, e.prompt, e.context, open, end]);
    if (observed.has(identity)) {
      check(observed.get(identity) === signature, 'Conflicting evidence for the same observation');
      continue;
    }
    observed.set(identity, signature);
    rowsFor(e.criterion).push({ ...e, open, end });
  }
  function rowsFor(criterion) {
    if (!rows.has(criterion)) rows.set(criterion, []);
    return rows.get(criterion);
  }
  const exposed = new Set([...rows.values()].flat().map(e => e.prompt));
  const eligible = [];
  const items = new Set();
  for (const c of candidates) {
    check(c && [c.id, c.scope, c.criterion].every(key) &&
      ['reserved', 'exposed', 'rubricChecked'].every(k => typeof c[k] === 'boolean') &&
      !items.has(c.id), 'Invalid or duplicate candidate');
    items.add(c.id);
    if (c.scope === scope && known.has(c.criterion) &&
        !c.reserved && !c.exposed && c.rubricChecked && !exposed.has(c.id)) eligible.push(c);
  }
  eligible.sort((a, b) => cmp(a.id, b.id));
  const reviews = [...known].sort(cmp).map(criterion => {
    const r = rows.get(criterion) ?? [];
    r.sort((a, b) => a.open - b.open || a.end - b.end || cmp(a.id, b.id));
    let state = 'new', due = at, anchor = null, strength = 0;
    const misses = new Set(), contexts = new Set(), prompts = new Set();
    let priorEnd = -Infinity;
    for (const [i, e] of r.entries()) {
      const overlaps = priorEnd >= e.open ||
        (i + 1 < r.length && r[i + 1].open <= e.end);
      priorEnd = Math.max(priorEnd, e.end);
      const newContext = e.fresh && !contexts.has(e.context) && !prompts.has(e.prompt);
      contexts.add(e.context);
      prompts.add(e.prompt);
      const unresolved = state === 'targeted' || state === 'corroborated';
      if (overlaps || e.outcome === 'unclear' || e.assistance === 'unknown') {
        if (!unresolved) { state = 'clarify'; due = e.end; }
      } else if (e.assistance === 'unaided' && newContext) {
        if (e.outcome === 'miss') {
          misses.add(e.context);
          state = misses.size >= 2 ? 'corroborated' : 'targeted';
          strength = 0;
          due = e.end;
        } else if (anchor !== null && e.open - anchor >= gap) {
          misses.clear();
          state = 'retained';
          strength = Math.min(strength + 1, 3);
          due = e.end + gap * (2 ** strength);
        } else if (!unresolved && state !== 'retained') {
          state = 'seen-once';
          due = e.end + gap;
        }
      }
      // Even hinted or ambiguous work could prime a subsequent retest.
      anchor = Math.max(anchor ?? e.end, e.end);
      if (state === 'seen-once' || state === 'retained') {
        due = Math.max(due, anchor + gap);
      }
    }
    return { criterion, state, corroborated: misses.size >= 2, dueAt: new Date(due).toISOString() };
  });
  const rank = { corroborated: 0, targeted: 1, clarify: 2, 'seen-once': 3, retained: 3, new: 4 };
  const due = reviews.filter(r => Date.parse(r.dueAt) <= at)
    .sort((a, b) => rank[a.state] - rank[b.state] || cmp(a.dueAt, b.dueAt) || cmp(a.criterion, b.criterion));
  const target = due[0];
  if (!target) return { status: 'not-due', nextDueAt: reviews.map(r => r.dueAt).sort(cmp)[0], reviews };
  if (target.state === 'clarify') return { status: 'clarify', target: target.criterion, reason: 'Evidence is ambiguous; clarify before inferring mastery.', reviews };
  const candidate = eligible.find(c => c.criterion === target.criterion);
  if (!candidate) return { status: 'no-match', target: target.criterion, reason: 'No fresh, in-scope, rubric-checked item isolates this criterion.', reviews };
  const reasons = {
    corroborated: 'Independent misses in different contexts make this the priority.',
    targeted: 'One independent miss warrants a follow-up, not a durable weakness label.',
    'seen-once': 'A delayed unaided check is due.',
    retained: 'A later retention check is due.',
    new: 'No prior evidence for this criterion.'
  };
  return { status: 'practice', target: target.criterion, candidate: candidate.id, reason: reasons[target.state], reviews };
}
