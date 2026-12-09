// Still pictures of the models for the cards. A picture is only drawn once its card scrolls
// near the screen, one at a time, so a phone never holds more than one model in memory.

const jobs = new Map();       // canvas -> { url, view, wanted }
let observer = null;
let chain = Promise.resolve();
let viewerModule = null;

function watch() {
  if (observer || !('IntersectionObserver' in window)) return observer;
  observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const job = jobs.get(entry.target);
      if (!job || !entry.isIntersecting || job.wanted) continue;
      job.wanted = true;
      queue(entry.target);
    }
  }, { rootMargin: '300px 0px' });
  return observer;
}

function queue(canvas) {
  chain = chain.then(() => draw(canvas)).catch(() => {});
}

async function draw(canvas) {
  const job = jobs.get(canvas);
  if (!job || !canvas.isConnected) return;
  try {
    viewerModule = viewerModule || await import('./viewer.js');
    await viewerModule.renderThumb(job.url, canvas, { view: job.view });
    canvas.dataset.state = 'ready';
  } catch (e) {
    canvas.dataset.state = 'failed';
    console.warn('Could not draw a model picture:', e && e.message ? e.message : e);
  }
}

/** Ask for a picture of `url` on this 2D canvas once it is near the screen. */
export function observeThumb(canvas, url, view) {
  jobs.set(canvas, { url, view, wanted: false });
  const io = watch();
  if (io) io.observe(canvas);
  else { jobs.get(canvas).wanted = true; queue(canvas); }
}

/** The theme changed: draw the visible pictures again in the new colours. */
export function redrawThumbs() {
  for (const [canvas, job] of jobs) {
    if (!canvas.isConnected) { jobs.delete(canvas); continue; }
    if (job.wanted) queue(canvas);
  }
}

/** The page changed: drop everything that belonged to the old one. */
export function forgetThumbs() {
  if (observer) observer.disconnect();
  jobs.clear();
}
