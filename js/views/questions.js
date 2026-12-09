// Questions: not on this site any more (decision S-a). Old links to #/questions land here, on one button
// to B's questions page, where every question is asked and answered. No question text is published here.

import { h } from '../dom.js';
import { QUESTIONS_PAGE, QUESTIONS_WORDS } from '../config.js';

export default function questionsView() {
  return {
    title: 'Questions',
    node: h('div', { class: 'page' },
      h('header', { class: 'head' },
        h('p', { class: 'label' }, 'Questions'),
        h('h1', { class: 'h1', tabindex: '-1' }, 'Questions are on your questions page'),
        h('p', { class: 'lede' }, 'Every question, and every call on a round, is asked on one private page on your Claude account, with what will be assumed if you say nothing.'),
        h('p', null, h('a', { class: 'btn btn--primary btn--answer', href: QUESTIONS_PAGE, target: '_blank', rel: 'noopener noreferrer' }, QUESTIONS_WORDS)),
        h('p', { class: 'aside' }, 'It opens only when you are signed in to your own Claude account.'))),
  };
}
