import { DEFAULTS, compute, whatIf, breaks, fmt, hm, clockText, fromKey } from './calc.js';
import { COLORS, shades } from './colors.js';

const $ = id => document.getElementById(id);
const put = (el, text) => { if (el.textContent !== text) el.textContent = text; };
const state = { settings: { ...DEFAULTS }, overrides: {}, data: null, sync: null };
const TABS = { today: 'tabToday', month: 'tabMonth', calendar: 'calendar' };
let tab = localStorage.getItem('tab') || 'today';
let more = localStorage.getItem('more') === '1';
let view = 'home', editing = null, gridSig = '', last = null;

async function load() {
  const d = await chrome.storage.local.get(['settings', 'overrides', 'data', 'sync', 'consent', 'leavePlan', 'update']);
  state.update = d.update && d.update !== chrome.runtime.getManifest().version ? d.update : null;
  state.leavePlan = d.leavePlan || {};
  state.settings = { ...DEFAULTS, ...d.settings };
  state.overrides = d.overrides || {};
  state.data = d.data || null;
  state.sync = d.sync || null;
  state.consent = !!(d.consent || d.data);
}
const saveSettings = patch => {
  state.settings = { ...state.settings, ...patch };
  render();
  return chrome.storage.local.set({ settings: state.settings });
};
const saveDay = (date, value) => {
  const next = { ...state.overrides };
  if (value && Object.keys(value).length) next[date] = value; else delete next[date];
  state.overrides = next;
  render();
  return chrome.storage.local.set({ overrides: next });
};

// One round button per colour, then one to pick any colour.
$('colors').append(...Object.entries(COLORS).map(([key, [name, base]]) => {
  const b = Object.assign(document.createElement('button'), { type: 'button', title: name });
  b.dataset.color = key; b.style.background = base; b.setAttribute('aria-label', name);
  return b;
}));
{
  const own = Object.assign(document.createElement('label'), { id: 'own', title: 'Pick your own colour' });
  const input = Object.assign(document.createElement('input'), { type: 'color', id: 'ownInput' });
  input.setAttribute('aria-label', 'Pick your own colour');
  own.append(input); $('colors').append(own);
  input.oninput = () => { saveSettings({ color: 'custom', customColor: input.value }); if (view === 'settings') fillSettings(); };
}
document.querySelector('select[name=color]').append(...Object.entries(COLORS).map(([k, [name]]) => new Option(name, k)), new Option('Your own', 'custom'));

const dark = matchMedia('(prefers-color-scheme: dark)');
function theme() {
  const t = state.settings.theme;
  const d = document.documentElement.dataset;
  d.theme = t === 'system' ? (dark.matches ? 'dark' : 'light') : t;
  d.design = state.settings.design;
  const { color, customColor, design } = state.settings;
  const base = color === 'custom' ? customColor : (COLORS[color] || COLORS.blue)[1];
  const tone = shades(base, d.theme === 'dark');
  for (const k in tone) document.documentElement.style.setProperty(`--t-${k}`, tone[k]);
  put($('colorName'), design === 'classic' ? 'Classic keeps navy and gold' : color === 'custom' ? 'Your own colour' : (COLORS[color] || COLORS.blue)[0]);
  $('own').style.background = color === 'custom' ? customColor : '';
  if (document.activeElement !== $('ownInput')) $('ownInput').value = customColor;
  for (const [id, key] of [['looks', 'design'], ['colors', 'color'], ['themes', 'theme']]) {
    for (const b of $(id).querySelectorAll(`button[data-${key}]`)) b.setAttribute('aria-pressed', b.dataset[key] === state.settings[key]);
  }
  $('own').classList.toggle('picked', color === 'custom');
  $('colors').hidden = design === 'classic';
}
dark.addEventListener('change', theme);

function big(el, min) {
  const f = fmt(min), parts = f.h ? [[f.h, 'h'], [f.m, 'm']] : [[f.m, 'm']], sig = parts.flat().join('');
  if (el.dataset.sig === sig) return;
  el.dataset.sig = sig;
  el.replaceChildren(...parts.flatMap(([n, u]) => {
    const b = document.createElement('b'), s = document.createElement('small');
    b.textContent = n; s.textContent = u;
    return [b, s];
  }));
}
function bar(el, part, whole, ring) {
  const p = whole > 0 ? Math.min(100, part / whole * 100) : 100;
  el.firstElementChild.style.width = p + '%';
  el.classList.toggle('full', p >= 100);
  ring.classList.toggle('full', p >= 100);
  ring.classList.toggle('none', p <= 0);
  ring.querySelector('.arc').style.strokeDashoffset = 100 - p;
  el.setAttribute('aria-valuenow', Math.round(p));
}
function word(el, text) { el.dataset.sig = ''; put(el, text); }

function render() {
  theme();
  const now = Date.now(), s = state.settings;
  $('home').hidden = view !== 'home';
  $('editor').hidden = view !== 'editor';
  $('settings').hidden = view !== 'settings';
  $('gear').setAttribute('aria-pressed', view === 'settings');

  const has = !!state.data;
  $('empty').hidden = has;
  $('numbers').hidden = !has;
  const problem = has && state.sync && state.sync.state !== 'ok';
  $('notice').hidden = !problem;
  $('update').hidden = !state.update;
  put($('updateText'), `Version ${state.update} is ready.`);
  if (!has) { put($('statusText'), 'Hours Left for Keka'); $('dot').hidden = true; $('ask').hidden = state.consent; $('waiting').hidden = !state.consent; return; }
  const ago = Math.floor((now - state.data.at) / 60000);
  const when = ago < 1 ? 'just now' : ago < 60 ? `${ago} min ago` : ago < 1440 ? `${Math.floor(ago / 60)}h ago` : `${Math.floor(ago / 1440)}d ago`;
  if (problem) put($('noticeText'), {
    signin: "Keka needs you to sign in again. New punches won't show until you do.",
    offline: `Can't reach Keka. Showing hours from ${when}.`,
    changed: `Keka sent data this extension can't read. Showing hours from ${when}.`,
  }[state.sync.state] || `Keka returned error ${state.sync.status}. Showing hours from ${when}.`);

  const r = last = compute(state.data.days, s, state.overrides, now, state.leavePlan);
  const { day, month } = r;
  $('dot').hidden = !day.clockedIn;
  put($('statusText'), day.clockedIn ? 'Clocked in, counting live' : !day.lastOut ? (day.worked ? 'Clocked out' : 'Not clocked in today') : day.left > 0 ? `Clocked out for ${hm((now - day.lastOut) / 60000)}` : `Clocked out at ${clockText(day.lastOut, s.timeFormat)}`);
  put($('freshText'), `Updated ${when}.`);

  const at = clockText(day.doneAt, s.timeFormat), secs = String(fmt(day.left, true).s).padStart(2, '0');
  const tail = w => (s.showSeconds ? `${secs}s ${w}` : w);
  if (day.target <= 0) {
    if (day.worked >= 1) big($('dayLeft'), day.worked); else word($('dayLeft'), day.leave ? 'On leave' : 'Day off');
    put($('dayTail'), day.worked >= 1 ? `worked on ${day.leave ? 'leave' : 'a day off'}` : ''); put($('leaveLabel'), ''); put($('leave'), '');
  } else {
    big($('dayLeft'), day.left);
    put($('dayTail'), tail(day.left > 0 ? 'left' : 'extra'));
    put($('leaveLabel'), day.left <= 0 ? (day.clockedIn ? 'Complete since' : 'Complete') : `${day.clockedIn ? 'Leave at' : day.worked ? 'Return now, leave at' : 'Start now, leave at'}${r.breakLeft >= 1 && s.countAs !== 'gross' ? `, with ${hm(Math.ceil(r.breakLeft - 1e-6))} break` : ''}`);
    put($('leave'), day.left <= 0 && !day.clockedIn ? '' : at);
  }
  bar($('dayBar'), day.worked, day.target, $('dayRing'));
  put($('trackIn'), day.firstIn ? `In at ${clockText(day.firstIn, s.timeFormat)}` : 'Not started');
  put($('dayWorked'), hm(day.worked));
  put($('dayIn'), day.firstIn ? clockText(day.firstIn, s.timeFormat) : 'Not yet');
  put($('dayBreak'), hm(day.brk));
  if (!targetBoxes.includes(document.activeElement)) {
    const f = fmt(day.target);
    $('targetH').value = f.h;
    $('targetM').value = String(f.m).padStart(2, '0');
  }
  $('targetReset').hidden = state.overrides[r.today]?.target == null;

  put($('monthName'), fromKey(r.today).toLocaleDateString('en', { month: 'long' }));
  big($('monthLeft'), month.left);
  put($('monthTail'), month.left > 0 ? 'left' : 'extra');
  const n = month.daysLeft, { plan } = r, usual = hm(plan.perDay), extra = Math.round(plan.extraNow);
  put($('paceLabel'), month.left <= 0 ? 'Monthly target complete' : !n ? 'No working days left' : extra < 0 ? 'Spare this month' : 'Extra needed this month');
  put($('pace'), month.left <= 0 || !n ? '' : extra ? hm(Math.abs(extra)) : 'None');

    const each = n ? Math.abs(Math.round(plan.extraPerDay)) : 0;
  const days = n === 1 ? (day.unit ? 'today' : 'on the last day') : `for ${n} days`;
  const stay = !n || day.unit <= 0 ? '' : plan.shareLeft <= 0 ? " Today's share is done." : ` Leave today at ${clockText(plan.leaveAt, s.timeFormat)}.`;
  put($('avgLabel'), s.monthMode === 'fixed' ? `To reach ${hm(month.target)}` : 'To average');
  $('avg').hidden = s.monthMode === 'fixed';
  if (month.left <= 0) { put($('bMain'), 'Done'); put($('bSub'), `You have already reached ${hm(month.target)} this month.`); }
  else if (!n) { put($('bMain'), `${hm(Math.ceil(month.left))} short`); put($('bSub'), 'No working days are left this month.'); }
  else if (month.pace > 1440) { put($('bMain'), 'Not possible'); put($('bSub'), `It would take more than 24h a day ${days}.`); }
  else {
    put($('bMain'), `${hm(plan.needed)} a day`);
    put($('bSub'), `${!each ? `Your usual ${usual}` : plan.extraPerDay > 0 ? `${usual} + ${hm(each)} extra` : `${hm(each)} less than ${usual}`} ${days}.${stay}`);
  }
  put($('endLabel'), `If ${usual} a day`);
  put($('endAverage'), plan.endAverage == null ? '' : `${hm(plan.endAverage)} avg`);
  $('endAverage').parentElement.title = `Your average at month end if you work ${usual} on every remaining day`;
  bar($('monthBar'), month.worked, month.target, $('monthRing'));
  $('due').style.left = (month.target > 0 ? Math.min(100, Math.max(0, month.due / month.target * 100)) : 0) + '%';
  $('due').hidden = month.left <= 0 || month.due <= 0;
  put($('monthWorked'), hm(month.worked));
  put($('monthTarget'), hm(month.target));
  put($('average'), month.average == null ? 'None yet' : hm(month.average));
  put($('daysLeft'), n ? String(n) : 'None');
  $('daysLeft').title = day.unit ? 'Counting today' : '';
  if (!avgBoxes.includes(document.activeElement)) {
    const f = fmt(s.avgHours * 60);
    $('avgH').value = f.h; $('avgM').value = String(f.m).padStart(2, '0');
  }
  const best = r.list.reduce((a, d) => (d.worked > a.worked ? d : a));
  put($('best'), best.worked >= 1 ? hm(best.worked) : 'None yet');
  $('best').title = best.worked >= 1 ? fromKey(best.date).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
  planner(r, now);
  if (tab === 'month') { chart(r); showBreaks(r, 'lunch'); showBreaks(r, 'tea'); }
  $('more').hidden = !more;
  $('moreBtn').setAttribute('aria-expanded', more);
  for (const b of $('tabs').children) {
    b.setAttribute('aria-selected', b.dataset.tab === tab);
    $(TABS[b.dataset.tab]).hidden = b.dataset.tab !== tab;
  }
  const missing = r.list.filter(d => d.missing).length;
  put($('moreBtn'), more ? 'Hide details' : missing ? `More details (${missing} ${missing === 1 ? 'day' : 'days'} to fix)` : 'More details');
  put($('tabs').lastElementChild, missing ? `Calendar (${missing} to fix)` : 'Calendar');
  put($('calHint'), missing ? '? is a missing punch, counted as 0h. Click the day to fix it.' : 'Click a day to mark leave or a holiday, or fix its hours.');

  if (tab === 'calendar') calendar(r);
}

// Lunch and tea breaks: the month's total, and each one on request.
const breakSig = {};
function showBreaks(r, kind) {
  const s = r.settings, f = s.timeFormat, t = breaks(state.data.days, r, kind), n = t.list.length;
  const clock = x => clockText(fromKey(r.today).setHours(...x.split(':').map(Number)), f);
  put($(kind + 'Total'), t.unknown ? 'Not available' : n ? hm(t.total) : 'None');
  put($(kind + 'Info'), t.unknown ? "Keka didn't send punch times, so breaks can't be counted."
    : `${n ? `${n} ${n === 1 ? 'break' : 'breaks'} on ${t.days} ${t.days === 1 ? 'day' : 'days'}, ${hm(t.total / n)} on average. ` : ''}Counts breaks over ${s[`${kind}Minutes`]}m that start from ${clock(s[`${kind}From`])} to ${clock(s[`${kind}To`])}.`);
  $(kind + 'More').hidden = !n;
  const sig = JSON.stringify(t.list) + f;
  if (sig === breakSig[kind]) return;
  breakSig[kind] = sig;
  $(kind + 'List').replaceChildren(...t.list.slice().reverse().map(b => {
    const li = document.createElement('li');
    for (const text of [fromKey(b.date).toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short' }), `${clockText(b.from, f)} to ${clockText(b.to, f)}`, hm(b.length)]) li.append(Object.assign(document.createElement('span'), { textContent: text }));
    return li;
  }));
}

// The last seven days that count or were worked, against the daily average.
let chartSig = '';
function chart(r) {
  const days = r.list.filter(d => d.date <= r.today && (d.unit > 0 || d.worked >= 1)).slice(-7);
  const goal = r.settings.avgHours * 60, top = Math.max(goal, ...days.map(d => d.worked)) * 1.05;
  const sig = days.map(d => d.date + Math.floor(d.worked)).join() + goal;
  if (sig === chartSig) return;
  chartSig = sig;
  $('bars').style.setProperty('--goal', `${goal / top * 100}%`);
  $('bars').replaceChildren(...days.map(d => {
    const col = document.createElement('div'), b = document.createElement('i'), l = document.createElement('span');
    b.style.height = `${Math.max(2, d.worked / top * 100)}%`;
    if (d.date === r.today) col.className = 'now'; else if (Math.round(d.worked) < goal * d.unit) col.className = 'low';
    l.textContent = names[d.weekday][0];
    col.title = `${names[d.weekday]} ${d.n}: ${hm(d.worked)}`;
    const box = document.createElement('div'); box.append(b); col.append(box, l);
    return col;
  }));
}

// "If I leave at": what a chosen leaving time means for today and for the rest of the month.
const hhmm = t => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const upMinute = t => Math.ceil(t / 60000) * 60000;
const savePlan = patch => {
  state.leavePlan = { ...state.leavePlan, breakMin: last.breakLeft, taken: last.breakTaken, date: last.today, ...patch };
  render();
  chrome.storage.local.set({ leavePlan: state.leavePlan });
};
function planner(r, now) {
  const { day, month, settings: s } = r, f = s.timeFormat, away = Math.ceil(r.breakLeft - 1e-6);
  const time = state.leavePlan.time || hhmm(upMinute(day.left > 0 ? day.doneAt : now));
  if (document.activeElement !== $('planTime')) $('planTime').value = time;
  if (document.activeElement !== $('planBreak')) $('planBreak').value = away;
  $('planRemind').checked = !!state.leavePlan.remind;
  put($('remindLabel'), `Remind me ${s.notifyBeforeMin} min before`);
  const w = whatIf(r, now, time), mine = hm(day.target);
  put($('leaveHead'), `Leaving at ${clockText(w.at, f)}`);
  if (w.passed) {
    put($('wMain'), 'Already passed'); put($('wRest'), 'Pick a later time to see what it means for the month.');
    put($('wDiff'), `You have ${hm(day.worked)} so far. Pick a later time.`); $('wDiff').className = ''; return;
  }
  put($('wMain'), `${hm(w.worked)} today`);
  const d = Math.floor(Math.abs(w.diff) + 1e-6);
  put($('wDiff'), (day.target <= 0 ? 'Extra, on a day off' : d < 1 ? `Exactly your ${mine}` : w.diff > 0 ? `${hm(d)} more than your ${mine}` : `${hm(Math.ceil(-w.diff - 1e-6))} short of your ${mine}`) + (day.clockedIn ? '' : ', if you clock in now'));
  $('wDiff').className = day.target > 0 && w.diff < -1e-6 ? 'warn' : 'good';
  const goal = s.monthMode === 'fixed' ? `reach ${hm(month.target)}` : `average ${hm(s.avgHours * 60)}`;
  put($('wRest'), w.short <= 0 ? 'Your monthly target would be complete.' : !w.restDays ? `The month would end ${hm(Math.ceil(w.short))} short, at an average of ${hm(w.average)}.`
    : w.needed > 1440 ? `You couldn't ${goal} this month.` : `Then work ${hm(w.needed)} a day for ${w.restDays} more ${w.restDays === 1 ? 'day' : 'days'} to ${goal}.`);
}
$('planTime').oninput = e => { if (e.target.value) savePlan({ time: e.target.value }); };
$('planTime').onblur = () => setTimeout(render);
$('planBreak').onfocus = e => e.target.select();
$('planBreak').oninput = e => { if (/^\d{0,3}$/.test(e.target.value)) savePlan({ breakMin: +e.target.value }); };
$('planBreak').onblur = () => setTimeout(render);
$('planRemind').onchange = e => savePlan({ remind: e.target.checked, time: $('planTime').value });
$('updateNow').onclick = () => chrome.runtime.reload();
$('moreBtn').onclick = () => { more = !more; localStorage.setItem('more', more ? '1' : '0'); render(); };
for (const b of $('tabs').children) b.onclick = () => { tab = b.dataset.tab; localStorage.setItem('tab', tab); render(); };
$('tabs').onkeydown = e => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!step) return;
  const all = [...$('tabs').children].filter(b => !b.hidden), next = all[(all.indexOf(e.target) + step + all.length) % all.length];
  next.focus(); next.click();
};
$('csv').onclick = () => {
  const kind = d => (d.leave === 1 ? 'Leave' : d.leave ? 'Half day' : { work: 'Working day', off: 'Day off', holiday: 'Holiday' }[d.kind]);
  const onDay = { lunch: {}, tea: {} };
  for (const kind in onDay) for (const b of breaks(state.data.days, last, kind).list) onDay[kind][b.date] = (onDay[kind][b.date] || 0) + b.length;
  const rows = last.list.filter(d => d.date <= last.today).map(d => {
    const f = fmt(d.worked);
    return [d.date, names[d.weekday], kind(d), `${f.h}:${String(f.m).padStart(2, '0')}`, (d.worked / 60).toFixed(2), Math.floor(onDay.lunch[d.date] || 0), Math.floor(onDay.tea[d.date] || 0), d.missing ? 'Missing punch' : d.edited ? 'Edited by you' : ''].join(',');
  });
  const url = URL.createObjectURL(new Blob([['Date,Day,Type,Hours (h:mm),Hours (decimal),Lunch break (min),Tea break (min),Note', ...rows].join('\r\n')], { type: 'text/csv' }));
  Object.assign(document.createElement('a'), { href: url, download: `hours-${last.today.slice(0, 7)}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
};

function calendar(r) {
  const cells = r.list.map(d => {
    const now = d.date === r.today, past = d.date < r.today;
    const { h, m } = fmt(d.worked);
    let text = d.worked >= 1 ? `${h}:${String(m).padStart(2, '0')}` : '';
    const cls = [];
    if (now) cls.push('now');
    if (d.edited) cls.push('edited');
    if (!d.unit) cls.push('free');
    if (!text) text = d.leave === 1 ? 'Leave' : d.kind === 'holiday' ? 'Hol' : d.kind === 'off' ? 'Off' : d.missing ? '?' : past ? '0:00' : d.leave ? 'Half' : '';
    if (d.missing) cls.push('missing');
    else if (past && d.unit) cls.push(Math.round(d.worked) >= Math.round(r.settings.avgHours * 60 * d.unit) ? 'ok' : 'short');
    return { d, text, cls: cls.join(' ') };
  });
  const sig = JSON.stringify(cells.map(c => [c.d.date, c.text, c.cls]));
  if (sig === gridSig) return;
  gridSig = sig;
  const lead = (cells[0].d.weekday + 6) % 7;
  $('grid').replaceChildren(...cells.map(({ d, text, cls }, i) => {
    const b = document.createElement('button'), n = document.createElement('span'), v = document.createElement('strong');
    b.type = 'button'; b.className = cls;
    if (!i) b.style.gridColumnStart = lead + 1;
    n.textContent = d.n; v.textContent = text;
    b.append(n, v);
    const name = fromKey(d.date).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' });
    b.title = d.missing ? `${name}: a punch is missing. Click to enter the hours.` : `${name}. Click to edit.`;
    b.setAttribute('aria-label', `${name}, ${d.missing ? 'punch missing' : text || 'upcoming'}, edit`);
    b.onclick = () => openDay(d.date, name);
    return b;
  }));
}

function openDay(date, name) {
  editing = date; view = 'editor';
  const f = $('editor'), ov = state.overrides[date] || {}, when = date === last.today ? 'today' : date < last.today ? 'past' : 'future';
  f.reset();
  put($('edTitle'), name);
  for (const el of f.querySelectorAll('[data-for]')) el.hidden = el.dataset.for !== when;
  for (const k of ['type', 'start', 'breakMin']) if (ov[k] != null) f.elements[k].value = ov[k];
  if (ov.hours != null) { const t = fmt(ov.hours * 60); f.elements.hoursH.value = t.h; f.elements.hoursM.value = t.m; }
  $('edReset').hidden = !state.overrides[date];
  render(); scrollTo(0, 0);
}
const home = () => { view = 'home'; editing = null; render(); scrollTo(0, 0); };
$('editor').onsubmit = e => {
  e.preventDefault();
  const v = {};
  for (const el of $('editor').elements) {
    if (!el.name || el.value === '' || el.closest('[hidden]')) continue;
    v[el.name] = el.type === 'number' ? +el.value : el.value;
  }
  const { hoursH, hoursM } = v;
  delete v.hoursH; delete v.hoursM;
  if (hoursH != null || hoursM != null) v.hours = Math.min(24, (hoursH || 0) + (hoursM || 0) / 60);
  const target = state.overrides[editing]?.target;
  if (target != null) v.target = target;
  saveDay(editing, v); home();
};
$('edCancel').onclick = home;
$('edReset').onclick = () => { saveDay(editing, null); home(); };

// Today's target is typed in directly and saved on Enter, on clicking away, or on closing the popup.
const targetBoxes = [$('targetH'), $('targetM')];
function readTarget() {
  const [h, m] = targetBoxes.map(b => b.value.trim());
  if (!/^\d{1,2}$/.test(h) || !/^\d{0,2}$/.test(m)) return null;
  const total = +h * 60 + +m;
  return +m < 60 && total > 0 && total <= 1440 ? total : null;
}
let typed = false;
function saveTarget() {
  const total = typed ? readTarget() : null;
  typed = false;
  $('target').classList.remove('bad');
  if (total != null) saveDay(last.today, { ...state.overrides[last.today], target: total / 60 });
}
for (const box of targetBoxes) {
  box.onfocus = () => box.select();
  box.oninput = () => { typed = true; $('target').classList.toggle('bad', readTarget() == null); };
  box.onkeydown = e => { if (e.key === 'Enter') box.blur(); };
  box.onblur = e => { if (!targetBoxes.includes(e.relatedTarget)) { saveTarget(); setTimeout(render); } };
}
addEventListener('pagehide', saveTarget);
// The monthly average can be typed in the Month tab too. It saves in the same way.
const avgBoxes = [$('avgH'), $('avgM')];
let avgTyped = false;
const readAvg = () => {
  const [h, m] = avgBoxes.map(b => b.value.trim()), total = +h * 60 + +m;
  return /^\d{1,2}$/.test(h) && /^\d{0,2}$/.test(m) && +m < 60 && total >= 15 && total <= 1440 ? total : null;
};
function saveAvg() {
  const total = avgTyped ? readAvg() : null;
  avgTyped = false;
  $('avg').classList.remove('bad');
  if (total != null) saveSettings({ avgHours: total / 60 });
}
for (const box of avgBoxes) {
  box.onfocus = () => box.select();
  box.oninput = () => { avgTyped = true; $('avg').classList.toggle('bad', readAvg() == null); };
  box.onkeydown = e => { if (e.key === 'Enter') box.blur(); };
  box.onblur = e => { if (!avgBoxes.includes(e.relatedTarget)) { saveAvg(); setTimeout(render); } };
}
addEventListener('pagehide', saveAvg);
$('targetReset').onclick = () => {
  const { target, ...rest } = state.overrides[last.today] || {};
  saveDay(last.today, rest);
};

const form = $('settings');
form.onsubmit = e => e.preventDefault();
form.elements.dayStartHour.append(...Array.from({ length: 13 }, (_, h) => new Option(h ? `${h % 12 || 12}:00 ${h < 12 ? 'AM' : 'PM'}` : 'Midnight', h)));
const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], order = [1, 2, 3, 4, 5, 6, 0];
$('weekdays').append(...order.map(d => Object.assign(document.createElement('span'), { textContent: names[d] })));
$('wd').append(...order.map(d => {
  const b = Object.assign(document.createElement('button'), { type: 'button', textContent: names[d] });
  b.dataset.d = d;
  b.onclick = () => {
    const w = new Set(state.settings.weekdays);
    if (w.has(d)) w.delete(d); else w.add(d);
    saveSettings({ weekdays: [...w].sort() }); reveal();
  };
  return b;
}));
// Settings measured in hours are typed as hours and minutes: [name, least, most] in minutes.
const hmFields = [['dailyHours', 15, 1440], ['monthFixedHours', 60, 44640], ['carryHours', -12000, 12000]].map(([name, min, max]) => {
  const box = form.querySelector(`[data-hm=${name}]`), [h, m] = box.querySelectorAll('input');
  let dirty = false;
  const read = () => {
    const a = h.value.trim(), b = m.value.trim();
    if (!(min < 0 ? /^-?\d{1,3}$/ : /^\d{1,3}$/).test(a) || !/^\d{0,2}$/.test(b) || +b > 59) return null;
    const total = (Math.abs(+a) * 60 + +b) * (a.startsWith('-') ? -1 : 1);
    return total >= min && total <= max ? total : null;
  };
  const show = () => {
    const v = state.settings[name] * 60, f = fmt(v);
    h.value = (v < 0 ? '-' : '') + f.h; m.value = String(f.m).padStart(2, '0');
    box.classList.remove('bad');
  };
  const save = () => {
    const total = dirty ? read() : null;
    dirty = false;
    // The one "Hours per day" sets both the normal day and the average to aim for.
    if (total != null) saveSettings(name === 'dailyHours' ? { dailyHours: total / 60, avgHours: total / 60 } : { [name]: total / 60 });
    show();
  };
  for (const el of [h, m]) {
    el.onfocus = () => el.select();
    el.oninput = e => { e.stopPropagation(); dirty = true; box.classList.toggle('bad', read() == null); };
    el.onkeydown = e => { if (e.key === 'Enter') el.blur(); };
    el.onblur = e => { if (e.relatedTarget !== h && e.relatedTarget !== m) save(); };
  }
  addEventListener('pagehide', () => { if (dirty) save(); });
  return show;
});
function fillSettings() {
  for (const show of hmFields) show();
  for (const el of form.elements) {
    if (!(el.name in DEFAULTS)) continue;
    if (el.type === 'checkbox') el.checked = state.settings[el.name];
    else el.value = el.type === 'number' ? +(+state.settings[el.name]).toFixed(3) : state.settings[el.name];
  }
  reveal();
}
function reveal() {
  for (const el of form.querySelectorAll('[data-if]')) {
    const [k, v] = el.dataset.if.split('=');
    el.hidden = !v.split('|').includes(String(state.settings[k]));
  }
  put($('wdLegend'), state.settings.workdaysFrom === 'keka' ? "Working days, for dates Keka doesn't list" : 'Working days');
  for (const b of $('wd').children) b.setAttribute('aria-pressed', state.settings.weekdays.includes(+b.dataset.d));
}
form.oninput = e => {
  const el = e.target;
  if (!(el.name in DEFAULTS)) return;
  if (['number', 'time'].includes(el.type) && (el.value === '' || !el.validity.valid)) return; // keep the last valid value
  const v = el.type === 'checkbox' ? el.checked : typeof DEFAULTS[el.name] === 'number' ? +el.value : el.value;
  saveSettings({ [el.name]: v }); reveal();
};
form.onchange = e => { if (e.target.type === 'number' && !(e.target.value !== '' && e.target.validity.valid)) fillSettings(); };
$('defaults').onclick = () => { saveSettings({ ...DEFAULTS }); fillSettings(); };
$('clear').onclick = async () => {
  if ($('clear').dataset.sure !== '1') { $('clear').dataset.sure = '1'; put($('clear'), 'Click again to clear'); return; }
  await chrome.storage.session.clear();
  await chrome.storage.local.clear();
  $('clear').dataset.sure = ''; put($('clear'), 'Clear all data');
  await load(); fillSettings(); home();
};

$('palette').onclick = () => {
  $('looks').hidden = !$('looks').hidden;
  $('palette').setAttribute('aria-expanded', !$('looks').hidden);
};
$('looks').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  const key = ['design', 'color', 'theme'].find(k => b.dataset[k]);
  saveSettings({ [key]: b.dataset[key] });
  if (view === 'settings') fillSettings();
};
$('gear').onclick = () => { if (view === 'settings') home(); else { view = 'settings'; fillSettings(); render(); scrollTo(0, 0); } };
const openKeka = () => chrome.tabs.create({ url: state.data?.origin ? `${state.data.origin}/#/me/attendance/logs` : 'https://app.keka.com' });
$('agree').onclick = async () => {
  await chrome.storage.local.set({ consent: true });
  await refresh();
  if (!state.data) openKeka();
};
$('openKeka').onclick = $('connect').onclick = openKeka;
async function refresh() {
  $('reload').classList.add('busy');
  await chrome.runtime.sendMessage({ type: 'refresh' }).catch(() => {});
  $('reload').classList.remove('busy');
}
$('reload').onclick = refresh;

chrome.storage.onChanged.addListener(async (_c, area) => { if (area === 'local') { await load(); render(); } });
await load();
if (location.search === '?settings') { document.body.classList.add('tab'); view = 'settings'; fillSettings(); }
render();
setInterval(render, 1000);
refresh();
