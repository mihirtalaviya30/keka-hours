import { DEFAULTS, compute, whatIf, fmt, hm, clockText, fromKey } from './calc.js';
import { COLORS, shades } from './colors.js';

const $ = id => document.getElementById(id);
const put = (el, text) => { if (el.textContent !== text) el.textContent = text; };
const state = { settings: { ...DEFAULTS }, overrides: {}, data: null, sync: null };
const TABS = { today: 'tabToday', month: 'tabMonth', calendar: 'calendar' };
let tab = localStorage.getItem('tab') || 'today';
let view = 'home', editing = null, gridSig = '', last = null;

async function load() {
  const d = await chrome.storage.local.get(['settings', 'overrides', 'data', 'sync', 'consent', 'leavePlan']);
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
  if (!has) { put($('statusText'), 'Hours Left for Keka'); $('dot').hidden = true; $('ask').hidden = state.consent; $('waiting').hidden = !state.consent; return; }
  const ago = Math.floor((now - state.data.at) / 60000);
  const when = ago < 1 ? 'just now' : ago < 60 ? `${ago} min ago` : ago < 1440 ? `${Math.floor(ago / 60)}h ago` : `${Math.floor(ago / 1440)}d ago`;
  if (problem) put($('noticeText'), {
    signin: "Keka needs you to sign in again. New punches won't show until you do.",
    offline: `Can't reach Keka. Showing hours from ${when}.`,
    changed: `Keka sent data this extension can't read. Showing hours from ${when}.`,
  }[state.sync.state] || `Keka returned error ${state.sync.status}. Showing hours from ${when}.`);

  const r = last = compute(state.data.days, s, state.overrides, now);
  const { day, month } = r;
  $('dot').hidden = !day.clockedIn;
  put($('statusText'), day.clockedIn ? 'Clocked in. Counting live until you clock out.' : !day.lastOut ? (day.worked ? 'Clocked out' : 'Not clocked in today') : day.left > 0 ? `Clocked out for ${hm((now - day.lastOut) / 60000)}` : `Clocked out at ${clockText(day.lastOut, s.timeFormat)}`);
  $('reload').title = `Updated ${when}. Click to update now.`;

  const at = clockText(day.doneAt, s.timeFormat), secs = String(fmt(day.left, true).s).padStart(2, '0');
  const tail = w => (s.showSeconds ? `${secs}s ${w}` : w);
  if (day.target <= 0) {
    if (day.worked >= 1) big($('dayLeft'), day.worked); else word($('dayLeft'), day.leave ? 'On leave' : 'Day off');
    put($('dayTail'), day.worked >= 1 ? `worked on ${day.leave ? 'leave' : 'a day off'}` : ''); put($('leaveLabel'), ''); put($('leave'), '');
  } else {
    big($('dayLeft'), day.left);
    put($('dayTail'), tail(day.left > 0 ? 'left' : 'extra'));
    put($('leaveLabel'), day.left <= 0 ? (day.clockedIn ? 'Complete since' : 'Complete') : day.clockedIn ? 'Leave at' : day.worked ? 'Return now, leave at' : 'Start now, leave at');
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
  const n = month.daysLeft, { plan } = r, usual = hm(plan.perDay), wanted = hm(s.avgHours * 60), extra = Math.round(plan.extra);
  put($('paceLabel'), month.left <= 0 ? 'Monthly target complete' : !n ? 'No working days left' : extra < 0 ? 'Spare this month' : 'Extra needed this month');
  put($('pace'), month.left <= 0 || !n ? '' : extra ? hm(Math.abs(extra)) : 'None');

  const goal = s.monthMode === 'fixed' ? `reach ${hm(month.target)}` : `average ${wanted}`;
  $('plan').hidden = !s.showPlan || month.left <= 0 || !n;
  if (!$('plan').hidden) {
    const more = Math.round(plan.extraPerDay), days = n === 1 ? 'today only' : `for ${n} days`;
    if (month.pace > 1440) {
      $('planMain').textContent = `You can't ${goal} this month`;
      $('planSub').textContent = `It would take more than 24h a day ${days}.`;
    } else {
      const strong = Object.assign(document.createElement('b'), { textContent: `${hm(plan.needed)} every day` });
      $('planMain').replaceChildren(`To ${goal}, work `, strong);
      const sum = more > 0 ? `${usual} + ${hm(more)} extra` : more < 0 ? `${hm(-more)} less than ${usual}` : `Your usual ${usual}`;
      const today = day.unit <= 0 ? '' : plan.shareLeft <= 0 ? " Today's share is done." : ` Leave today at ${clockText(plan.leaveAt, s.timeFormat)}.`;
      put($('planSub'), `${sum}, ${days}.${today}`);
    }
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
  $('avgRow').hidden = s.monthMode === 'fixed';
  if (!avgBoxes.includes(document.activeElement)) {
    const f = fmt(s.avgHours * 60);
    $('avgH').value = f.h; $('avgM').value = String(f.m).padStart(2, '0');
  }
  const each = n ? Math.abs(Math.round(plan.extraPerDay)) : 0, over = n === 1 ? 'on the last day' : `each day for ${n} days`;
  $('xMain').className = month.left > 0 && (extra > 0 || !n) ? 'warn' : 'good';
  put($('xMain'), month.left <= 0 ? 'No extra hours needed' : !n ? `${hm(Math.ceil(month.left))} short` : extra > 0 ? `${hm(extra)} extra needed` : extra < 0 ? `${hm(extra)} to spare` : 'No extra hours needed');
  put($('xSub'), month.left <= 0 ? `You have already reached ${hm(month.target)} this month.` : !n ? 'No working days are left this month.'
    : month.pace > 1440 ? `You can't ${goal} this month: it takes more than 24h a day.`
      : extra > 0 ? `To ${goal}, add ${hm(each)} to your ${usual} ${over}.` : extra < 0 ? `You can work ${hm(each)} less than ${usual} ${over}.` : `Work your usual ${usual} ${over} to ${goal}.`);
  const best = r.list.reduce((a, d) => (d.worked > a.worked ? d : a));
  put($('best'), best.worked >= 1 ? hm(best.worked) : 'None yet');
  $('best').title = best.worked >= 1 ? fromKey(best.date).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
  planner(r, now);
  if (s.design === 'tiles') chart(r);
  if (tab === 'calendar' && !s.showCalendar) tab = 'today';
  for (const b of $('tabs').children) {
    b.setAttribute('aria-selected', b.dataset.tab === tab);
    b.hidden = b.dataset.tab === 'calendar' && !s.showCalendar;
    $(TABS[b.dataset.tab]).hidden = b.dataset.tab !== tab;
  }
  const missing = r.list.filter(d => d.missing).length;
  put($('tabs').lastElementChild, missing ? `Calendar (${missing} to fix)` : 'Calendar');
  put($('calHint'), missing ? '? is a missing punch, counted as 0h. Click the day to fix it.' : 'Click a day to mark leave or a holiday, or fix its hours.');

  if (tab === 'calendar') calendar(r);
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
const planBreak = r => (state.leavePlan.date === r.today ? state.leavePlan.breakMin || 0 : 0);
const savePlan = patch => {
  state.leavePlan = { ...state.leavePlan, breakMin: planBreak(last), date: last.today, ...patch };
  render();
  chrome.storage.local.set({ leavePlan: state.leavePlan });
};
function planner(r, now) {
  const { day, month, plan, settings: s } = r, f = s.timeFormat, away = planBreak(r);
  const extra = s.countAs === 'gross' ? 0 : away * 60000;
  const dayAt = day.left > 0 ? upMinute(day.doneAt + extra) : null;
  const paceAt = day.unit > 0 && plan.shareLeft > 0 && plan.needed <= 1440 ? upMinute(plan.leaveAt + extra) : null;
  const time = state.leavePlan.time || hhmm(dayAt || upMinute(now));
  if (document.activeElement !== $('planTime')) $('planTime').value = time;
  if (document.activeElement !== $('planBreak')) $('planBreak').value = away;
  for (const [id, at, label] of [['chipDay', dayAt, `${hm(day.target)} today`], ['chipPace', paceAt, s.monthMode === 'fixed' ? 'Month goal' : `${hm(s.avgHours * 60)} average`]]) {
    $(id).hidden = !at;
    if (!at) continue;
    put($(id), label); $(id).title = `Leave at ${clockText(at, f)}`; $(id).dataset.time = hhmm(at);
    $(id).setAttribute('aria-pressed', hhmm(at) === time);
  }
  $('planRemind').checked = !!state.leavePlan.remind;
  put($('remindLabel'), `Remind me ${s.notifyBeforeMin} min before`);
  const w = whatIf(r, now, time, away);
  if (w.passed) {
    put($('wMain'), `${clockText(w.at, f)} has passed`);
    put($('wDiff'), `You have ${hm(day.worked)} so far. Pick a later time.`); $('wDiff').className = '';
    put($('wRest'), ''); return;
  }
  put($('wMain'), `${hm(w.worked)} today${day.clockedIn ? '' : ', if you clock in now'}`);
  const d = Math.floor(Math.abs(w.diff) + 1e-6);
  put($('wDiff'), day.target <= 0 ? 'Extra, on a day off' : d < 1 ? `Exactly your ${hm(day.target)}` : w.diff > 0 ? `${hm(d)} more than your ${hm(day.target)}` : `${hm(Math.ceil(-w.diff - 1e-6))} short of your ${hm(day.target)}`);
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
for (const id of ['chipDay', 'chipPace']) $(id).onclick = () => savePlan({ time: $(id).dataset.time });
for (const b of $('tabs').children) b.onclick = () => { tab = b.dataset.tab; localStorage.setItem('tab', tab); render(); };
$('tabs').onkeydown = e => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!step) return;
  const all = [...$('tabs').children].filter(b => !b.hidden), next = all[(all.indexOf(e.target) + step + all.length) % all.length];
  next.focus(); next.click();
};
$('csv').onclick = () => {
  const kind = d => (d.leave === 1 ? 'Leave' : d.leave ? 'Half day' : { work: 'Working day', off: 'Day off', holiday: 'Holiday' }[d.kind]);
  const rows = last.list.filter(d => d.date <= last.today).map(d => {
    const f = fmt(d.worked);
    return [d.date, names[d.weekday], kind(d), `${f.h}:${String(f.m).padStart(2, '0')}`, (d.worked / 60).toFixed(2), d.missing ? 'Missing punch' : d.edited ? 'Edited by you' : ''].join(',');
  });
  const url = URL.createObjectURL(new Blob([['Date,Day,Type,Hours (h:mm),Hours (decimal),Note', ...rows].join('\r\n')], { type: 'text/csv' }));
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
  for (const k of ['type', 'hours', 'start', 'breakMin']) if (ov[k] != null) f.elements[k].value = ov[k];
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
function fillSettings() {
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
  if (el.type === 'number' && (el.value === '' || !el.validity.valid)) return; // keep the last valid value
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
