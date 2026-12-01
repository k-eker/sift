// Service worker: follow-up reminders, toolbar badge, auto "No reply", tidy-up, right-click menu.
importScripts('lib/ns.js', 'lib/text.js', 'lib/profile.js', 'lib/salary.js', 'lib/places.js', 'lib/score.js', 'lib/store.js');

const ST = JT.store;
const DASH = chrome.runtime.getURL('ui/dashboard.html');

async function openDashboard(query = '') {
  const tabs = await chrome.tabs.query({ url: `${DASH}*` });
  const url = DASH + query;
  if (tabs[0]) {
    await chrome.tabs.update(tabs[0].id, { active: true, ...(query ? { url } : {}) });
    await chrome.windows.update(tabs[0].windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url });
  }
}

async function tick() {
  const profile = await ST.getProfile();
  const all = Object.values(await ST.getAll());
  const now = Date.now();

  // 1. Applications with no reply after N days → "No reply" (reversible, noted in history).
  for (const j of all) {
    if (j.status !== 'applied' || !j.appliedAt) continue;
    const last = Math.max(...j.history.map((h) => Date.parse(h.at) || 0), Date.parse(j.appliedAt));
    if (now - last > profile.ghostAfterDays * JT.DAY) {
      await ST.setStatus(j.id, 'ghosted', `No reply after ${profile.ghostAfterDays} days (set automatically)`);
    }
  }

  // 2. Forget jobs you only scrolled past (never opened, never acted on) after 21 days.
  const stale = all.filter((j) => j.status === 'new' && !j.detail && !j.notes && now - Date.parse(j.lastSeenAt) > 21 * JT.DAY);
  for (const j of stale) await ST.remove(j.id);

  // 3. Follow-ups due → badge + one notification per job per day.
  const due = all.filter((j) => j.followUpAt && Date.parse(j.followUpAt) <= now && JT.statusById[j.status]?.group === 'active');
  await chrome.action.setBadgeBackgroundColor({ color: '#4338ca' });
  await chrome.action.setBadgeText({ text: due.length ? String(due.length) : '' });
  const { notified = {} } = await chrome.storage.local.get('notified');
  const today = new Date().toISOString().slice(0, 10);
  for (const j of due.slice(0, 3)) {
    if (notified[j.id] === today) continue;
    notified[j.id] = today;
    chrome.notifications.create(`jt-follow:${j.id}`, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title: `Follow up: ${j.company}`,
      message: `${j.title}. Applied ${JT.text.shortDate(j.appliedAt)}, no update since.`,
      priority: 0,
    });
  }
  await chrome.storage.local.set({ notified });
}

// Records saved before the reader understood LinkedIn's newer layout have a section heading as
// the title and "About the job" as the description. Drop them; they're re-read on the next visit.
async function dropBadReads() {
  const all = Object.values(await ST.getAll());
  for (const j of all) {
    if (j.status === 'new' && j.detail && (j.description || '').trim().length < 60) await ST.remove(j.id);
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await dropBadReads();
  await ST.rescoreAll(); // scoring may have changed with the update
  chrome.alarms.create('jt-tick', { periodInMinutes: 60, delayInMinutes: 1 });
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'jt-track', title: 'Track this page as a job', contexts: ['page', 'action'] });
    chrome.contextMenus.create({ id: 'jt-dashboard', title: 'Open job dashboard', contexts: ['action'] });
  });
  tick();
});
chrome.runtime.onStartup.addListener(() => tick());
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'jt-tick') tick(); });
chrome.storage.onChanged.addListener((changes) => {
  // Keep the badge current when statuses change.
  if (Object.keys(changes).some((k) => k.startsWith('job:'))) {
    clearTimeout(globalThis.__jtT);
    globalThis.__jtT = setTimeout(async () => {
      const s = await ST.stats();
      chrome.action.setBadgeText({ text: s.followUpsDue ? String(s.followUpsDue) : '' });
    }, 1500);
  }
});

chrome.notifications.onClicked.addListener((nid) => {
  const id = nid.startsWith('jt-follow:') ? nid.slice(10) : '';
  openDashboard(id ? `#roles?job=${encodeURIComponent(id)}` : '#today');
  chrome.notifications.clear(nid);
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'jt-dashboard') return openDashboard();
  if (info.menuItemId === 'jt-track' && tab) {
    const title = (tab.title || '').split(/\s[|–—-]\s/)[0];
    const q = new URLSearchParams({ add: '1', url: tab.url || '', title });
    openDashboard(`?${q}`);
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type === 'jt:openDashboard') {
    openDashboard(msg.id ? `#roles?job=${encodeURIComponent(msg.id)}` : '').then(() => reply({ ok: true }));
    return true;
  }
  if (msg?.type === 'jt:tick') {
    tick().then(() => reply({ ok: true }));
    return true;
  }
});
