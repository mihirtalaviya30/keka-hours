// Runs on Keka pages. Reads your own attendance with the session you are already signed in to.
(() => {
  const token = () => { try { return localStorage.getItem('access_token'); } catch { return null; } };

  async function read(month) {
    const t = token();
    if (!t) return { ok: false, status: 401 };
    try {
      const res = await fetch(`${location.origin}/k/attendance/api/mytime/attendance/summary/${month}-01`, {
        credentials: 'include',
        headers: { Accept: 'application/json', Authorization: `Bearer ${t}`, 'X-Requested-With': 'XMLHttpRequest' },
      });
      if (!res.ok) return { ok: false, status: res.status };
      return { ok: true, payload: await res.json(), token: t, origin: location.origin };
    } catch { return { ok: false, status: 0 }; }
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg?.type !== 'read') return;
    read(msg.month).then(reply);
    return true;
  });

  const ready = () => { try { chrome.runtime.sendMessage({ type: 'refresh' }).catch(() => {}); } catch { /* extension was reloaded */ } };

  // Keka may still be signing in when the page opens, so wait for the session.
  let tries = 0;
  (function wait() {
    if (token()) ready();
    else if (++tries < 60) setTimeout(wait, 1000);
  })();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && token()) ready(); });
  // Update shortly after a web clock-in or clock-out.
  document.addEventListener('click', e => {
    const label = e.target?.closest?.('button, a')?.textContent || '';
    if (/clock[\s-]*(in|out)/i.test(label)) { setTimeout(ready, 3000); setTimeout(ready, 9000); }
  }, true);
})();
