// About: how the loop works, what the labels and numbers mean, what is open and what is sealed.
// The site is read-only (decision S-a): answers and calls go on the questions page.

import { h } from '../dom.js';
import { leftovers } from '../state.js';
import { METRICS } from '../metrics.js';
import { MASS_LIMIT_G, QUESTIONS_PAGE, QUESTIONS_WORDS } from '../config.js';
import { savedKey, forgetKey } from '../seal.js';
import { keyForm } from '../components.js';

function section(label, ...body) {
  return h('section', { class: 'section' }, h('h2', { class: 'label section__label' }, label), h('div', { class: 'section__body prose' }, body));
}

export default function aboutView(ctx) {
  const steps = [
    ['A round is planned.', 'A handful of deliberately different ways to build the inside of the mouse. At least two are outsiders nobody asked for, so the search does not narrow too early.'],
    ['Each one is built and loaded.', 'A real 3D model, then simulated presses on the palm, squeezes on the sides and clicks on the buttons.'],
    ['A reviewer tries to kill it.', 'A separate reviewer checks the shape, the fit around the boards, the mass, the simulation and the printing. Anything that fails goes back or is dropped. You never see those.'],
    ['The survivors are posted here.', 'With their numbers, what is worth knowing, and a list of what nobody has verified.'],
    ['You make the calls.', 'Pick, reject, or ask for more like one, on your questions page. The calls are asked there as questions, each with what happens if you say nothing.'],
    ['The next round builds on it.', 'Your picks carry forward, your rejects are dropped, and fresh outsiders are added. Then it starts again. There is no last round.'],
  ];

  const answerBtn = h('a', { class: 'btn btn--primary btn--answer', href: QUESTIONS_PAGE, target: '_blank', rel: 'noopener noreferrer' }, QUESTIONS_WORDS);

  // The key that opens the sealed pictures can be taken off this device again.
  const lockBtn = h('button', { type: 'button', class: 'btn' }, 'Take the key off this device');
  lockBtn.addEventListener('click', () => { forgetKey(); window.location.reload(); });

  // The old version of this site kept drafts and an optional GitHub token in the browser.
  const oldBtn = h('button', { type: 'button', class: 'btn' }, 'Remove the old drafts and GitHub token');
  const oldNote = h('p', { class: 'aside', role: 'status' });
  oldBtn.addEventListener('click', () => { leftovers.forget(); oldBtn.hidden = true; oldNote.textContent = 'Removed from this browser.'; });

  const node = h('div', { class: 'page' },
    h('header', { class: 'head' },
      h('p', { class: 'label' }, 'About'),
      h('h1', { class: 'h1', tabindex: '-1' }, 'How this works'),
      h('p', { class: 'lede' }, `The goal is a one-piece printed mouse under ${MASS_LIMIT_G.toFixed(0)} grams that is as strong and stiff as it can be. Many ideas get tried. This site shows the work as it goes, in pictures, and the rounds of designs that survive review. It only shows: you answer on your questions page.`)),

    section('Where you answer',
      h('p', { class: 'plain' }, 'Questions, and your calls on a round, are on your questions page: a private page on your Claude account. Every question there shows what will be assumed if you say nothing, and work goes ahead on that assumption straight away. Answering later still counts: whatever depended on it is redone.'),
      h('p', null, answerBtn),
      h('p', { class: 'aside' }, 'It opens only when you are signed in to your own Claude account. Nothing you type on this site is sent anywhere.')),

    section('The loop', h('ol', { class: 'steps' }, steps.map(([head, text], i) => h('li', null,
      h('span', { class: 'num steps__n' }, String(i + 1)),
      h('div', null, h('p', { class: 'steps__head' }, head), h('p', { class: 'plain' }, text)))))),

    section('Pictures',
      h('p', { class: 'plain' }, 'Every step of the work ends with a picture, posted under Pictures with an honest label. A sketch is a plan drawn before any CAD. Not reviewed yet means made, but not yet checked by a reviewer. Smoke test means a quick run to prove the tools work, not a result. Reviewed means a reviewer has checked it.'),
      h('p', { class: 'plain' }, 'The same pictures are also on a page of their own, feed.html, next to this site.')),

    section('Open and sealed',
      h('p', { class: 'plain' }, 'This site is served from a public address, because GitHub only serves pages from public repos on this plan. Pictures of our own work and of your own design are open: anyone with the address can see them. The page asks search engines not to list it.'),
      h('p', { class: 'plain' }, 'Pictures that show another maker’s mouse are sealed: they are encrypted before they are published and only open on a device that has opened your private link once. No question and no answer is ever published here.'),
      savedKey()
        ? h('div', null, h('p', { class: 'plain' }, 'This device holds the key, so the sealed pictures show here.'), h('p', null, lockBtn))
        : keyForm(ctx)),

    section('Your three calls',
      h('dl', { class: 'glosses' },
        h('div', { class: 'gloss' }, h('dt', null, 'Pick'), h('dd', null, 'Build on this one. It becomes a starting point for the next round.')),
        h('div', { class: 'gloss' }, h('dt', null, 'More like this'), h('dd', null, 'Not the one yet, but the idea is good. Expect variations of it next round.')),
        h('div', { class: 'gloss' }, h('dt', null, 'Reject'), h('dd', null, 'Drop this direction. It is written down so nobody tries it again blindly.'))),
      h('p', { class: 'plain' }, 'What you decided is written back into the round and shows on the round, on each candidate and under History.')),

    section('The numbers',
      h('dl', { class: 'glosses' }, METRICS.map((def) => h('div', { class: 'gloss' }, h('dt', null, def.label, h('span', { class: 'th-unit' }, def.unit)), h('dd', null, def.explain)))),
      h('p', { class: 'plain' }, 'Differences are always against the current best. A red dot marks a number that is clearly worse than the current best, or a hard limit that is broken. When something is not known it says unknown; it is never shown as zero.')),

    section('The stress picture',
      h('p', { class: 'plain' }, 'Grey means barely loaded. Blue means working, with more than twice the strength it needs. Yellow through red means the material is being asked for more than half of what it can take; red is where it first reaches its strength. The scale is the same for every candidate, so two pictures can be compared by eye.')),

    section('Kept in this browser',
      h('p', { class: 'plain' }, 'Your light or dark choice, and the key from your private link if you opened it here. Nothing else.'),
      leftovers.any() ? h('div', null,
        h('p', { class: 'plain' }, 'This browser still holds drafts, and perhaps a GitHub token, from the old version of this site, which could send. Nothing uses them now.'),
        h('p', null, oldBtn), oldNote) : null));

  return { title: 'About', node };
}
