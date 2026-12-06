// "Report this build" dialog, used on community cards and the read-only robot view.
import { h, modal, toast } from './dom.js';
import { currentUser } from '../data/db.js';
import * as P from '../data/projects.js';
import { navigate } from '../router.js';

const REASONS = [
  ['inappropriate', 'Inappropriate or offensive', 'Rude words, hateful or adult content, bullying'],
  ['spam', 'Spam or advertising', 'Junk, links to sell something, repeated copies'],
  ['copyright', 'Copied without permission', "Someone else's design posted as their own"],
  ['other', 'Something else', 'Tell us below'],
];

export function reportBuild(project) {
  if (!currentUser()) { navigate(`/login?redirect=${encodeURIComponent(location.hash.slice(1) || '/community')}`); return; }
  modal((box, close) => {
    const err = h('p', { class: 'error-text', role: 'alert' });
    const details = h('textarea', { class: 'input', rows: 3, maxLength: 1000, 'aria-label': 'More details (optional)', placeholder: 'Anything that helps us check it (optional)' });
    const send = h('button', { class: 'btn primary', type: 'submit' }, 'Send report');
    const form = h('form', { class: 'report-form' },
      h('h2', null, `Report “${project.title}”`),
      h('fieldset', null, h('legend', { class: 'tiny' }, "What's wrong with it?"),
        ...REASONS.map(([value, label, hint], i) => h('label', { class: 'reason' },
          h('input', { type: 'radio', name: 'reason', value, required: true, checked: i === 0 }),
          h('span', null, h('b', null, label), h('span', { class: 'tiny' }, hint))))),
      details,
      h('p', { class: 'tiny' }, 'Reports are private: the maker never sees who sent one. We check every report and hide builds that break the rules.'),
      err,
      h('div', { class: 'foot' }, h('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Cancel'), send));
    form.onsubmit = async (e) => {
      e.preventDefault();
      send.disabled = true; err.textContent = '';
      try {
        await P.reportProject(project.id, form.reason.value, details.value);
        close(true);
        toast('Thanks. We\'ll take a look.');
      } catch (x) { err.textContent = x.message; send.disabled = false; }
    };
    box.append(form);
  });
}
