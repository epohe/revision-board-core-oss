import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { recommend } from './engine.mjs';

const at = (day, clock = '10:00:00') => '2026-01-0' + day + 'T' + clock + '.000Z';
const item = (criterion = 'a', props = {}) => ({
  id: 'follow-up-' + criterion, scope: 'demo', criterion,
  reserved: false, exposed: false, rubricChecked: true, ...props
});
const e = (day, props = {}) => ({
  id: 'attempt-' + day, prompt: 'prompt-' + day, context: 'context-' + day,
  criterion: 'a', openedAt: at(day, '09:59:00'), assessedAt: at(day),
  outcome: 'miss', assistance: 'unaided', fresh: true, ...props
});
const run = (events = [], props = {}) => recommend({
  now: at(6), scope: 'demo', criteria: ['a'], events, candidates: [item()], ...props
});
const review = events => run(events).reviews[0];

test('CLI demonstrates equal scores but different follow-ups and reasons', () => {
  const output = execFileSync(process.execPath, [fileURLToPath(new URL('./demo.mjs', import.meta.url))], { encoding: 'utf8' });
  assert.match(output, /Learner A: 1\/2 \| unit-conversion .*\n  Convert/);
  assert.match(output, /Learner B: 1\/2 \| rate-interpretation .*\n  A tap/);
  assert.match(output, /not a durable weakness/);
});
test('one miss only targets; independent contexts corroborate', () => {
  assert.equal(review([e(1)]).state, 'targeted');
  assert.equal(review([e(1), e(2)]).state, 'corroborated');
});
test('same context, prompt, hinted, unknown, or replayed event cannot corroborate', () => {
  for (const second of [e(2, { context: 'context-1' }), e(2, { prompt: 'prompt-1' }),
    e(2, { assistance: 'hinted' }), e(2, { assistance: 'unknown' }), e(2, { fresh: false }),
    e(1), e(1, { id: 'cloned-id' })]) {
    assert.equal(review([e(1), second]).corroborated, false);
  }
});
test('miss on a different criterion cannot corroborate', () => {
  const { reviews } = run([e(1), e(2, { criterion: 'b' })], { criteria: ['a', 'b'] });
  assert.ok(reviews.every(r => r.state === 'targeted'));
});
test('exact inclusive delay measured at open clears corroboration and extends due date', () => {
  const hit = e(4, { openedAt: at(4), assessedAt: at(4, '10:01:00'), outcome: 'hit' });
  const result = review([e(1), e(2), hit]);
  assert.equal(result.state, 'retained');
  assert.equal(result.corroborated, false);
  assert.equal(result.dueAt, at(8, '10:01:00'));
});
test('opening one minute early, intervening practice, and same context cannot prove retention', () => {
  const hit = e(4, { assessedAt: at(4, '10:01:00'), outcome: 'hit' });
  assert.equal(review([e(1), e(2), hit]).state, 'corroborated');
  const eligible = { ...hit, openedAt: at(4) };
  assert.equal(review([e(1), e(2), e(3, { assistance: 'hinted' }), eligible]).state, 'corroborated');
  assert.equal(review([e(1), e(2), { ...eligible, context: 'context-2' }]).state, 'corroborated');
});
test('an immediate hit is not retention and does not make a review immediately due', () => {
  const result = run([e(1, { outcome: 'hit' })], { now: at(2) });
  assert.equal(result.status, 'not-due');
  assert.equal(result.reviews[0].state, 'seen-once');
  assert.equal(result.nextDueAt, at(3));
});
test('eligibility precedes ranking and wrong-criterion matches do not substitute', () => {
  const candidates = [
    item('a', { id: '0-reserved', reserved: true }), item('a', { id: '0-exposed', exposed: true }),
    item('a', { id: '0-other-scope', scope: 'other' }), item('a', { id: '0-no-rubric', rubricChecked: false }),
    item('a', { id: 'prompt-1' }), item('b')
  ];
  const result = run([e(1)], { candidates, criteria: ['a', 'b'] });
  assert.equal(result.status, 'no-match');
  assert.equal(result.target, 'a');
  assert.equal(run([e(1)], { candidates: [...candidates, item()] }).candidate, 'follow-up-a');
});
test('ranking is deterministic across equal times and shuffled inputs without changing inputs', () => {
  const events = [e(1), e(1, { id: 'other', criterion: 'b' })];
  const opts = { candidates: [item('a', { id: 'z' }), item('a', { id: 'y' }), item('b')], criteria: ['b', 'a'] };
  const copy = JSON.stringify([events, opts]);
  const first = run(events, opts);
  assert.equal(first.target, 'a');
  assert.equal(first.candidate, 'y');
  assert.equal(JSON.stringify([events, opts]), copy);
  assert.deepEqual(run([...events].reverse(), { candidates: [...opts.candidates].reverse(), criteria: ['a', 'b'] }), first);
});
test('ambiguous evidence prompts clarification rather than mastery', () => {
  for (const row of [e(1, { outcome: 'unclear' }), e(1, { outcome: 'hit', assistance: 'unknown' })]) {
    assert.equal(run([row]).status, 'clarify');
  }
});
test('overlapping attempts, including nested windows, cannot clear a weakness', () => {
  const long = e(3, { assessedAt: at(5) });
  const short = e(4, { outcome: 'hit' });
  const nested = e(5, { assessedAt: at(5, '10:01:00'), outcome: 'hit' });
  assert.equal(review([e(1), e(2), long, short, nested]).state, 'corroborated');
});
test('rejects contradictory IDs/observations and noncanonical or impossible timestamps', () => {
  assert.throws(() => run([e(1), e(2, { id: 'attempt-1' })]), /Conflicting/);
  assert.throws(() => run([e(1), e(1, { id: 'other', outcome: 'hit' })]), /Conflicting/);
  for (const openedAt of ['2026-02-30T09:59:00.000Z', '2026-01-01T09:59:00Z', at(2)]) {
    assert.throws(() => run([e(1, { openedAt })]), TypeError);
  }
});
