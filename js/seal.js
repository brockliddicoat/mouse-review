// Sealed files. The site is open (decision S-a), but files that show another maker's mouse are sealed
// by tools/feed.py and tools/publish_review.py: AES-256-GCM, each file being 12 bytes of IV followed by
// the ciphertext. The key arrives in the user's private link, after the '#', which a browser never sends
// to a server. It is then kept in this browser, in the same slot the progress page next door (feed.html)
// uses, so one link opens both.

const KEY_SLOT = 'mr_key';
const KEY_SHAPE = /^[A-Za-z0-9_-]{43}$/;      // 32 bytes as base64url, no padding

let held = '';                  // the key for this visit, in case storage refuses to keep it
let cryptoKey = null;           // set once a key has opened the data
let savedCrypto = null;         // the saved key, made ready once for the progress pictures: { text, key }
const files = new Map();        // address as the data names it -> address of the sealed file
const pictures = new Map();     // address of a sealed picture -> Promise of a blob: address

/** The key inside a private link, or inside whatever was pasted. '' when there is none. */
export function keyIn(text) {
  const t = String(text || '').trim();
  const m = /(?:^|[#&?])k=([A-Za-z0-9_-]+)/.exec(t);
  const k = m ? m[1] : t;
  return KEY_SHAPE.test(k) ? k : '';
}

export function savedKey() {
  try { return window.localStorage.getItem(KEY_SLOT) || held; } catch (e) { return held; }
}

export function saveKey(k) {
  held = k;
  try { window.localStorage.setItem(KEY_SLOT, k); return true; } catch (e) { return false; }
}

/** Lock the site on this device. The progress pictures use the same key, so they lock too. */
export function forgetKey() {
  held = '';
  cryptoKey = null;
  savedCrypto = null;
  files.clear();
  pictures.clear();
  try { window.localStorage.removeItem(KEY_SLOT); } catch (e) { /* nothing to remove */ }
}

/**
 * A private link ends in #k=<key>. Keep the key, then take it out of the address bar so it is
 * not left in the history or in a screenshot. True when the address carried a usable key.
 */
export function takeKeyFromAddress() {
  const hash = window.location.hash;
  if (!/^#k=/.test(hash)) return false;
  const k = keyIn(hash);
  if (k) saveKey(k);
  try { window.history.replaceState(null, '', window.location.pathname + window.location.search); }
  catch (e) { window.location.hash = ''; }
  return Boolean(k);
}

/** Browsers only do this kind of arithmetic on https pages and on localhost. */
export const canUnseal = () => Boolean(window.crypto && window.crypto.subtle);

function unseal(k, buf) {
  const b = new Uint8Array(buf);
  return window.crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12) }, k, b.subarray(12));
}

function importKey(keyText) {
  const raw = Uint8Array.from(atob(keyText.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  return window.crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
}

/** Open a sealed file with a key given as text. Rejects when the key does not fit the file. */
export async function unsealWith(keyText, buf) {
  const k = await importKey(keyText);
  const plain = await unseal(k, buf);
  cryptoKey = k;
  return plain;
}

/**
 * Open a file of the progress feed (feed/, written by tools/feed.py in the same format) with the key
 * saved on this device. Kept apart from the site's own data, which it never changes.
 * Rejects with 'nokey' when no key is saved, and when the key does not fit.
 */
export async function unsealSaved(buf) {
  const text = savedKey();
  if (!text) throw new Error('nokey');
  if (!savedCrypto || savedCrypto.text !== text) savedCrypto = { text, key: await importKey(text) };
  return unseal(savedCrypto.key, buf);
}

/** Which data files are sealed: pairs of [address as the data names it, address of the sealed file]. */
export function setSealedFiles(pairs) {
  files.clear();
  pictures.clear();
  for (const [plain, sealed] of pairs) files.set(plain, sealed);
}

/** True when this device has opened the sealed file behind a data address. */
export const hasSealed = (url) => files.has(url);

/** The bytes of a data file, opened first if it is sealed. */
export async function fileBytes(url) {
  const sealed = files.get(url);
  const res = await fetch(sealed || url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = await res.arrayBuffer();
  return sealed ? unseal(cryptoKey, buf) : buf;
}

const PICTURE_TYPES = {
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif',
};

/** Show a picture from the data folder in an <img>, whether or not it is sealed. */
export function showPicture(img, url) {
  img.dataset.file = url;
  if (!files.has(url)) { img.src = url; return; }
  if (!pictures.has(url)) {
    const ext = (/\.([a-z0-9]+)$/i.exec(url.split(/[?#]/)[0]) || ['', ''])[1].toLowerCase();
    pictures.set(url, fileBytes(url).then((buf) => URL.createObjectURL(new Blob([buf], { type: PICTURE_TYPES[ext] || 'application/octet-stream' }))));
  }
  pictures.get(url)
    .then((blobUrl) => { if (img.dataset.file === url) img.src = blobUrl; })
    .catch((e) => { pictures.delete(url); console.warn('Could not open a picture:', e && e.message ? e.message : e); });
}
