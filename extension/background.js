import { DEFAULTS, compute, whatIf, monthKey, normalizeMonth, clockText, hm, fmt } from './calc.js';

const KEKA = 'https://*.keka.com/*';
const load = async () => {
  const d = await chrome.storage.local.get(['settings', 'overrides', 'data', 'leavePlan']);
  return { settings: { ...DEFAULTS, ...d.settings }, overrides: d.overrides || {}, data: d.data || null, leavePlan: d.leavePlan };
};

let running = null;
const refresh = () => (running ||= doRefresh().finally(() => { running = null; }));

async function doRefresh() {
  // Nothing is read from Keka until the person has agreed in the popup.
  const { consent, data: known } = await chrome.storage.local.get(['consent', 'data']);
  if (!consent && !known) return;
  const { settings } = await load();
  const month = monthKey(Date.now(), settings);
  let result = null, status = 401;

  // An open Keka tab always has the freshest session, so ask it first.
  for (const tab of await chrome.tabs.query({ url: KEKA })) {
    const r = await Promise.race([
      chrome.tabs.sendMessage(tab.id, { type: 'read', month }).catch(() => null),
      new Promise(ok => setTimeout(ok, 15000, null)),
    ]);
    if (r?.ok) { result = r; break; }
    if (r && r.status !== 401) status = r.status;
  }
  if (result) await chrome.storage.session.set({ session: { token: result.token, origin: result.origin } });
  else {
    const { session } = await chrome.storage.session.get('session');
    if (session) {
      try {
        const res = await fetch(`${session.origin}/k/attendance/api/mytime/attendance/summary/${month}-01`, {
          credentials: 'include', signal: AbortSignal.timeout(15000),
          headers: { Accept: 'application/json', Authorization: `Bearer ${session.token}`, 'X-Requested-With': 'XMLHttpRequest' },
        });
        if (res.ok) result = { payload: await res.json(), origin: session.origin };
        else status = res.status;
      } catch { status = 0; }
    }
  }

  const days = result && normalizeMonth(result.payload);
  if (days) await chrome.storage.local.set({ data: { days, month, origin: result.origin, at: Date.now() }, sync: { state: 'ok' } });
  else {
    const state = result ? 'changed' : status === 401 || status === 403 ? 'signin' : status === 0 ? 'offline' : 'error';
    await chrome.storage.local.set({ sync: { state, status } });
  }
  await tick();
}

async function tick() {
  const { settings: s, overrides, data, leavePlan } = await load();
  const now = Date.now();
  if (!data) return chrome.action.setBadgeText({ text: '' });
  const r = compute(data.days, s, overrides, now, leavePlan), { day, month } = r;
  const colon = v => { const { h, m } = fmt(v); return `${h}:${String(m).padStart(2, '0')}`; };
  const text = {
    off: '',
    today: day.target <= 0 ? '' : day.left > 0 ? colon(day.left) : 'Done',
    month: month.left > 0 ? `${Math.ceil(month.left / 60)}h` : 'Done',
    pace: month.left > 0 && r.plan.needed != null ? colon(r.plan.needed) : '',
    leave: day.target > 0 && day.left > 0 && day.clockedIn ? clockText(day.doneAt, s.timeFormat, true) : '',
    worked: colon(day.worked),
  }[s.badge];
  await chrome.action.setBadgeText({ text });
  await chrome.action.setBadgeBackgroundColor({ color: day.target > 0 && day.left <= 0 ? '#1B7F5C' : '#23408F' });
  await chrome.action.setBadgeTextColor({ color: '#FFFFFF' });
  await chrome.action.setTitle({
    title: `Today: ${day.left > 0 ? hm(day.left) + ' left' : 'done'}\nThis month: ${month.left > 0 ? hm(month.left) + ' left' : 'done'}`,
  });

  if (!day.clockedIn) return;
  const { notified } = await chrome.storage.local.get('notified');
  const seen = notified?.date === r.today ? notified : { date: r.today };
  const notes = [];
  if (day.target > 0) {
    if (day.left <= 0) {
      // Only announce it when it has just happened, not hours later when Chrome is reopened.
      if (s.notifyDone && !seen.done && day.left > -15) notes.push(['done', `Today's ${hm(day.target)} is complete`, month.left > 0 ? `${hm(month.left)} left this month.` : 'This month is complete too.']);
    } else if (s.notifyBefore && !seen.before && day.left <= s.notifyBeforeMin) {
      notes.push(['before', `${hm(Math.ceil(day.left))} left today`, `You reach ${hm(day.target)} at ${clockText(day.doneAt, s.timeFormat)}.`]);
    }
  }
  if (leavePlan?.remind && leavePlan.time) {
    const w = whatIf(r, now, leavePlan.time), key = `plan${leavePlan.time}`;
    if (!w.passed && !seen[key] && w.at - now <= s.notifyBeforeMin * 60000) {
      notes.push([key, `Leaving at ${clockText(w.at, s.timeFormat)}`, `You will have worked ${hm(w.worked)} today.`]);
    }
  }
  if (!notes.length) return;
  await chrome.storage.local.set({ notified: { ...seen, ...Object.fromEntries(notes.map(n => [n[0], true])) } });
  for (const [id, title, message] of notes) {
    chrome.notifications.create(`${r.today}-${id}`, { type: 'basic', iconUrl: chrome.runtime.getURL('icons/128.png'), title, message });
  }
}

async function schedule() {
  const { settings: s } = await load();
  const have = await chrome.alarms.get('refresh');
  if (have?.periodInMinutes !== s.refreshMin) await chrome.alarms.create('refresh', { periodInMinutes: s.refreshMin });
  if (!await chrome.alarms.get('tick')) await chrome.alarms.create('tick', { periodInMinutes: 1 });
}

// When Install.bat has put a newer version in the folder, load it. Store installs never differ, so this does nothing there.
async function loadNewVersion() {
  const disk = await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' }).then(r => r.json()).catch(() => null);
  if (!disk?.version || disk.version === chrome.runtime.getManifest().version) return;
  const { reloadedFor } = await chrome.storage.local.get('reloadedFor');
  if (reloadedFor === disk.version) return; // tried once already
  const open = await chrome.runtime.getContexts?.({ contextTypes: ['POPUP'] }) ?? [];
  if (open.length) return;
  await chrome.storage.local.set({ reloadedFor: disk.version });
  chrome.runtime.reload();
}

chrome.alarms.onAlarm.addListener(async a => {
  await (a.name === 'refresh' ? refresh() : tick());
  if (a.name === 'tick') await loadNewVersion();
});
chrome.runtime.onStartup.addListener(async () => { await schedule(); await refresh(); });
// Updates from the Chrome Web Store: say when one is ready, and when it is in place. Clicking the first one installs it.
const updateNote = (title, message) => chrome.notifications.create('update', { type: 'basic', iconUrl: chrome.runtime.getURL('icons/128.png'), title, message });
chrome.runtime.onUpdateAvailable.addListener(async ({ version }) => {
  await chrome.storage.local.set({ update: version });
  updateNote('New version ready', `Click to update Hours Left for Keka to ${version}. Your settings stay.`);
});
chrome.notifications.onClicked.addListener(async id => {
  if (id !== 'update') return;
  const { update } = await chrome.storage.local.get('update');
  if (update && update !== chrome.runtime.getManifest().version) chrome.runtime.reload();
  else chrome.notifications.clear(id);
});

chrome.runtime.onInstalled.addListener(async ({ reason, previousVersion }) => {
  const { version } = chrome.runtime.getManifest();
  await chrome.storage.local.remove('update');
  if (reason === 'update' && previousVersion !== version) updateNote('Updated', `Hours Left for Keka is now version ${version}.`);
  await schedule();
  // Keka tabs that were already open do not have the content script yet.
  for (const tab of await chrome.tabs.query({ url: KEKA })) {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] }).catch(() => {});
  }
  await refresh();
});
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || msg?.type !== 'refresh') return;
  refresh().then(() => reply({ done: true }), () => reply({ done: false }));
  return true;
});
chrome.storage.onChanged.addListener((c, area) => {
  if (area !== 'local' || !(c.settings || c.overrides || c.leavePlan || (c.data && !c.data.newValue))) return;
  if (c.settings) schedule();
  tick();
});
schedule();
