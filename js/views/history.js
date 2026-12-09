// History: every round and what was decided. Read-only: calls and comments are made on the questions
// page, and the agents write what was decided back into the round files, which is what shows here.

import { h, day, plural, route } from '../dom.js';
import { isBaseline } from '../data.js';
import { CALL_WORDS } from '../components.js';
import { QUESTIONS_PAGE, QUESTIONS_WORDS } from '../config.js';

// -> { word, said (your own words, shown in quotes), why (the agents' words), reply }
function callLine(c) {
  if (c.status === 'withdrawn') return { word: 'Withdrawn', why: c.notes[0] || '' };
  if (c.status === 'baseline') return { word: 'Carried over as the best' };
  const d = c.decision;
  if (!d) return { word: 'No call yet' };
  return { word: CALL_WORDS[d.choice] || d.choice, said: d.comment, reply: d.reply };
}

export default function historyView(ctx) {
  const { data } = ctx;
  const node = h('div', { class: 'page' },
    h('header', { class: 'head' },
      h('p', { class: 'label' }, 'History'),
      h('h1', { class: 'h1', tabindex: '-1' }, data.rounds.length ? `${plural(data.rounds.length, 'round')} so far` : 'No rounds yet'),
      h('p', { class: 'lede' }, 'Each round, what you decided about it, and what was done with that. Ideas that failed review were never shown and are not listed here. ',
        'Your calls are made on ', h('a', { href: QUESTIONS_PAGE, target: '_blank', rel: 'noopener noreferrer' }, 'your questions page'), '.')));

  if (!data.rounds.length) {
    node.append(h('section', { class: 'section' },
      h('h2', { class: 'label section__label' }, 'Nothing yet'),
      h('div', { class: 'section__body' },
        h('p', { class: 'plain' }, 'The first round shows up here once it has passed review. Until then the work is in ',
          h('a', { href: '#/pictures' }, 'the pictures'), '.'),
        h('p', null, h('a', { class: 'btn btn--quiet btn--answer', href: QUESTIONS_PAGE, target: '_blank', rel: 'noopener noreferrer' }, QUESTIONS_WORDS)))));
  }

  // ---- rounds, newest first
  for (const round of data.rounds.slice().reverse()) {
    const list = h('ul', { class: 'lines lines--calls' }, round.candidates.map((c) => {
      const line = callLine(c);
      return h('li', null,
        h('span', { class: 'lines__what' }, line.word),
        h('a', { href: route('candidate', round.id, c.id) }, c.name),
        (data.latest && data.latest.baseline === c) || isBaseline(round, c) ? h('span', { class: 'aside' }, ' current best') : null,
        line.said ? h('span', { class: 'lines__note' }, `“${line.said}”`) : null,
        line.why ? h('span', { class: 'lines__note' }, line.why) : null,
        line.reply ? h('span', { class: 'lines__note' }, `Reply: ${line.reply}`) : null);
    }));
    node.append(h('section', { class: 'section' },
      h('h2', { class: 'label section__label' }, `${round.id} · ${day(round.date, true)}${round.sample ? ' · sample' : ''}`),
      h('div', { class: 'section__body' },
        h('h3', { class: 'h2' }, h('a', { href: route('round', round.id) }, round.title)),
        round.summary ? h('p', { class: 'plain' }, round.summary) : null,
        round.outcome
          ? h('p', { class: 'plain' }, h('span', { class: 'label lede__label' }, 'What was decided'), round.outcome)
          : h('p', { class: 'plain' }, h('span', { class: 'label lede__label' }, 'Status'),
            round.status === 'closed' ? 'Closed.' : (round.sample ? 'A made-up round. Nothing is waiting.' : 'Open. Your calls go on your questions page.')),
        list)));
  }

  return { title: 'History', node };
}
