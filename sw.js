/* ======================================================================
   Echo Nexus — service worker.  v49 (16 Sep 2026)

   Its one job: make the apps open quickly, and open at all with no signal.
   It caches the SHELL (the pages, icons, manifests). It never caches clinic
   data — the apps keep their own copy of that, read through the relay.

   NETWORK FIRST AGAIN, WITH A SHORT FUSE (v49). v48 showed the saved page
   first and fetched the new one in the background, so an upload only
   appeared on the SECOND open - and felt slow to come live. Now:
     - the page is asked for fresh every open, bypassing the browser's own
       10-minute cache of GitHub's files (cache: 'no-cache'), so an upload
       shows on the very next open;
     - if the network has not answered within 2.5 seconds (weak signal), the
       saved copy is shown instead, so a bad signal never means a long white
       screen;
     - with no signal at all, the saved copy, as before.

   EACH PAGE IS ITS OWN PAGE (v47, kept). lite.html and admin.html are cached
   under their own paths; asking for one never returns the other.

   CACHE_VERSION is bumped WITH EVERY APP RELEASE (owner's call, v50), named
   for the app version it ships with - a new worker installing is a second,
   independent way for a phone to take the new pages.

   Bump CACHE_VERSION whenever this file or the icons change, too. The old cache
   is deleted on activate, so nothing accumulates on the phone.
   ====================================================================== */
const CACHE_VERSION = 'echo-nexus-5.42';  // 5.42 (19 Dec 2026): admin - a payment cancelled on a later day comes off its own day's total; 5.41 (9 Dec 2026): the online tab names the platform (Online · Kraya) on lite, reception, iPad and admin; 5.40 (9 Dec 2026): an online booking's second tag (Patient / Check ID / Number on file) on lite, reception, iPad and admin; 5.39 (7 Dec 2026): the online booking tab on lite, reception, iPad and admin; 5.38 (17 Nov 2026): the phone keeps the notifications it gets, 90 days - the admin app lists them under its bell; 5.37 (10 Nov 2026): the Calls tab's HubSpot dots and not answered; 5.36 (10 Nov 2026): the Calls tab is quicker; 5.35 (9 Nov 2026): silenced missed calls not red on the Calls tab; 5.34 (9 Nov 2026): the Calls tab shows HubSpot; 5.33 (9 Nov 2026): lite and admin got a Calls tab; one number across all five apps - lite, reception, ipad, admin, files - and this file (5.30: marks from the phones - lite, reception, iPad, admin; 5.29: Echo Files - leave on mobile data and before a punch, quicker leave calls, closed days greyed; 5.28: Echo Files tidied, a Leave button, first-half leave - files.html and this file only; 5.27: audit fixes - Move sheet marks taken times, admin sees phone changes, intraoral small pictures; 5.25: Move… and Cancel booking from the phones; 5.24: Echo Files says "Leave" when My attendance is off; 5.23: admin says Discomfort / Pain; 5.22: Echo Files shows leaving early; 5.21: Intraoral button beside RVG on lite, reception, ipad and admin; 5.16: Echo Files redesign - photos first, attendance and leave behind the fingerprint, back works; 5.15: Echo Files day off; 5.11, audit L24: ipad and files had joined)
const PAGE_FUSE_MS = 2500;
/* Which app this phone runs. lite.html and admin.html share one worker
   because they share a folder, so when a notification is tapped with no
   window open there is otherwise no way to know which page to open. The
   worker notes whichever page it last served and opens that one. */
const LAST_APP = '/__lastapp';
/* A CACHE OF ITS OWN, NOT THE VERSIONED ONE (v62). It was kept in the
   versioned cache, which `activate` deletes on every release - so after an
   update the worker forgot which app this phone runs, and a notification
   tapped before the app was next opened launched lite.html. On the owner's
   phone that is a setup screen, and worse, that launch then recorded
   lite.html as the answer for ever after. This cache is never deleted. */
const LAST_APP_CACHE = 'echo-nexus-lastapp';
/* ONLY THE REAL PAGE IS EVER SAVED AS THE APP (4.75, audit L11). A cafe or
   hotel Wi-Fi answers every address with its own login page - by a redirect,
   or as an error - and the worker saved whatever came back "ok" as the app:
   the next open, with no signal, showed the login page instead of Echo. Now
   only a plain 200 from this site itself, not redirected, is kept; anything
   else is not saved, and a saved copy is shown in its place. */
function goodPage(res){ return !!(res && res.status === 200 && res.type === 'basic' && !res.redirected); }
/* Every app this folder serves (4.75: the iPad was missing - a notification
   tapped on the iPad opened another app). */
const APP_PAGE = /(?:admin|lite|reception|ipad)\.html$/;
/* files.html (Echo Files) is NOT in APP_PAGE, by design (5.11, audit L24):
   it has no in-app "new version" check, so it is fetched network-first with
   the 2.5-s fuse and updates on the very next open with a signal; offline it
   shows the saved page, which then says "No connection" - never a stale list. */

const SHELL = [
  './lite.html',
  './admin.html',
  './reception.html',
  './reception.webmanifest',
  './ipad.html',
  './ipad.webmanifest',
  './files.html',          // 5.10: Echo Files, the staff phones
  './files.webmanifest',
  './admin.webmanifest',
  './lite.webmanifest',
  './icon-192.png',
  './icon-badge.png',
  './icon-notify.png',
  './icon-512.png',
  './icon-maskable-192.png',
  './icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    /* addAll fails the whole install if any one file 404s. Each is added
       individually instead: a missing icon should not leave the app with no
       offline support at all. */
    await Promise.all(SHELL.map(url =>
      cache.add(new Request(url, { cache: 'reload' })).catch(() => {})
    ));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.map(n => (n === CACHE_VERSION || n === LAST_APP_CACHE) ? null : caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if(req.method !== 'GET') return;

  const url = new URL(req.url);

  /* Anything from another origin - the relay on script.google.com above
     all - is never touched. Clinic data must come live from the relay, and a
     cached answer could show one key's data after the key had changed. */
  if(url.origin !== self.location.origin) return;

  const isPage = req.mode === 'navigate'
    || (req.destination === 'document')
    || url.pathname.endsWith('.html')
    || url.pathname.endsWith('/');

  if(isPage){
    const pageKey = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
    if(APP_PAGE.test(url.pathname)){
      event.waitUntil(caches.open(LAST_APP_CACHE).then(c =>
        c.put(LAST_APP, new Response(url.pathname.split('/').pop()))).catch(() => {}));
    }
    /* ?fresh=... is the app itself asking for the newest page (the version
       check, or the version tap). It waits for the network - no fuse - and
       what arrives becomes the saved copy if it is the real page (4.75). */
    const wantsFresh = url.searchParams.has('fresh');
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_VERSION);
      /* A NEW ADDRESS EVERY TIME (v51). GitHub's servers and some internet
         providers keep a page for ~10 minutes; asking for the same address
         could be handed that older copy even with no-cache. A unique query
         can only be answered by the newest file. */
      const bust = url.pathname + '?_=' + Date.now();
      const fresh = fetch(bust, { cache: 'no-store', credentials: 'same-origin' }).then(res => {
        if(goodPage(res)) cache.put(pageKey, res.clone());
        return res;
      }).catch(() => null);
      if(wantsFresh){
        const res = await fresh;
        return res || new Response('', { status: 504 });
      }
      /* EVERY APP OPENS FROM ITS SAVED COPY AT ONCE (reception 4.51, lite and
         admin 4.61, owner's call; the iPad, left out, joined 4.75). No 2.5-second wait on GitHub first; the newest page is still
         fetched behind it and saved, and the app's own version check a few
         seconds later offers the bar - so an update arrives one open later,
         or at a tap. */
      if(APP_PAGE.test(url.pathname)){
        const saved = await cache.match(pageKey);
        if(saved){ event.waitUntil(fresh); return saved; }
      }
      const fuse = new Promise(resolve => setTimeout(() => resolve('timeout'), PAGE_FUSE_MS));
      const first = await Promise.race([fresh, fuse]);
      if(first && first !== 'timeout' && goodPage(first)) return first;
      const cached = await cache.match(pageKey);
      if(cached){
        event.waitUntil(fresh);   // keep fetching for next time
        return cached;
      }
      const late = await fresh;
      if(late && !late.redirected) return late;     // 4.75: a login page's redirect is not the app
      return new Response(
        '<h1>Echo Nexus</h1><p>No connection, and no saved copy of this page yet. '
        + 'Open it once with a signal and it will work offline afterwards.</p>',
        { headers: { 'Content-Type': 'text/html' }, status: 503 });
    })());
    return;
  }

  /* Icons and manifests: cache first, then network. */
  event.respondWith((async () => {
    const cached = await caches.match(req);
    if(cached) return cached;
    try{
      const fresh = await fetch(req);
      if(goodPage(fresh)){
        const cache = await caches.open(CACHE_VERSION);
        cache.put(req, fresh.clone());
      }
      return fresh;
    }catch(e){
      return new Response('', { status: 504 });
    }
  })());
});

/* ======================================================================
   NOTIFICATIONS (v61)

   Nexus on the reception PC sends these directly, the instant a visit is
   marked. Everything the notification says is already inside the push - the
   worker does no reading of its own, so it is quick and works with the app
   closed and the phone locked.

   The payload is whatever Nexus put there: { title, body, date, pid, silent }.
   Nothing is ever shown without text, because a push that shows nothing is
   how a browser withdraws permission to push at all.
   ====================================================================== */
self.addEventListener('push', (event) => {
  let d = {};
  try{ d = event.data ? event.data.json() : {}; }catch(e){ d = {}; }
  const title = String(d.title || 'Echo Nexus');
  const body = String(d.body || 'A visit was marked at the desk.');
  const opts = {
    body: body,
    /* THE CLINIC'S TOOTH ON A NOTIFICATION (4.79, owner's call, 29 Sep). The
       big picture was the app's home-screen icon (the Nexus rings); phones
       differ in what they do with the badge below - Dr Trapti's ignores it
       and draws the app icon twice - so the picture itself is now the
       clinic's tooth. The home-screen icon is unchanged. */
    icon: './icon-notify.png',
    /* A BADGE IS NOT A SMALL ICON (v50). This was icon-192.png - the full
       colour logo - where Android wants a monochrome silhouette it can tint
       and draw at about twenty pixels. Phones differ in whether they render
       the badge at all: the owner's two handsets showed the same
       notification, one with a single logo and one with the tooth drawn
       twice, which is what sent us looking. icon-badge.png is the tooth
       alone, as alpha, so the system colours it and it stays legible on a
       light status bar and a dark one. */
    badge: './icon-badge.png',
    /* One tag, so a busy morning replaces rather than stacks. */
    tag: String(d.tag || 'echo-visit'),
    renotify: true,
    silent: !!d.silent,
    timestamp: Date.now(),
    /* kind 'photo' (4.41): a "Photo needed" for the reception phone, which
       opens the photo list rather than the day. */
    /* kind 'money' (4.67): a money alert or the day's summary, for the
       admin phone - it opens the admin app. */
    data: { date: String(d.date || ''), pid: String(d.pid || ''), kind: d.kind === 'photo' ? 'photo' : (d.kind === 'money' ? 'money' : 'visit') }
  };
  if(!d.silent) opts.vibrate = [40, 60, 40];
  event.waitUntil((async () => {
    /* THE FACE (4.69): the patient's photo as the notification's picture,
       when the app has already put it on this phone. Read from the phone
       itself, never fetched - a notification never waits on the network. */
    const face = await faceFor(d.pid);
    if(face) opts.icon = face;
    await Promise.all([
      self.registration.showNotification(title, opts),
      d.kind === 'photo' ? keepArrival(d) : keepNotif(d, title, body)
    ]);
  })());
});
/* THE PHONE KEEPS WHAT IT WAS TOLD (5.38, owner 17 Nov: "the notification sent on admin phone. can it be stored").
   Every notification but a "Photo needed" is kept here as it arrives, 90 days, newest last; the admin app lists it under
   its bell (behind the PIN). Kept in the same cache as the last app, which a new version does not clear. One write at a
   time, so two buzzes together do not lose one. */
const NOTIFS_KEY = '/__notifs';
const NOTIFS_KEEP_MS = 90 * 24 * 3600 * 1000;
let notifChain = Promise.resolve();
function keepNotif(d, title, body){
  const n = { at: new Date().toISOString(), title: String(title || '').slice(0, 120), body: String(body || '').slice(0, 600),
    kind: d.kind === 'money' ? 'money' : 'visit', pid: /^[A-Za-z0-9]{1,20}$/.test(String(d.pid || '')) ? String(d.pid) : '',
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || '')) ? String(d.date) : '' };
  notifChain = notifChain.then(async () => {
    const cache = await caches.open(LAST_APP_CACHE);
    let list = [];
    try{ const hit = await cache.match(NOTIFS_KEY); if(hit) list = await hit.json(); }catch(e){ list = []; }
    if(!Array.isArray(list)) list = [];
    const from = Date.now() - NOTIFS_KEEP_MS;
    list = list.filter(x => x && x.at && Date.parse(x.at) >= from);
    list.push(n);
    await cache.put(NOTIFS_KEY, new Response(JSON.stringify(list.slice(-2000)), { headers: { 'Content-Type': 'application/json' } }));
    try{
      const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      open.forEach(c => { try{ c.postMessage({ type: 'notifKept' }); }catch(e){} });
    }catch(e){}
  }).catch(() => {});
  return notifChain;
}
const FACE_KEEP = '/__face/';
async function faceFor(pid){
  if(!pid || !/^[A-Za-z0-9]{1,20}$/.test(String(pid))) return '';
  try{
    const cache = await caches.open(LAST_APP_CACHE);
    const hit = await cache.match(FACE_KEEP + encodeURIComponent(String(pid)));
    if(!hit) return '';
    const j = await hit.json();
    const url = j && typeof j.url === 'string' ? j.url : '';
    return /^data:image\/(jpeg|png|webp);base64,/.test(url) && url.length < 200000 ? url : '';
  }catch(e){ return ''; }
}

/* THE ROW ARRIVES WITH THE BUZZ (4.42). A "Photo needed" carries the patient
   - id, name, age and sex, waiting or in a chair. It is kept here, where the
   app reads it the moment it opens, and handed to an app already open, so
   the Needs a photo row is on screen at once instead of a minute later when
   the day's copy has come round through Drive and the relay. Today's only,
   and a few dozen at most. */
const ARRIVALS_KEY = '/__arrivals';
async function keepArrival(d){
  const a = { pid: String(d.pid || '').slice(0, 20), name: String(d.name || '').slice(0, 80),
    ageSex: String(d.ageSex || '').slice(0, 12), status: d.status === 'ongoing' ? 'ongoing' : 'waiting',
    at: String(d.at || new Date().toISOString()).slice(0, 40), date: String(d.date || '').slice(0, 10) };
  if(!/^[A-Za-z0-9]{1,20}$/.test(a.pid) || !/^\d{4}-\d{2}-\d{2}$/.test(a.date)) return;
  try{
    const cache = await caches.open(LAST_APP_CACHE);
    let list = [];
    try{ const hit = await cache.match(ARRIVALS_KEY); if(hit) list = await hit.json(); }catch(e){ list = []; }
    if(!Array.isArray(list)) list = [];
    list = list.filter(x => x && x.date === a.date && x.pid !== a.pid);
    list.push(a);
    await cache.put(ARRIVALS_KEY, new Response(JSON.stringify(list.slice(-60)), { headers: { 'Content-Type': 'application/json' } }));
  }catch(e){}
  try{
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    open.forEach(c => { try{ c.postMessage({ type: 'photoArrival', arrival: a }); }catch(e){} });
  }catch(e){}
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const d = event.notification.data || {};
  const photo = d.kind === 'photo';
  const money = d.kind === 'money';
  const tail = money ? '' : photo ? (d.pid ? '#photo=' + d.pid : '')
    : (d.date ? '#day=' + d.date + (d.pid ? '&pid=' + d.pid : '') : '');
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    /* A "Photo needed" belongs to the reception app (4.50): its window if one
       is open, else the reception app itself - never lite's calendar. */
    /* A money alert belongs to the admin app (4.67), never lite's calendar. */
    const mine = money ? /admin\.html/ : photo ? /reception\.html/ : /admin\.html|lite\.html|reception\.html|ipad\.html/;
    for(const c of open){
      if(mine.test(c.url)){
        try{ await c.focus(); }catch(e){}
        if(!money){ try{ c.postMessage(photo ? { type: 'openPhoto', pid: d.pid || '' } : { type: 'openVisit', date: d.date || '', pid: d.pid || '' }); }catch(e){} }
        return;
      }
    }
    let page = money ? 'admin.html' : photo ? 'reception.html' : 'lite.html';
    if(!photo && !money){
      try{
        const cache = await caches.open(LAST_APP_CACHE);
        const hit = await cache.match(LAST_APP);
        if(hit) page = (await hit.text()) || page;
      }catch(e){}
    }
    await self.clients.openWindow('./' + page + tail);
  })());
});

/* ======================================================================
   A SUBSCRIPTION THE BROWSER RETIRES (v62)

   Chrome and Safari may retire a push subscription on their own - after a
   long silence, or when storage is cleared - and they say so exactly once,
   here. Without this the phone kept a subscription it no longer had, the
   clinic went on sending to an address nobody was listening at, and the app
   only noticed the next time somebody opened it. Which is precisely the case
   notifications exist to cover.

   The new subscription is sent straight to the relay, using the setup this
   phone already holds. The worker cannot read the app's localStorage, so the
   address and key are kept in a small cache entry the app writes on each
   open (see notifRefresh).
   ====================================================================== */
const SETUP_KEY = '/__relay';

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    try{
      const cache = await caches.open(LAST_APP_CACHE);
      const hit = await cache.match(SETUP_KEY);
      if(!hit) return;
      const setup = await hit.json();
      if(!setup || !setup.url || !setup.key) return;
      let sub = event.newSubscription || null;
      if(!sub && setup.pub){
        const raw = Uint8Array.from(atob(String(setup.pub).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
        sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
      }
      if(!sub) return;
      const j = sub.toJSON();
      const u = new URL(setup.url);
      u.searchParams.set('key', setup.key);
      u.searchParams.set('action', 'pushSub');
      u.searchParams.set('dev', setup.dev || '');
      u.searchParams.set('mode', setup.mode || 'on');
      if(setup.want) u.searchParams.set('want', setup.want === 'photos' ? 'photos' : 'visits');
      u.searchParams.set('sub', JSON.stringify({ endpoint: j.endpoint, keys: j.keys }));
      await fetch(u.toString(), { cache: 'no-store' });
    }catch(e){}
  })());
});
