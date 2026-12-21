import { recommend } from './engine.mjs';

export const now = '2026-01-05T10:00:00.000Z';
export const criteria = ['unit-conversion', 'rate-interpretation'];
export const candidates = [
  { id: 'transfer-units', criterion: 'unit-conversion', prompt: 'Convert 0.75 L to mL.' },
  { id: 'transfer-rate', criterion: 'rate-interpretation', prompt: 'A tap fills at 250 mL/min for 6 minutes. What does 250 mL/min tell you?' },
].map(x => ({ ...x, scope: 'demo', reserved: false, exposed: false, rubricChecked: true }));

export function attempt(criterion, outcome, fields = {}) {
  return {
    id: 'first-' + criterion, prompt: 'diagnostic-' + criterion, criterion,
    context: 'diagnostic', outcome, assistance: 'unaided', fresh: true,
    openedAt: '2026-01-01T09:59:00.000Z', assessedAt: '2026-01-01T10:00:00.000Z',
    ...fields
  };
}

for (const [name, [unit, rate]] of [['Learner A', ['miss', 'hit']], ['Learner B', ['hit', 'miss']]]) {
  const events = [attempt('unit-conversion', unit), attempt('rate-interpretation', rate)];
  const result = recommend({ now, scope: 'demo', criteria, events, candidates });
  const next = candidates.find(c => c.id === result.candidate);
  if (result.status !== 'practice' || !next) throw new Error('Demo expected a practice item');
  console.log(name + ': ' + events.filter(e => e.outcome === 'hit').length + '/' + events.length +
    ' | ' + result.target + ' | ' + result.reason + '\n  ' + next.prompt);
}
