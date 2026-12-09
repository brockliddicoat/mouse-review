// Loads data/rounds.json and turns it into a tidy, predictable shape. The site is read-only and open
// (decision S-a): rounds.json is plain; files that show another maker's mouse are sealed, listed in a sealed
// bundle that only the user's private link opens. No question is published here: they are asked on B's
// questions page. The contract is written down in review/README.md of the mouse-dev repo.

import { REPO, REPO_URL } from './config.js';
import { canUnseal, savedKey, unsealWith, setSealedFiles } from './seal.js';

const DATA_BASE = new URL('../data/', import.meta.url);
const SITE_BASE = new URL('../', import.meta.url);

export const NUMERIC_KEYS = [
  'mass_g', 'palm_stiffness_n_mm', 'side_stiffness_n_mm', 'min_safety_factor',
  'balance_offset_mm', 'print_confidence', 'support_mass_g',
];
const CANDIDATE_STATUS = ['new', 'baseline', 'picked', 'rejected', 'more', 'withdrawn'];
const LINEAGE_KINDS = ['new', 'refined', 'hybrid', 'outsider', 'baseline'];
const STATUS_TO_CHOICE = { picked: 'pick', rejected: 'reject', more: 'more' };

const str = (v) => (typeof v === 'string' ? v.trim() : '');
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const list = (v) => (Array.isArray(v) ? v : []);

/** Only paths that stay inside the site's data folder are ever fetched or linked. */
export function isSafePath(path) {
  return typeof path === 'string' && path !== ''
    && !/^[a-z][a-z0-9+.-]*:/i.test(path)
    && !path.startsWith('/') && !path.startsWith('\\')
    && !path.split(/[\\/]/).includes('..');
}

export function assetUrl(path) {
  return isSafePath(path) ? new URL(path, DATA_BASE).href : null;
}

/** A request that never answers must not leave the page on "Loading" for ever. */
async function getFile(rel, read) {
  const stop = 'AbortController' in window ? new AbortController() : null;
  const timer = stop ? setTimeout(() => stop.abort(), 20000) : 0;
  try {
    const res = await fetch(new URL(rel, DATA_BASE), { cache: 'no-cache', signal: stop ? stop.signal : undefined });
    if (!res.ok) throw new Error(`${rel}: HTTP ${res.status}`);
    return await read(res);
  } finally {
    clearTimeout(timer);
  }
}

const getJson = (rel) => getFile(rel, (res) => res.json());

/**
 * The sealed bundle that rounds.json names: the list of sealed files and their captions.
 * -> { locked } when this browser cannot open it, { failed } when it could not be fetched, else the bundle.
 */
async function openBundle(path) {
  if (!canUnseal()) return { locked: 'nocrypto' };
  const key = savedKey();
  if (!key) return { locked: 'nokey' };
  let sealed;
  try { sealed = await getFile(path, (res) => res.arrayBuffer()); }
  catch (e) { console.error(e); return { failed: true }; }
  try {
    const bundle = JSON.parse(new TextDecoder().decode(await unsealWith(key, sealed)));
    return bundle && typeof bundle === 'object' ? bundle : { failed: true };
  } catch (e) {
    return { locked: 'badkey' };
  }
}

/** Links to pages that sit next to this one on the same site, such as the progress pictures. */
function normLinks(raw) {
  return list(raw)
    .filter((l) => l && typeof l === 'object' && str(l.label) && isSafePath(l.href))
    .map((l) => ({ label: str(l.label), href: new URL(l.href, SITE_BASE).href }));
}

function normMetric(raw) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return { value: num(raw.value), source: str(raw.source), sure: str(raw.sure), note: str(raw.note) };
  }
  return { value: num(raw), source: '', sure: '', note: '' };
}

function normMetrics(raw) {
  const m = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const k of NUMERIC_KEYS) out[k] = normMetric(m[k]);
  // People sometimes write 82 where the contract says 0.82.
  if (out.print_confidence.value !== null && out.print_confidence.value > 1) out.print_confidence.value /= 100;
  const at = list(m.min_safety_at).map(num);
  out.where = str(m.min_safety_where);
  out.worstCase = str(m.min_safety_case);
  out.at = at.length === 3 && at.every((v) => v !== null) ? at : null;
  out.balanceSide = num(m.balance_side_mm);
  out.extra = list(m.extra)
    .filter((e) => e && typeof e === 'object' && str(e.label))
    .map((e) => ({ label: str(e.label), value: num(e.value), text: str(e.text), unit: str(e.unit), source: str(e.source) }));
  return out;
}

function normLineage(raw) {
  if (typeof raw === 'string') return { kind: 'note', from: [], note: raw.trim() };
  if (!raw || typeof raw !== 'object') return { kind: 'new', from: [], note: '' };
  return {
    kind: LINEAGE_KINDS.includes(raw.kind) ? raw.kind : 'new',
    from: list(raw.from).filter((x) => typeof x === 'string'),
    note: str(raw.note),
  };
}

function normStress(raw) {
  const items = typeof raw === 'string' ? [{ id: 'stress', label: 'Stress', file: raw }] : list(raw);
  const out = [];
  for (const it of items) {
    if (!it || typeof it !== 'object') continue;
    const url = assetUrl(it.file);
    if (!url) continue;
    const limit = num(it.limit);
    out.push({
      id: str(it.id) || `case-${out.length + 1}`,
      label: str(it.label) || str(it.id) || 'Stress',
      load: str(it.load),
      url,
      unit: str(it.unit) || 'MPa',
      limit: limit !== null && limit > 0 ? limit : null,
      peak: num(it.peak),
    });
  }
  return out;
}

const SEALED_NAME = /(^|\/)sealed-[0-9a-f]{8}(-\d+)?\.[a-z0-9]+$/i;
let sealedCaptions = {};       // path -> caption of a sealed picture, once the sealed bundle is open

/** A file that tools/publish_review.py sealed: it shows another maker's mouse. */
export const isSealedPath = (path) => typeof path === 'string' && SEALED_NAME.test(path);

function normImages(raw) {
  const out = [];
  for (const it of list(raw)) {
    const o = typeof it === 'string' ? { file: it } : it;
    if (!o || typeof o !== 'object') continue;
    const url = assetUrl(o.file);
    if (!url) continue;
    const caption = str(o.caption) || str(sealedCaptions[o.file]);
    out.push({ url, urlDark: assetUrl(o.file_dark), caption, sealed: isSealedPath(o.file) });
  }
  return out;
}

function normVerdict(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const file = isSafePath(raw.file) ? raw.file : null;
  return {
    by: str(raw.by),
    result: str(raw.result),
    summary: str(raw.summary),
    date: str(raw.date),
    file,
    url: file ? `${REPO_URL}/blob/${REPO.branch}/${file.split('/').map(encodeURIComponent).join('/')}` : null,
  };
}

function normDecision(raw, status) {
  const fromStatus = STATUS_TO_CHOICE[status] || null;
  if (!raw || typeof raw !== 'object') return fromStatus ? { choice: fromStatus, comment: '', date: '', reply: '', issue: null } : null;
  const choice = ['pick', 'more', 'reject'].includes(raw.choice) ? raw.choice : fromStatus;
  if (!choice) return null;
  return { choice, comment: str(raw.comment), date: str(raw.date), reply: str(raw.reply), issue: num(raw.issue) };
}

function normCandidate(raw, round, index) {
  const id = str(raw.id) || `C-${String(index + 1).padStart(2, '0')}`;
  const status = CANDIDATE_STATUS.includes(raw.status) ? raw.status : 'new';
  return {
    id,
    ref: `${round.id}/${id}`,
    round,
    name: str(raw.name) || id,
    idea: str(raw.idea),
    lineage: normLineage(raw.lineage),
    status,
    metrics: normMetrics(raw.metrics),
    model: assetUrl(raw.model),
    preview: assetUrl(raw.preview),
    stress: normStress(raw.stress),
    images: normImages(raw.images),
    notes: list(raw.notes).map(str).filter(Boolean),
    notVerified: list(raw.not_verified).map(str).filter(Boolean),
    verdict: normVerdict(raw.verdict),
    decision: normDecision(raw.decision, status),
    sample: round.sample,
  };
}

function normRound(raw, index, sampleFile) {
  const round = {
    id: str(raw.id) || `R-${String(index + 1).padStart(2, '0')}`,
    title: str(raw.title),
    date: str(raw.date),
    summary: str(raw.summary),
    outcome: str(raw.outcome),
    status: raw.status === 'closed' ? 'closed' : 'open',
    sample: Boolean(raw.sample) || sampleFile,
    baselineId: str(raw.baseline_id) || null,
    baseline: null,
    view: ['top', 'under', 'side', 'front'].includes(raw.view) ? raw.view : 'under',
    order: index,
    candidates: [],
  };
  if (!round.title) round.title = `Round ${round.id}`;
  round.candidates = list(raw.candidates)
    .filter((c) => c && typeof c === 'object')
    .map((c, i) => normCandidate(c, round, i));
  return round;
}

/**
 * Returns { rounds, latest, byRef, roundById, sample, generated, links, feed, feedSealed, sealedState, problems }.
 * `problems` lists what could not be loaded, in plain words; the site still opens.
 * `sealedState` says whether the sealed round files could be opened on this device:
 * 'none' (there are none) | 'ok' | 'nokey' | 'badkey' | 'nocrypto' | 'failed'.
 */
export async function loadData() {
  const problems = [];
  let doc = null;
  let sampleFile = false;
  let sealedState = 'none';

  try { doc = await getJson('rounds.json'); }
  catch (e) { problems.push('The list of rounds could not be loaded.'); console.error(e); }

  const hasRounds = (d) => d && Array.isArray(d.rounds) && d.rounds.length > 0;
  const main = doc;              // the sample, when shown, replaces the rounds but not the rest

  // Pictures and models that show another maker's mouse are sealed; their list and captions open with the key.
  sealedCaptions = {};
  setSealedFiles([]);
  if (doc && isSafePath(doc.sealed)) {
    const bundle = await openBundle(doc.sealed);
    if (bundle.locked) sealedState = bundle.locked;
    else if (bundle.failed) sealedState = 'failed';
    else {
      setSealedFiles(Object.entries(bundle.files && typeof bundle.files === 'object' ? bundle.files : {})
        .filter(([plain, file]) => isSafePath(plain) && isSafePath(file))
        .map(([plain, file]) => [assetUrl(plain), assetUrl(file)]));
      sealedCaptions = bundle.captions && typeof bundle.captions === 'object' ? bundle.captions : {};
      sealedState = 'ok';
    }
  }

  if (doc && !hasRounds(doc) && isSafePath(doc.sample)) {
    // No real round yet: a local copy of the site shows the sample that rounds.json points at, clearly
    // flagged. The published site carries no sample.
    try {
      const sampleDoc = await getJson(doc.sample);
      if (hasRounds(sampleDoc)) { doc = sampleDoc; sampleFile = true; }
    } catch (e) { /* the sample files were removed: an honest empty state is shown instead */ }
  }

  const rounds = list(doc && doc.rounds)
    .filter((r) => r && typeof r === 'object')
    .map((r, i) => normRound(r, i, sampleFile));
  rounds.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.order - b.order));

  const byRef = new Map();
  for (const r of rounds) for (const c of r.candidates) byRef.set(c.ref, c);
  for (const r of rounds) {
    if (!r.baselineId) continue;
    r.baseline = byRef.get(r.baselineId) || byRef.get(`${r.id}/${r.baselineId}`) || null;
  }

  return {
    rounds,
    latest: rounds.length ? rounds[rounds.length - 1] : null,
    byRef,
    roundById: (id) => rounds.find((r) => r.id === id) || null,
    sample: rounds.some((r) => r.sample),
    generated: str(main && main.generated),
    links: normLinks(main && main.links),
    // the progress pictures' two indexes, when tools/publish_review.py found the feed next to the site
    feed: main && isSafePath(main.feed) ? new URL(main.feed, SITE_BASE).href : null,
    feedSealed: main && isSafePath(main.feed_sealed) ? new URL(main.feed_sealed, SITE_BASE).href : null,
    sealedState,
    problems,
  };
}

/** Candidates shown in a round: the current best first (even when it comes from an earlier round). */
export function roundLineup(round) {
  const own = round.candidates.slice();
  const base = round.baseline;
  if (base && !own.includes(base)) own.unshift(base);
  return own;
}

export function isBaseline(round, cand) {
  return Boolean(round && round.baseline === cand) || cand.status === 'baseline';
}

/** One plain line saying where a candidate came from. */
export function lineageText(data, cand) {
  const l = cand.lineage;
  const names = l.from.map((ref) => {
    const p = data.byRef.get(ref) || data.byRef.get(`${cand.round.id}/${ref}`);
    return p ? p.name : ref;
  });
  switch (l.kind) {
    case 'refined': return names.length ? `Follows from ${names.join(' and ')}` : 'Follows from an earlier pick';
    case 'hybrid': return names.length ? `Mix of ${names.join(' and ')}` : 'Mix of earlier ideas';
    case 'outsider': return 'Outsider idea';
    case 'baseline': return 'Carried over';
    case 'note': return l.note;
    default: return 'New idea';
  }
}
