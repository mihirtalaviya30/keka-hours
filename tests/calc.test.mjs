// Tests for the hours maths. Run with: npm test
process.env.TZ = 'Asia/Kolkata';
import test from 'node:test';
import assert from 'node:assert/strict';
const { compute, whatIf, breaks, normalizeDay, normalizeMonth, clockText } = await import('../extension/calc.js');
const { COLORS, shades, contrast } = await import('../extension/colors.js');

const near = (a, b, label) => assert.ok(Math.abs(a - b) < 0.02, `${label ?? ''} expected ${b}, got ${a}`);
const pad = n => String(n).padStart(2, '0');
const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime();

// December 2026 on the 24th: 17 past working days totalling 128h 26m, clocked in today at 11:02.
const month = [];
for (let d = 1, seen = 0; d <= 31; d++) {
  const weekday = new Date(2026, 11, d).getDay(), off = weekday === 0 || weekday === 6, past = d < 24 && !off;
  const eff = past ? (++seen === 17 ? 128 * 60 + 26 - 16 * 453 : 453) : 0, inAt = d === 24 ? at(24, 11, 2) : null;
  month.push({ date: `2026-12-${pad(d)}`, kind: off ? 'off' : 'work', leave: 0, eff, gross: eff + 40, pairs: [], openIn: inAt, firstIn: inAt ?? (past ? 1 : null) });
}
const now = at(24, 12, 45);
const go = (settings = {}, overrides = {}, time = now, plan) => compute(month, settings, overrides, time, plan);
const withToday = (pairs, openIn) => month.map(d => (d.date === '2026-12-24' ? { ...d, pairs, openIn } : d));

test('reads a Keka day: hours, in and out pairs, leave', () => {
  const raw = {
    attendanceDate: '2026-12-03T00:00:00Z', dayType: 0, effectiveHoursInHHMM: '8h 15m', grossHoursInHHMM: '8h 55m',
    firstLogOfTheDay: '2026-12-03T10:00:00', leaveDayStatuses: [], leaveDetails: [],
    validInOutPairs: [{ inTime: '2026-12-03T10:00:00', outTime: '2026-12-03T13:00:00' }, { inTime: '2026-12-03T13:40:00', outTime: '2026-12-03T18:55:00' }],
    timeEntries: [['10:00', 0], ['13:00', 1], ['13:40', 0], ['18:55', 1]].map(([t, s]) => ({ timestamp: `2026-12-03T${t}:00`, punchStatus: s })),
  };
  const day = normalizeDay(raw);
  assert.equal(day.eff, 495); assert.equal(day.gross, 535); assert.equal(day.openIn, null); assert.equal(day.pairs.length, 2);
  for (const [codes, leave] of [[[1], 1], [[2], 0.5], [[3], 0.5], [[2, 3], 1], [[], 0]]) assert.equal(normalizeDay({ ...raw, leaveDayStatuses: codes }).leave, leave);
  assert.equal(normalizeMonth({ data: [raw] }).length, 1);
  assert.equal(normalizeMonth({ data: null }), null);
});

test('punches without a direction alternate, starting with in', () => {
  const entry = t => ({ timestamp: `2026-12-24T${t}:00` });
  const day = normalizeDay({ attendanceDate: '2026-12-24T00:00:00', timeEntries: [entry('10:00'), entry('13:00'), entry('14:00')] });
  assert.equal(day.pairs.length, 1);
  assert.equal(new Date(day.openIn).getHours(), 14);
});

test('today and month totals', () => {
  const r = go();
  near(r.day.left, 377); assert.equal(clockText(r.day.doneAt, '12'), '7:02 PM');
  near(r.month.target, 184 * 60); near(r.month.worked, 130 * 60 + 9); near(r.month.balance, -454);
});

test('extra needed, and the hours a day to reach the average', () => {
  const r = go();
  near(r.plan.extra, 454); near(r.plan.needed, 556); assert.equal(clockText(r.plan.leaveAt, '12'), '8:18 PM');
  near(go({ avgHours: 9 }).plan.extra, 454 + 23 * 60);
  assert.ok(go({ avgHours: 7 }).plan.extra < 0);
});

test('extra needed goes down live after a normal day is done', () => {
  const extra = (h, m) => go({}, {}, at(24, h, m)).plan.extraNow;
  near(extra(12, 45), 454); near(extra(19, 2), 454); near(extra(19, 32), 424); near(extra(20, 2), 394);
});

test('settings change the targets', () => {
  near(go({ monthMode: 'fixed', monthFixedHours: 160 }).month.target, 9600);
  near(go({ carryHours: 5 }).month.target, 179 * 60);
  near(go({ breakDeductMin: 30 }).day.worked, 73);
  assert.equal(go({ workdaysFrom: 'custom', weekdays: [1, 2, 3, 4, 5, 6] }).month.units, 27);
});

test('days edited by hand', () => {
  near(go({}, { '2026-12-25': { type: 'off' } }).month.target, 176 * 60);
  near(go({}, { '2026-12-24': { type: 'half' } }).day.target, 240);
  near(go({}, { '2026-12-24': { start: '10:00', breakMin: 30 } }).day.worked, 135);
  near(go({}, { '2026-12-23': { hours: 9.5 } }).list[22].worked, 570);
});

test('after midnight still counts for the day before', () => {
  const r = go({}, {}, at(25, 1));
  assert.equal(r.today, '2026-12-24'); near(r.day.worked, 838);
});

test('if I leave at a chosen time', () => {
  const r = go();
  near(whatIf(r, now, '18:30').worked, 448); near(whatIf(r, now, '19:02').diff, 0);
  near(whatIf(r, now, '18:30', 30).worked, 418); assert.ok(whatIf(r, now, '12:00').passed);
});

test('a planned break moves every leaving time and counts down once taken', () => {
  const plan = { date: '2026-12-24', breakMin: 30, taken: 0 }, a = go(), b = go({}, {}, now, plan);
  near((b.day.doneAt - a.day.doneAt) / 60000, 30); near((b.plan.leaveAt - a.plan.leaveAt) / 60000, 30); near(b.plan.needed, a.plan.needed);
  const back = compute(withToday([[at(24, 11, 2), at(24, 13)]], at(24, 13, 20)), {}, {}, at(24, 14), plan);
  near(back.breakLeft, 10); near(back.day.doneAt, b.day.doneAt);
  near(go({}, {}, now, { ...plan, date: '2026-12-23' }).breakLeft, 0, 'yesterday is forgotten');
});

test('lunch and tea breaks', () => {
  const day = (d, pairs) => ({ date: `2026-12-${pad(d)}`, kind: 'work', leave: 0, eff: 400, gross: 480, pairs: pairs.map(([a, b]) => [at(d, ...a), at(d, ...b)]), openIn: null, firstIn: 1 });
  const days = [
    day(1, [[[10], [13]], [[13, 45], [16]], [[16, 27], [19]]]),     // lunch 45m, tea 27m
    day(2, [[[10], [15]], [[15, 15], [17]], [[17, 16], [19]]]),     // exactly 15m is not tea, 16m is
    day(3, [[[10], [14, 50]], [[15, 40], [17, 30]]]),               // starts before 3 PM; last out is not a break
  ];
  const total = kind => breaks(days, compute(days, {}, {}, at(24, 17)), kind).total;
  near(total('lunch'), 45); near(total('tea'), 43);
});

test('every colour stays readable in light and dark', () => {
  const any = Array.from({ length: 2000 }, (_, i) => '#' + ((i * 8388593) % 2 ** 24).toString(16).padStart(6, '0'));
  for (const base of [...Object.values(COLORS).map(c => c[1]), '#000000', '#ffffff', ...any]) for (const dark of [true, false]) {
    const s = shades(base, dark);
    assert.ok(contrast(s.text, s.card) >= 4.5 && contrast(s.text, s.bg) >= 4.5 && contrast(s.on, s.fill) >= 4.5, base);
  }
});
