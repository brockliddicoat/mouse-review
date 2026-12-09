// Now: the latest pictures first (brief R-43: the user follows the work by looking), then where the
// round stands, then the one button to the questions page. Read-only: nothing here waits on a send.

import { h, day, plural, route } from '../dom.js';
import { miniCard } from '../components.js';
import { loadFeed, lazyPictures, pictureWhen, showFeedPicture } from '../pictures.js';
import { sealedNote } from './pictures.js';
import { QUESTIONS_PAGE, QUESTIONS_WORDS } from '../config.js';

const STRIP = 8;     // how many picture posts follow the newest one

function section(label, ...body) {
  return h('section', { class: 'section' }, h('h2', { class: 'label section__label' }, label), h('div', { class: 'section__body' }, body));
}

function tile(e, lazy) {
  const first = e.images[0];
  const img = first ? h('img', { alt: '', width: String(first.w), height: String(first.h) }) : null;
  if (img) { img.want = first; lazy.watch(img); }
  return h('a', { class: 'strip__item', href: route('pictures', e.id) },
    h('span', { class: 'strip__media' }, img),
    h('span', { class: 'strip__when' }, `${e.area} · ${pictureWhen(e.time)}${e.sealed ? ' · sealed' : ''}`),
    h('span', { class: 'strip__title' }, e.title));
}

/** The newest post, large: its first picture, what it is and how far it has been checked. */
function lead(e, base) {
  const first = e.images[0];
  const img = first ? h('img', { class: 'lead__img', alt: e.title, width: String(first.w), height: String(first.h) }) : null;
  if (img) { img.style.aspectRatio = `${first.w} / ${first.h}`; showFeedPicture(img, first, base); }
  const more = e.images.length > 1 ? ` · ${plural(e.images.length, 'picture')}` : '';
  return h('article', { class: 'lead' },
    h('a', { class: 'lead__media', href: route('pictures', e.id), 'aria-label': `${e.title}: all its pictures` }, img),
    h('div', { class: 'lead__text' },
      h('p', { class: 'lead__meta' },
        h('span', { class: 'label' }, `${e.area} · ${pictureWhen(e.time)}${e.by ? ` · account ${e.by}` : ''}${more}`),
        e.sealed ? h('span', { class: 'tag tag--sealed' }, 'Sealed') : null,
        e.statusWords ? h('span', { class: 'tag tag--ink' }, e.statusWords) : null),
      h('h2', { class: 'lead__title' }, h('a', { href: route('pictures', e.id) }, e.title)),
      e.caption ? h('p', { class: 'lead__caption' }, e.caption) : null));
}

export default function nowView(ctx) {
  const { data } = ctx;
  const round = data.latest;

  const label = h('p', { class: 'label' }, 'Now');
  const title = h('h1', { class: 'hero__title', tabindex: '-1' }, 'The latest pictures');
  const lede = h('p', { class: 'hero__lede' }, data.feed ? 'Opening the pictures.' : 'No pictures are published next to this copy of the site.');
  const pics = h('div', { class: 'now__pics' });

  let lazy = null;
  let left = false;
  ctx.onLeave(() => { left = true; if (lazy) lazy.stop(); });
  if (data.feed) {
    loadFeed(data).then((feed) => {
      if (left) return;
      if (feed.state !== 'ok') {
        lede.textContent = feed.state === 'failed' ? 'The pictures could not be loaded just now.' : 'No pictures have been posted yet.';
        pics.replaceChildren(...[sealedNote(ctx, feed.sealed)].filter(Boolean));
        return;
      }
      const [newest, ...rest] = feed.entries;
      label.textContent = `Now · ${pictureWhen(newest.time)}`;
      lede.textContent = `Every step of the work ends with a picture, newest first. ${plural(feed.entries.length, 'post')} so far.`;
      lazy = lazyPictures(feed.base);
      pics.replaceChildren(
        lead(newest, feed.base),
        rest.length ? h('div', { class: 'strip strip--now' }, rest.slice(0, STRIP).map((e) => tile(e, lazy))) : null,
        h('p', { class: 'section__more' }, h('a', { class: 'btn', href: '#/pictures' }, `All ${plural(feed.entries.length, 'picture post')}`)),
        ...[sealedNote(ctx, feed.sealed)].filter(Boolean));
    });
  }

  // ---- where the round stands
  let roundSection;
  if (round && !round.sample) {
    const best = round.baseline;
    roundSection = section('The round',
      h('h3', { class: 'h2' }, h('a', { href: route('round', round.id) }, round.title)),
      h('p', { class: 'label' }, `${round.id} · ${day(round.date, true)} · ${round.status === 'closed' ? 'closed' : 'open'}`),
      round.summary ? h('p', { class: 'plain' }, round.summary) : null,
      best ? h('p', { class: 'plain' }, 'Current best: ', h('a', { href: route('candidate', best.round.id, best.id) }, best.name), '.') : null,
      round.status === 'closed' && round.outcome ? h('p', { class: 'plain' }, round.outcome) : null,
      h('div', { class: 'minis' }, round.candidates.map((c) => miniCard(c, round.view))));
  } else if (round && round.sample) {
    roundSection = section('The round',
      h('p', { class: 'plain' }, 'No real round has been posted yet. This copy of the site shows a made-up one, to show how a round will look.'),
      h('p', { class: 'section__more' }, h('a', { class: 'btn', href: route('round', round.id) }, 'Look at the sample round')));
  } else {
    roundSection = section('The round',
      h('p', { class: 'plain' }, 'No round yet. Designs are posted here once they have been simulated and an independent review has failed to knock them down.'));
  }

  const node = h('div', { class: 'page' },
    h('header', { class: 'hero' }, label, title, lede),
    pics,
    roundSection,
    section('Questions',
      h('p', { class: 'plain' }, 'Questions, and your calls on a round, are asked on your questions page. Each says what is assumed if you say nothing, so work never waits.'),
      h('p', null, h('a', { class: 'btn btn--primary btn--answer', href: QUESTIONS_PAGE, target: '_blank', rel: 'noopener noreferrer' }, QUESTIONS_WORDS))));

  node.append(h('p', { class: 'page__end' },
    data.feed ? h('a', { href: '#/pictures' }, 'All pictures') : null,
    h('a', { href: '#/round' }, 'The round'),
    h('a', { href: '#/history' }, 'Earlier rounds'), h('a', { href: '#/about' }, 'How this works')));

  return { title: 'Now', node };
}
