// The progress pictures: the feed that tools/feed.py publishes next to this site, in two tiers
// (decision S-a). The open tier (feed/open.json and plain JPEGs) is ours or the user's own design and
// anyone can see it. The sealed tier (feed/index.bin and sealed pictures) shows other makers' mice and
// opens only in a browser that holds the key from the user's private link. This module reads both;
// views/pictures.js and views/now.js show them.

import { canUnseal, savedKey, unsealSaved } from './seal.js';

const STATUS_WORDS = { sketch: 'Sketch', unreviewed: 'Not reviewed yet', 'smoke test': 'Smoke test', reviewed: 'Reviewed' };
const OPEN_FILE = /^[A-Za-z0-9_-]+\.jpg$/;
const SEALED_FILE = /^[A-Za-z0-9_-]+\.bin$/;

let loading = null;            // { key, promise }: the feed, shared by every page of this visit
const blobs = new Map();       // address of a sealed picture -> Promise of a blob: address

const str = (v) => (typeof v === 'string' ? v.trim() : '');
const size = (v, dflt) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : dflt);

/** "7 Dec 16:38" from a feed time ("2026-12-07T16:38"); the time is the poster's local time. */
export function pictureWhen(time) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):?(\d{2}))?/.exec(time || '');
  if (!m) return time || '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${+m[3]} ${months[+m[2] - 1] || m[2]}${m[4] ? ` ${m[4]}:${m[5]}` : ''}`;
}

/** A short id that stays the same as long as the entry keeps its time and title. */
function idFor(time, title, taken) {
  const stamp = time.replace(/[^0-9]/g, '').slice(0, 12) || 'undated';
  const words = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'picture';
  let id = `${stamp}-${words}`;
  for (let n = 2; taken.has(id); n++) id = `${stamp}-${words}-${n}`;
  taken.add(id);
  return id;
}

function normEntry(raw, sealed) {
  const time = str(raw.time);
  const title = str(raw.title) || 'Untitled';
  const status = str(raw.status).toLowerCase() || 'unreviewed';
  const shape = sealed ? SEALED_FILE : OPEN_FILE;
  return {
    time,
    title,
    sealed,
    area: str(raw.area) || 'Other',
    caption: str(raw.caption),
    status,
    statusWords: STATUS_WORDS[status] || str(raw.status),
    by: str(raw.by),
    images: (Array.isArray(raw.images) ? raw.images : [])
      .filter((i) => i && typeof i.f === 'string' && shape.test(i.f))
      .map((i) => ({ file: i.f, w: size(i.w, 4), h: size(i.h, 3), sealed })),
  };
}

async function fetchFile(url, read) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return read(res);
}

/**
 * The feed. `data.feed` is the address of the open index and `data.feedSealed` that of the sealed one,
 * or null when no feed is published next to this copy of the site (a local look, say).
 * -> Promise of { state, entries, base, sealed: { state, count } }
 *    state: 'ok' | 'none' | 'failed';  sealed.state: 'ok' | 'none' | 'nokey' | 'badkey' | 'nocrypto' | 'failed'
 *    sealed.count: how many sealed posts there are (known from the open index even without the key)
 */
export function loadFeed(data, again) {
  const index = data && data.feed;
  const sealedIndex = data && data.feedSealed;
  const key = `${index}|${sealedIndex}|${savedKey()}`;
  if (loading && loading.key === key && !again) return loading.promise;
  const base = index ? new URL('./', index).href : '';
  const promise = (async () => {
    const sealed = { state: 'none', count: 0 };
    if (!index) return { state: 'none', entries: [], base, sealed };
    let open;
    try { open = await fetchFile(index, (res) => res.json()); } catch (e) {
      console.warn('The progress pictures could not be loaded:', e && e.message ? e.message : e);
      return { state: 'failed', entries: [], base, sealed };
    }
    sealed.count = Number.isInteger(open && open.sealed_entries) ? open.sealed_entries : 0;
    const entries = (open && Array.isArray(open.entries) ? open.entries : [])
      .filter((e) => e && typeof e === 'object').map((e) => normEntry(e, false));
    if (sealedIndex && sealed.count) {
      if (!canUnseal()) sealed.state = 'nocrypto';
      else if (!savedKey()) sealed.state = 'nokey';
      else {
        try {
          const buf = await fetchFile(sealedIndex, (res) => res.arrayBuffer());
          let doc = null;
          try { doc = JSON.parse(new TextDecoder().decode(await unsealSaved(buf))); } catch (e) { sealed.state = 'badkey'; }
          if (doc) {
            for (const e of Array.isArray(doc.entries) ? doc.entries : []) if (e && typeof e === 'object') entries.push(normEntry(e, true));
            sealed.state = 'ok';
          }
        } catch (e) { sealed.state = 'failed'; }
      }
    }
    entries.sort((a, b) => (a.time < b.time ? 1 : a.time > b.time ? -1 : 0));     // newest first
    const taken = new Set();
    for (const e of entries) e.id = idFor(e.time, e.title, taken);
    return { state: entries.length ? 'ok' : 'none', entries, base, sealed };
  })();
  loading = { key, promise };
  return promise;
}

/** Show one picture of the feed in an <img>: an open one as it is, a sealed one opened first.
 *  Resolves with the address shown, or '' when it could not be opened. */
export function showFeedPicture(img, image, base) {
  const url = new URL(image.file, base).href;
  img.dataset.file = url;
  if (!image.sealed) {
    return new Promise((resolve) => {
      img.addEventListener('load', () => { img.dataset.state = 'ready'; resolve(url); }, { once: true });
      img.addEventListener('error', () => { img.dataset.state = 'failed'; resolve(''); }, { once: true });
      img.src = url;
    });
  }
  if (!blobs.has(url)) {
    blobs.set(url, (async () => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const plain = await unsealSaved(await res.arrayBuffer());
      return URL.createObjectURL(new Blob([plain], { type: 'image/jpeg' }));
    })());
  }
  return blobs.get(url)
    .then((blobUrl) => {
      if (img.dataset.file === url) { img.src = blobUrl; img.dataset.state = 'ready'; }
      return blobUrl;
    })
    .catch((e) => {
      blobs.delete(url);
      img.dataset.state = 'failed';
      console.warn('Could not open a picture:', e && e.message ? e.message : e);
      return '';
    });
}

/** Ask for pictures only as they come near the screen: a phone never opens all of them at once.
 *  Each <img> carries the picture it wants in img.want ({ file, sealed }). */
export function lazyPictures(base) {
  const start = (img) => showFeedPicture(img, img.want, base);
  if (!('IntersectionObserver' in window)) return { watch: start, stop() {} };
  const io = new IntersectionObserver((seen) => {
    for (const s of seen) {
      if (!s.isIntersecting) continue;
      io.unobserve(s.target);
      start(s.target);
    }
  }, { rootMargin: '600px' });
  return { watch: (img) => io.observe(img), stop: () => io.disconnect() };
}
