// /privacy and /terms.
//
// Operator details are in LEGAL below (js/config.js `legal` can override them).
// Not legal advice: have a lawyer review both pages. They describe what
// the app actually does; if you add analytics, ads, payments or new third parties,
// update them.

import { h } from '../ui/dom.js';
import { nav, footer } from '../ui/chrome.js';
import { CONFIG } from '../config.js';

const LEGAL = {
  operator: 'Sprocket Studio', // person or company running the site
  contact: 'hello@sprocket-studio.com',
  country: 'Canada', // whose law governs the terms
  updated: 'December 6, 2026',
  minAge: 13,
  ...(CONFIG.legal || {}),
};
const SITE = CONFIG.siteName || 'Sprocket Studio';

const sec = (title, ...body) => h('section', null, h('h2', null, title), ...body);
const p = (...t) => h('p', null, ...t);
const ul = (...items) => h('ul', null, ...items.map((i) => h('li', null, ...[].concat(i))));
const mail = () => h('a', { href: `mailto:${LEGAL.contact}` }, LEGAL.contact);
const placeholder = () => (Object.values(LEGAL).some((v) => typeof v === 'string' && v.startsWith('['))
  ? h('div', { class: 'note', style: { marginBottom: '20px' } }, 'Template: the site operator has not filled in their details yet.') : null);

function page(app, route, title, ...content) {
  app.append(nav(route), h('main', { class: 'page narrow legal' },
    placeholder(),
    h('h1', null, title), h('p', { class: 'muted' }, `Last updated: ${LEGAL.updated}`),
    ...content), footer());
}

export function privacy({ app }) {
  page(app, '/privacy', 'Privacy policy',
    p(`${SITE} is run by ${LEGAL.operator} ("we"). This page explains what we collect when you use ${SITE}, why, and your choices. Questions or requests: `, mail(), '.'),
    sec('What we collect',
      ul(
        [h('b', null, 'Account details: '), 'your email address, the display name you choose, and (if you sign in with Google or GitHub) the name and email those services share with us. Passwords are stored only as a secure hash by our database provider.'],
        [h('b', null, 'What you make: '), 'robots, their code, thumbnails, and 3D-print files you upload; whether each robot is published; likes; share links you create.'],
        [h('b', null, 'Technical data: '), 'like any website, our hosting provider receives your IP address and browser details with each request. We use them to run the service, prevent abuse (for example, rate limits) and fix problems.'],
        [h('b', null, 'Error reports: '), 'if something in the app crashes, it sends us the error message, the page it happened on, your browser type and the app version, so we can fix it. Email addresses and links are removed first, nothing identifies your account, and reports are deleted after 30 days.'],
      )),
    sec('What we don\'t do',
      ul('No advertising, no ad trackers, no selling or renting your data.', 'No analytics cookies. We store your sign-in session in your browser\'s local storage so you stay logged in, and your work in IndexedDB for speed. These are necessary for the service to work.')),
    sec('Who can see your work',
      ul('Robots are private until you publish them or share a link.',
        'Published robots, with your display name, can be seen, liked and copied by anyone.',
        'Anyone with a share link can view that robot and make their own copy.',
        '3D-print files you add to a robot are stored at an unguessable address so viewers of your published or shared robots can load them.')),
    sec('Services we use',
      p('These providers process data on our behalf, only to run the service:'),
      ul(
        [h('b', null, 'Supabase'), ' (database, sign-in, file storage).'],
        [h('b', null, 'Cloudflare'), ' (hosting and network).'],
        [h('b', null, 'Google / GitHub'), ', only if you choose to sign in with them.'],
        [h('b', null, 'Resend'), ' (sends account emails such as sign-up confirmations and password resets).'],
        [h('b', null, 'Thingiverse'), ': when you search it from the Print tab, your search words go through our server to it. It doesn\'t receive your account details. The Printables and MakerWorld buttons simply open those sites in a new tab, where their own privacy policies apply.'],
      )),
    sec('How long we keep it',
      p('Your account and robots are kept until you delete them. Deleting your account removes your account details, robots, likes, share links and uploaded files from our systems (backups expire within 30 days). Copies other people made of your public robots are theirs and are not deleted.')),
    sec('Your rights',
      p('You can see and change your details on the ', h('a', { href: '#/account' }, 'Account'), ' page, download all your data, and delete your account. Depending on where you live (for example under Canada\'s PIPEDA, the GDPR or UK GDPR, or US state laws such as the CCPA) you may also have rights to access, correct, restrict or object to processing, and to complain to your data protection authority. Contact ', mail(), ' and we\'ll respond within 30 days.'),
      p('Our legal bases (GDPR): performing our contract with you (running your account and the service), and our legitimate interests (security, preventing abuse, improving the service).')),
    sec('Children',
      p(`${SITE} is for people aged ${LEGAL.minAge} and over (16 in countries that require it, unless a parent or guardian consents). We don't knowingly collect data from younger children; if you believe a child has signed up, contact us and we'll delete the account.`)),
    sec('International transfers',
      p('Our providers may process data outside your country. Where required, they use safeguards such as the EU Standard Contractual Clauses.')),
    sec('Changes',
      p('If we change this policy in a meaningful way, we\'ll update the date above and, for significant changes, tell signed-in users in the app.')),
  );
}

export function terms({ app }) {
  page(app, '/terms', 'Terms of use',
    p(`These terms are an agreement between you and ${LEGAL.operator} about using ${SITE}. By creating an account or using the site you agree to them. Contact: `, mail(), '.'),
    sec('Who can use it',
      p(`You must be at least ${LEGAL.minAge} (or 16, or have a parent's or guardian's consent, where local law requires). Keep your password safe; you're responsible for activity on your account.`)),
    sec('Your content',
      ul('You keep ownership of the robots, code and files you create or upload.',
        `When you publish a robot or share its link, you let other ${SITE} users view it, and copy and modify it within ${SITE} (that's what "Build your own" does). You can unpublish at any time; copies already made remain.`,
        'You give us permission to store, display and process your content as needed to run the service.',
        'Only upload or publish things you have the right to. Many 3D models on Thingiverse, Printables and elsewhere have licences (for example "non-commercial" or "attribution required"). Follow them, and keep the attribution the importer adds.')),
    sec('Acceptable use',
      p('Don\'t:'),
      ul('break the law, or upload content that infringes someone else\'s rights;',
        'post anything hateful, harassing, sexual, or otherwise harmful, especially toward children;',
        'try to break, overload, scrape or get around the security or rate limits of the service;',
        'impersonate others or use the service to spam.'),
      p('We may remove content or suspend accounts that break these rules. To report something, email ', mail(), '.')),
    sec('Simulation is not reality',
      p(`${SITE} is a learning and design tool. Its physics, electronics and code simulation are approximations. Don't rely on them for real-world safety: check real circuits, robots and weapons-style mechanisms with proper care, supervision and safety equipment.`)),
    sec('The service',
      p('The service is provided "as is", without warranties. We may change, pause or end features. We\'ll try to give notice before shutting down so you can download your data from the Account page.'),
      p('To the extent the law allows, we aren\'t liable for indirect losses or lost data, and our total liability is limited to 50 Canadian dollars or the amount you paid us in the last 12 months, whichever is more. Nothing here limits rights you have as a consumer that can\'t be waived.')),
    sec('Third-party services',
      p('Searching Thingiverse, opening Printables or MakerWorld, or signing in with Google or GitHub uses those services; their own terms apply to them.')),
    sec('Ending',
      p('You can delete your account at any time on the ', h('a', { href: '#/account' }, 'Account'), ' page. We may end these terms for accounts that seriously or repeatedly break them.')),
    sec('Law and changes',
      p(`These terms are governed by the laws of ${LEGAL.country}, without removing protections your own country's consumer law gives you. If we change them meaningfully, we'll update the date above and tell signed-in users.`)),
  );
}
