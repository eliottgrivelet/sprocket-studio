// Home: the cutting mat. A real robot drives on the line track, with its test result
// taped next to it and the parts it needs; then the five steps, the trailer, then community builds.
import { h } from '../ui/dom.js';
import { nav, footer } from '../ui/chrome.js';
import { currentUser } from '../data/db.js';
import * as P from '../data/projects.js';
import { EXAMPLES } from '../data/seed.js';
import { partsList } from '../editor/parts-list.js';
import { mountHeroSim } from './hero-sim.js';

const STEPS = [
  ['Build', 'Drop motors, wheels and sensors onto the grid.'],
  ['Wire', 'Connect each part to a pin on the Arduino.'],
  ['Code', 'Snap blocks together or write real Arduino C++.'],
  ['Test', 'Run it on a track or in a room and watch the pins.'],
  ['Build it for real', 'Get the parts list and export parts to 3D print.'],
];

function stillSrc() {
  const name = document.documentElement.dataset.theme === 'light' ? 'hero-test-light.png' : 'hero-test-dark.png';
  return new URL(`../../assets/${name}`, import.meta.url).href;
}

// "Gear motor" reads "gear motor" mid-sentence; "IR line sensor", "Arduino Uno" and "NeoPixel strip" keep their capitals.
const lowerFirst = (s) => { const w = s.split(' ')[0]; return /^[A-Z][a-z]+$/.test(w) && w !== 'Arduino' ? s[0].toLowerCase() + s.slice(1) : s; };

export default function landing({ app }) {
  const u = currentUser();
  const robot = EXAMPLES.lineFollower();
  const list = partsList(robot.content);

  const still = h('img', { src: stillSrc(), alt: 'The Line Follower example robot driving along a black line on the line track', width: 960, height: 640 });
  const onTheme = () => { still.src = stillSrc(); };
  window.addEventListener('themechange', onTheme);
  const sim = h('div', { class: 'hero-sim' }, still);

  const parts = h('div', { class: 'parts-card drop' },
    h('h2', null, 'You’ll need'),
    h('ul', null, ...list.buy.map((r) => h('li', null, `${r.count} × ${lowerFirst(r.label)}${r.detail ? `, ${r.detail}` : ''}`))));

  const asset = (name) => new URL(`../../assets/${name}`, import.meta.url).href;
  const trailer = h('section', { class: 'home-trailer', 'aria-labelledby': 'trailer-title' },
    h('h2', { id: 'trailer-title' }, 'Watch the trailer'),
    h('video', { controls: true, preload: 'none', playsinline: true, poster: asset('trailer-poster.jpg'), width: 1280, height: 720,
      'aria-label': 'Sprocket Studio trailer: building a robot, wiring it, coding it with blocks and testing it in the simulator (52 seconds, music only)' },
      h('source', { src: asset('trailer.mp4'), type: 'video/mp4' })));

  const community = h('section', { class: 'home-community', hidden: true },
    h('h2', null, 'Built by the community'),
    h('div', { class: 'bench' }));

  app.append(
    nav('/'),
    h('main', null,
      h('section', { class: 'home-mat' },
        h('div', { class: 'ruler', 'aria-hidden': 'true' }),
        h('div', { class: 'home-copy' },
          h('h1', null, 'Test your robot before you build it.'),
          h('p', null, 'Design it in 3D, wire it to a virtual Arduino, write the code, and watch it drive with real physics. When it works, build the real one.'),
          h('div', { class: 'home-cta' },
            h('a', { class: 'btn lg tape', href: u ? '#/dashboard' : '#/signup' }, 'Start a robot'),
            h('a', { class: 'btn lg on-mat', href: '#/community' }, 'See what others built'))),
        h('div', { class: 'home-shot' },
          h('span', { class: 'tape-label drop' }, 'Line follower, test 3: stays on the line'),
          sim,
          parts)),
      h('ol', { class: 'home-steps' }, ...STEPS.map(([title, text], i) =>
        h('li', null, h('h2', null, h('span', { class: 'n', 'aria-hidden': 'true' }, String(i + 1)), title), h('p', null, text)))),
      trailer,
      community),
    footer(),
  );

  loadCommunity(community);
  const stopSim = mountHeroSim(sim, robot.content);
  return { cleanup() { stopSim(); window.removeEventListener('themechange', onTheme); } };
}

async function loadCommunity(section) {
  let rows = [];
  try { rows = await P.listCommunity({ limit: 3 }); } catch { return; }
  if (!rows.length) return;
  section.querySelector('.bench').append(...rows.map((p) => h('article', { class: 'robot' },
    h('a', { class: 'print', href: `#/view/${p.id}`, 'aria-label': `View ${p.title}` },
      p.thumbnail ? h('img', { src: p.thumbnail, alt: '', loading: 'lazy' }) : h('span', { class: 'ph' })),
    h('div', { class: 'robot-line' }, h('h3', { class: 'name', title: p.title }, p.title)),
    h('div', { class: 'meta' }, `by ${p.author_name || 'a maker'}`))));
  section.hidden = false;
}
