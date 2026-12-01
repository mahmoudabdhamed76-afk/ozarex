'use strict';

const CACHE      = 'erp-v3.90';   // bump on every release that changes a cached file (5.14 الإشعار بيفتح الحركة نفسها)
// relative to the SW scope, so it also works when the app lives under APP_PATH
const APP_SHELL  = ['./', './index.html', './manifest.json', './css/aurum.css', './css/ads.css', './js/core/api.js', './js/core/auth.js', './js/core/store.js', './js/core/offline.js', './js/core/sync.js', './js/core/app.js', './js/utils/format.js', './js/core/session.js', './js/core/ui.js', './js/core/navigation.js', './js/core/startup.js', './js/core/badges.js', './js/core/boot.js', './js/core/search.js', './js/core/notifications.js', './js/aurum.js', './js/glowchart.js', './js/stockhub.js', './js/stockcount.js', './js/debts.js', './js/business.js', './js/custody.js', './js/axcore.js', './js/rules.js', './js/forecast.js', './js/purchases.js', './js/xlsx.js', './js/credit.js', './js/monthly.js', './js/notify.js', './js/approvals.js', './js/security.js', './js/aging.js', './js/cheques.js', './js/profit.js', './js/purchase.js', './js/requests.js', './js/isscards.js', './js/users.js', './js/assistant.js', './js/papermeter.js', './js/ticker.js', './js/cabfig.js', './js/pulsescene.js', './js/mhome.js', './js/marker.js', './js/picker.js', './js/auditx.js', './js/fxtape.js', './js/forcepw.js', './js/centerstmt.js', './js/centerfile.js', './js/navsmart.js', './js/deskmore.js', './js/aibot.js', './js/adscore.js', './js/adsadmin.js', './js/settingsx.js', './js/sales.js', './js/glassnav.js', './js/branchstats.js', './js/branches.js', './js/returns.js', './js/cashbook.js', './js/finance.js', './js/finadvisor.js', './js/fulusi.js', './js/actcard.js', './js/pushx.js', './js/consumables.js', './js/hangar3d.js', './vendor/three.module.min.js', './js/staffadmin.js', './js/clients.js', './vendor/qrcode.js', './vendor/leaflet/leaflet.js', './vendor/leaflet/leaflet.css', './vendor/gsap.min.js', './vendor/hairline.js',
                    './fonts/fonts.css', './vendor/chart.umd.js', './vendor/modern-screenshot.js',
                    './icons/logo-square.png'];
const DB_NAME    = 'erp-offline';
const QUEUE_STORE = 'sync_queue';
const SNAP_STORE  = 'data_snapshot';

/* ── Install: cache app shell ── */
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(APP_SHELL).catch(() => {}))
  );
});

/* ── Activate: drop caches from older versions, then claim clients ── */
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('erp-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* ── Fetch: serve from cache when offline ── */
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);

  // Only intercept same-origin GET requests for app shell
  if (e.request.method !== 'GET') return;
  if (url.pathname.includes('/api/')) return; // never cache API
  if (url.pathname.includes('/tiles/')) return; // 4.81 · map tiles: the browser's own cache keeps them
  if (/\/p\/[A-Za-z0-9]+\/?$/.test(url.pathname)) return; // a center's live link — always fresh
  if (/^\/(k|v|h)\//.test(url.pathname)) return; // 4.90 · حالات المرضى (center + patient pages) — always live, never the ERP shell
  if (/\/staff(\/|$)/.test(url.pathname)) return; // 4.60 · the employees' own page — always fresh, never the ERP shell
  if (url.origin !== self.location.origin) return;

  // Pages: network-first so a new release shows immediately; cache only when offline
  if (e.request.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/')) {
    /* 4.13 · a weak signal must not leave a blank screen: after 4 s the saved copy opens,
       and the fresh one is still saved for next time */
    const fromCache = () => caches.match(e.request).then(r => r || caches.match('./index.html'));
    const net = fetch(e.request).then(res => {
      if (res && res.status === 200) { const clone = res.clone(); caches.open(CACHE).then(c => c.put(e.request, clone)); }
      return res;
    });
    e.respondWith(new Promise(resolve => {
      let done = false;
      const t = setTimeout(() => { fromCache().then(r => { if (!done && r) { done = true; resolve(r); } }); }, 4000);
      net.then(res => {
        if (done) return;
        if (res && res.status >= 500) return fromCache().then(r => { done = true; clearTimeout(t); resolve(r || res); });
        done = true; clearTimeout(t); resolve(res);
      }).catch(() => fromCache().then(r => { if (!done) { done = true; clearTimeout(t); resolve(r || Response.error()); } }));
    }));
    return;
  }

  e.respondWith(
    caches.match(e.request).then(cached => {
      const networkFetch = fetch(e.request)
        .then(res => {
          if (res && res.status === 200 && res.type !== 'opaque') {
            const clone = res.clone();
            caches.open(CACHE).then(c => c.put(e.request, clone));
          }
          return res;
        })
        .catch(() => cached); // offline fallback
      return cached || networkFetch;
    })
  );
});

/* ── Background Sync: flush queue when online ── */
self.addEventListener('sync', e => {
  if (e.tag === 'erp-sync') {
    e.waitUntil(flushQueue());
  }
});

/* ── Message from page: queue an API call ── */
self.addEventListener('message', e => {
  if (e.data?.type === 'QUEUE_SAVE') {
    queueSave(e.data.payload).then(() => {
      e.ports[0]?.postMessage({ ok: true });
      // Try immediate flush
      flushQueue();
    });
  }
  if (e.data?.type === 'FLUSH_NOW') {
    flushQueue().then(result => {
      e.ports[0]?.postMessage(result);
    });
  }
});

/* ── IndexedDB helpers ── */
function openDB() {
  return new Promise((res, rej) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = e => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(QUEUE_STORE))
        db.createObjectStore(QUEUE_STORE, { keyPath: 'id', autoIncrement: true });
      if (!db.objectStoreNames.contains(SNAP_STORE))
        db.createObjectStore(SNAP_STORE, { keyPath: 'key' });
    };
    req.onsuccess = e => res(e.target.result);
    req.onerror  = () => rej(req.error);
  });
}

async function queueSave(payload) {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    tx.objectStore(QUEUE_STORE).add({ payload, ts: Date.now() });
    tx.oncomplete = res;
    tx.onerror = () => rej(tx.error);
  });
}

async function getQueue() {
  const db = await openDB();
  return new Promise((res, rej) => {
    const req = db.transaction(QUEUE_STORE).objectStore(QUEUE_STORE).getAll();
    req.onsuccess = () => res(req.result || []);
    req.onerror   = () => rej(req.error);
  });
}

/* 4.7 · each queued item is ONE change (record-level), sent in order to
   /api/ops with the session cookie. The server skips an item it already has
   (opId), so the page and this worker can't apply the same change twice. */
async function removeItem(key) {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    tx.objectStore(QUEUE_STORE).delete(key);
    tx.oncomplete = res;
    tx.onerror = () => rej(tx.error);
  });
}
let _flushing = false;
async function flushQueue() {
  if (_flushing) return { flushed: 0, busy: true };
  _flushing = true;
  let sent = 0; const codes = [];
  try {
    const items = await getQueue();
    for (const it of items) {
      if (!it.ops) { await removeItem(it.id); continue; }       // old full-copy item (before 4.7)
      const res = await fetch(new URL('./api/ops', self.registration.scope).href, {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-Offline-Sync': '1', 'X-Branch': it.branch || 'main' },   // 4.32 · each change goes to the branch it was made in
        body: JSON.stringify({ ops: it.ops, opId: it.opId })
      });
      codes.push(res.status);
      if (res.status === 401) break;                             // needs login — the page will retry
      if (!res.ok && res.status !== 403) break;                  // server problem — try later
      await removeItem(it.id);                                   // done (or refused by the rules)
      sent++;
    }
    if (sent) {
      const clients = await self.clients.matchAll({ type: 'window' });
      clients.forEach(c => c.postMessage({ type: 'SYNC_COMPLETE', ts: Date.now(), sent, codes }));
    }
    return { flushed: sent, ok: true };
  } catch (e) {
    return { flushed: sent, error: e.message };
  } finally { _flushing = false; }
}

/* ── 4.39 · push notifications: the daily summary, a shortage on a daily close, an expense waiting for the admin ── */
self.addEventListener('push', e => {
  let m;
  try { m = e.data ? e.data.json() : {}; } catch (_) { m = { title: 'Ozarex', body: e.data ? e.data.text() : '' }; }
  const title = m.title || 'Ozarex';
  /* 4.96 · the number on the app icon (home screen): how many came since the app was last opened */
  const badge = (m.badge > 0 && self.navigator && self.navigator.setAppBadge) ? self.navigator.setAppBadge(m.badge).catch(() => {}) : Promise.resolve();
  const tell = self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => list.forEach(c => c.postMessage({ type: 'ax-push', badge: m.badge || 0 }))).catch(() => {});
  e.waitUntil(Promise.all([badge, tell, self.registration.showNotification(title, {
    body: m.body || '', icon: './icons/icon-192.png', badge: './icons/favicon-32.png', tag: m.tag || undefined, renotify: !!m.tag,
    dir: 'rtl', lang: 'ar', vibrate: [120, 60, 120], requireInteraction: !!m.urgent, data: { url: m.url || './' }
  })]));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const target = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const c = list.find(w => w.url.startsWith(self.registration.scope));
    if (c) { c.postMessage({ type: 'ax-go', url: target }); return c.focus(); }
    return self.clients.openWindow(target);
  }));
});

