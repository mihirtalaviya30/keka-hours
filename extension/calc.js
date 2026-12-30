// All the maths. No browser APIs here, so it can be tested on its own.
// Durations are minutes (fractions allowed) and times are epoch milliseconds.

export const DEFAULTS = {
  dailyMode: 'fixed',        // fixed | catchup
  dailyHours: 8,
  monthMode: 'average',      // average | fixed
  avgHours: 8,
  monthFixedHours: 184,
  carryHours: 0,
  countAs: 'effective',      // effective | gross
  breakDeductMin: 0,
  workdaysFrom: 'keka',      // keka | custom
  weekdays: [1, 2, 3, 4, 5],
  leaveReduces: true,
  countOffDays: true,
  dayStartHour: 4,
  refreshMin: 5,
  badge: 'today',            // today | month | leave | worked | off
  design: 'rings',           // rings | tiles | focus | classic
  color: 'blue',             // a name from colors.js, or custom
  customColor: '#8A1538',
  theme: 'dark',
  timeFormat: '12',
  showSeconds: true,
  showPlan: true,
  showCalendar: true,
  notifyBefore: true,
  notifyBeforeMin: 10,
  notifyDone: true,
  lunchFrom: '12:00',
  lunchTo: '14:00',
  lunchMinutes: 10,
  teaFrom: '15:00',
  teaTo: '18:00',
  teaMinutes: 15,
};

const pad = n => String(n).padStart(2, '0');
export const dateKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };

/** The attendance day "now" belongs to: before dayStartHour it is still yesterday. */
export function workDate(now, s) {
  const d = new Date(now);
  if (d.getHours() < s.dayStartHour) d.setDate(d.getDate() - 1);
  return dateKey(d);
}
export const monthKey = (now, s) => workDate(now, s).slice(0, 7);

/** Keka timestamps are local wall-clock time. */
function ts(v) {
  if (typeof v !== 'string') return null;
  const t = new Date(v.slice(0, 19)).getTime();
  return Number.isFinite(t) ? t : null;
}
function hours(text, decimal) {
  const m = /(\d+)\s*h\s*(\d+)\s*m/i.exec(text || '');
  if (m) return +m[1] * 60 + +m[2];
  return Number.isFinite(decimal) ? decimal * 60 : 0;
}

/** Fraction of the day on leave: 0, 0.5 or 1. Codes: 1 full day, 2 first half, 3 second half. */
function leaveFraction(r) {
  const details = (r.leaveDetails || []).filter(Boolean);
  const codes = new Set([...(r.leaveDayStatuses || []), ...details.map(l => l.leaveDayStatus)].filter(c => typeof c === 'number'));
  if (codes.has(1) || (codes.has(2) && codes.has(3))) return 1;
  if (codes.has(2) || codes.has(3)) return 0.5;
  if (details.length && !details.every(l => l.isHourlyLeave)) return 1;
  return 0;
}

/** Keep only what the extension needs from one Keka day record. */
export function normalizeDay(r) {
  const date = String(r?.attendanceDate || '').slice(0, 10);
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return null;
  let openIn = null;
  const pairs = [];
  for (const p of r.validInOutPairs || []) {
    const a = ts(p?.inTime), b = ts(p?.outTime);
    if (a && b && b >= a) pairs.push([a, b]);
    else if (a && !b) openIn = a;
  }
  const punches = (r.timeEntries || [])
    .filter(e => e && !e.isDeleted && ts(e.timestamp) && (e.punchStatus === 0 || e.punchStatus === 1))
    .map(e => ({ at: ts(e.timestamp), in: e.punchStatus === 0 }))
    .sort((a, b) => a.at - b.at);
  // Some devices record punches without saying in or out: then they alternate, starting with in.
  if (!punches.length && !pairs.length && !openIn) {
    (r.timeEntries || []).filter(e => e && !e.isDeleted && ts(e.timestamp)).map(e => ts(e.timestamp)).sort((a, b) => a - b)
      .forEach((at, i) => punches.push({ at, in: i % 2 === 0 }));
    for (let i = 1; i < punches.length; i += 2) pairs.push([punches[i - 1].at, punches[i].at]);
  }
  const last = punches[punches.length - 1];
  const lastOut = pairs.length ? Math.max(...pairs.map(p => p[1])) : 0;
  if (last) openIn = last.in && last.at >= lastOut ? last.at : null;
  else if (!openIn && r.isInMissing !== true && !pairs.length && !r.lastLogOfTheDay) openIn = ts(r.firstLogOfTheDay);
  return {
    date,
    kind: r.dayType === 1 ? 'holiday' : r.dayType === 2 ? 'off' : 'work',
    leave: leaveFraction(r),
    eff: hours(r.effectiveHoursInHHMM, r.totalEffectiveHours),
    gross: hours(r.grossHoursInHHMM, r.totalGrossHours),
    pairs, openIn,
    firstIn: ts(r.firstLogOfTheDay) ?? pairs[0]?.[0] ?? openIn,
  };
}
export function normalizeMonth(payload) {
  const d = payload?.data ?? payload;
  const list = Array.isArray(d) ? d : d?.dailyAttendances;
  return Array.isArray(list) ? list.map(normalizeDay).filter(Boolean) : null;
}

const mins = ms => ms / 60000;

function clockToday(day, ov, now, s) {
  if (ov?.start) {
    const [h, m] = ov.start.split(':').map(Number);
    const t = fromKey(day.date); t.setHours(h, m, 0, 0);
    if (h < s.dayStartHour) t.setDate(t.getDate() + 1);
    const span = Math.max(0, mins(now - t.getTime()));
    const brk = Math.min(span, ov.breakMin || 0);
    return { raw: s.countAs === 'gross' ? span : span - brk, brk, clockedIn: true, firstIn: t.getTime(), since: t.getTime() };
  }
  const { pairs, openIn } = day;
  let eff = pairs.reduce((a, [i, o]) => a + mins(o - i), 0);
  if (openIn) eff += Math.max(0, mins(now - openIn));
  let gross = eff;
  const first = day.firstIn;
  if (first) {
    const end = openIn ? now : pairs.length ? Math.max(...pairs.map(p => p[1])) : first;
    gross = Math.max(eff, mins(end - first));
  }
  if (!openIn && !pairs.length) { eff = day.eff; gross = day.gross; }
  return { raw: s.countAs === 'gross' ? gross : eff, brk: gross - eff, clockedIn: !!openIn, firstIn: first, since: openIn, lastOut: !openIn && pairs.length ? Math.max(...pairs.map(p => p[1])) : null };
}

/** Everything the popup, badge and reminders show. */
export function compute(days, settings, overrides, now, leavePlan) {
  const s = { ...DEFAULTS, ...settings };
  const today = workDate(now, s);
  const [y, m] = today.split('-').map(Number);
  const byDate = Object.fromEntries((days || []).map(d => [d.date, d]));
  const count = new Date(y, m, 0).getDate();
  const list = [];
  let clock = null;

  for (let n = 1; n <= count; n++) {
    const date = `${today.slice(0, 7)}-${pad(n)}`;
    const k = byDate[date], ov = overrides?.[date] || {};
    const weekday = fromKey(date).getDay();
    let kind = s.weekdays.includes(weekday) ? 'work' : 'off';
    if (k && s.workdaysFrom === 'keka') kind = k.kind;
    else if (k?.kind === 'holiday') kind = 'holiday';
    let leave = kind === 'work' ? k?.leave || 0 : 0;
    if (ov.type === 'work') { kind = 'work'; leave = 0; }
    if (ov.type === 'half') { kind = 'work'; leave = 0.5; }
    if (ov.type === 'leave') { kind = 'work'; leave = 1; }
    if (ov.type === 'off') { kind = 'off'; leave = 0; }
    // An explicit half day or leave set by hand always lowers the target.
    const reduces = s.leaveReduces || ov.type === 'half' || ov.type === 'leave';
    const unit = kind === 'work' ? (reduces ? 1 - leave : 1) : 0;

    let raw = 0;
    if (date === today) {
      clock = clockToday(k || { date, pairs: [], eff: 0, gross: 0, openIn: null, firstIn: null }, ov, now, s);
      raw = clock.raw;
    } else if (date < today && k) raw = s.countAs === 'gross' ? k.gross : k.eff;
    let worked = raw > 0 ? Math.max(0, raw - s.breakDeductMin) : 0;
    if (ov.hours != null && date < today) worked = ov.hours * 60;
    const counted = unit > 0 || kind === 'work' || s.countOffDays ? worked : 0;
    const missing = date < today && ov.hours == null && worked === 0 && !!k?.firstIn;
    list.push({ date, n, weekday, kind, leave, unit, worked, counted, missing, edited: Object.keys(ov).length > 0 });
  }

  const t = list.find(d => d.date === today);
  const past = list.filter(d => d.date < today), ahead = list.filter(d => d.date >= today);
  const sum = (a, f) => a.reduce((x, d) => x + f(d), 0);
  const avg = s.avgHours * 60;
  const units = sum(list, d => d.unit);
  const target = Math.max(0, (s.monthMode === 'fixed' ? s.monthFixedHours * 60 : units * avg) - s.carryHours * 60);
  const before = sum(past, d => d.counted);
  const worked = before + t.counted;
  const pastUnits = sum(past, d => d.unit), aheadUnits = sum(ahead, d => d.unit);
  const pace = aheadUnits ? Math.max(0, target - before) / aheadUnits : null;
  // Where the month should stand at the end of yesterday.
  const due = units ? target * pastUnits / units : 0;

  const ov = overrides?.[today] || {};
  const base = s.dailyMode === 'catchup' && pace != null ? pace : s.dailyHours * 60;
  const dayTarget = ov.target != null ? ov.target * 60 : base * t.unit;
  // The deducted break has to be worked through as well before the target is reached.
  const left = dayTarget - t.worked;
  // Hours needed above your normal day over the rest of the month, to reach the average you set.
  const perDay = s.dailyHours * 60;
  const extra = target - before - aheadUnits * perDay;
  // Rounded up to a whole minute, so following the plan never falls short.
  const needed = pace == null ? null : Math.ceil(pace - 1e-6);
  // Time worked today beyond a normal day comes off the extra straight away.
  const extraNow = extra - Math.max(0, t.counted - perDay * t.unit);
  const share = needed == null ? 0 : needed * t.unit;
  const unpaid = clock.raw > 0 ? Math.max(0, s.breakDeductMin - clock.raw) : s.breakDeductMin;
  // The break still to take today, less any break taken since it was typed in. It moves every leaving time.
  const breakTaken = clock.brk + (!clock.clockedIn && clock.lastOut ? Math.max(0, mins(now - clock.lastOut)) : 0);
  const breakLeft = leavePlan?.date === today && leavePlan.breakMin ? Math.max(0, leavePlan.breakMin - Math.max(0, breakTaken - (leavePlan.taken || 0))) : 0;
  const pause = s.countAs === 'gross' ? 0 : breakLeft;
  // Gross time keeps running from the first punch, even while clocked out.
  const grossAway = s.countAs === 'gross' && !clock.clockedIn && clock.firstIn;
  const reachedAt = goal => grossAway && goal > t.worked ? Math.max(now, clock.firstIn + (goal + s.breakDeductMin) * 60000) : now + (goal > t.worked ? goal - t.worked + unpaid + pause : goal - t.worked) * 60000;
  return {
    today, settings: s, breakLeft, breakTaken,
    plan: {
      perDay, extra, extraNow, needed, extraPerDay: needed == null ? null : needed - perDay,
      share, shareLeft: share - t.worked, leaveAt: reachedAt(share),
      endAverage: units ? (before + aheadUnits * perDay) / units : null,
    },
    day: {
      target: dayTarget, worked: t.worked, left, brk: clock.brk, clockedIn: clock.clockedIn,
      since: clock.since, firstIn: clock.firstIn, unit: t.unit, kind: t.kind, leave: t.leave,
      doneAt: reachedAt(dayTarget), raw: clock.raw, lastOut: clock.lastOut ?? null,
      counts: t.unit > 0 || t.kind === 'work' || s.countOffDays,
    },
    month: {
      target, worked, left: target - worked, units, daysLeft: aheadUnits, pace,
      before, average: pastUnits ? before / pastUnits : null, balance: before - due, due,
    },
    list,
  };
}

/** What today and the rest of the month look like if you leave at a given time, "HH:MM". */
export function whatIf(r, now, time, breakMin = r.breakLeft) {
  const s = r.settings, { day, month } = r;
  const [h, m] = time.split(':').map(Number);
  const at = fromKey(r.today); at.setHours(h, m, 0, 0);
  if (h < s.dayStartHour) at.setDate(at.getDate() + 1);
  const t = at.getTime();
  if (t < now) return { at: t, passed: true };
  // Until you clock out, the time from now to then counts too. Clocked out or not started: as if you clock in now.
  let raw = s.countAs === 'gross' && day.firstIn ? mins(t - day.firstIn) : day.raw + mins(t - now);
  if (s.countAs !== 'gross') raw -= breakMin;
  const worked = Math.max(0, raw - s.breakDeductMin);
  const total = month.before + (day.counts ? worked : 0);
  const restDays = Math.max(0, month.daysLeft - day.unit), short = month.target - total;
  return {
    at: t, passed: false, worked, diff: worked - day.target, restDays, short,
    needed: restDays ? Math.max(0, Math.ceil(short / restDays - 1e-6)) : null,
    average: month.units ? total / month.units : null,
  };
}

/**
 * Lunch or tea breaks in the month of r: a break (out, then in again) longer than the set minutes that starts in that window.
 * The last punch-out of a day is not a break, because nobody clocked back in after it.
 */
export function breaks(days, r, kind) {
  const s = r.settings, toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const from = toMin(s[`${kind}From`]), to = toMin(s[`${kind}To`]), list = [];
  let punches = false, worked = false;
  for (const d of days || []) {
    if (!d.date.startsWith(r.today.slice(0, 7)) || d.date > r.today) continue;
    if (d.eff > 0 || d.gross > 0) worked = true;
    if (d.pairs.length) punches = true;
    const spans = [...d.pairs, ...(d.openIn ? [[d.openIn, Infinity]] : [])].sort((a, b) => a[0] - b[0]);
    let out = null;
    for (const [i, o] of spans) {
      if (out != null && i > out) {
        const at = new Date(out), m = at.getHours() * 60 + at.getMinutes(), length = mins(i - out);
        if ((from <= to ? m >= from && m <= to : m >= from || m <= to) && length > s[`${kind}Minutes`]) list.push({ date: d.date, from: out, to: i, length });
      }
      out = Math.max(out ?? 0, o);
    }
  }
  list.sort((a, b) => a.from - b.from);
  return {
    list, total: list.reduce((x, b) => x + b.length, 0), days: new Set(list.map(b => b.date)).size,
    unknown: worked && !punches, // Keka sent hours but no punch times
  };
}

export function fmt(min, seconds) {
  const total = Math.max(0, Math.round(Math.abs(min) * 60));
  if (seconds) return { h: Math.floor(total / 3600), m: Math.floor(total / 60) % 60, s: total % 60 };
  const r = Math.floor(total / 60 + 1e-6);
  return { h: Math.floor(r / 60), m: r % 60 };
}
export function hm(min) {
  const { h, m } = fmt(min);
  return h && m ? `${h}h ${m}m` : h ? `${h}h` : `${m}m`;
}
export function clockText(t, format, short) {
  const d = new Date(t), h = d.getHours();
  if (format === '24') return `${pad(h)}:${pad(d.getMinutes())}`;
  return `${h % 12 || 12}:${pad(d.getMinutes())}${short ? '' : h < 12 ? ' AM' : ' PM'}`;
}
