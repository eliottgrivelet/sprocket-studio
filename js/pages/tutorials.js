// Tutorials, laid out like the pages of a kit manual: numbered, in the order to do them,
// each saying what you'll learn and roughly how long it takes.
import { h, toast } from '../ui/dom.js';
import { nav, footer } from '../ui/chrome.js';
import { currentUser } from '../data/db.js';
import { createProject } from '../data/projects.js';
import { EXAMPLES } from '../data/seed.js';
import { navigate } from '../router.js';
import { icon } from '../ui/icons.js';

const TUTORIALS = [
  { n: 1, title: 'Your first build', make: null, pic: 'wheel', minutes: 10,
    learn: 'Placing parts, and how wheels attach to motors.',
    text: 'Create a robot, add a Chassis plate, two Gear motors and two Wheels (they auto-attach), a Ball caster and an Arduino. Rotate the right motor 180° and tick Reverse.' },
  { n: 2, title: 'Button, LED and buzzer with blocks', make: 'blocksDemo', pic: 'blocks', minutes: 10,
    learn: 'Inputs and outputs, with code blocks.',
    text: 'Open the Code tab and switch to Blocks. Change the note, add a wait, and press the button in the simulator.' },
  { n: 3, title: 'Obstacle avoider', make: 'avoider', pic: 'ultrasonic', minutes: 15,
    learn: 'Reading a distance sensor, and the Serial monitor.',
    text: 'Read an ultrasonic sensor with pulseIn(), print distances to the Serial monitor and steer away from walls.' },
  { n: 4, title: 'Line follower', make: 'lineFollower', pic: 'sensor', minutes: 15,
    learn: 'Steering with two sensors, and tuning by testing.',
    text: 'Two IR sensors straddle a black line. Tune the turn speeds so it gets round the loop faster.' },
  { n: 5, title: 'Low gravity', make: null, pic: 'globe', minutes: 5,
    learn: 'How gravity and grip change the same robot.',
    text: 'In Test, switch World to Moon or Mars. Same code, very different robot. Why does it skid?' },
];

export default function tutorials({ app }) {
  const start = async (t) => {
    if (!currentUser()) { navigate('/signup?redirect=/tutorials'); return; }
    const ex = t.make ? EXAMPLES[t.make]() : { title: 'My first robot', content: { version: '1.1', objects: [] } };
    let row;
    try { row = await createProject({ ...ex, title: `${t.title}` }); } catch (e) { toast(e.message, 'error'); return; }
    toast('Tutorial project created');
    navigate(`/project/${row.id}`);
  };
  app.append(nav('/tutorials'), h('main', { class: 'page' },
    h('h1', null, 'Tutorials'),
    h('p', { class: 'muted', style: { margin: '0 0 26px' } }, 'Do them in order. Each one opens a starter robot in your workshop.'),
    h('ol', { class: 'manual' }, ...TUTORIALS.map((t) => h('li', null,
      h('div', { class: 'num', 'aria-hidden': 'true' }, String(t.n)),
      h('div', { class: 'pic', 'aria-hidden': 'true' }, icon(t.pic, { size: 44 })),
      h('div', null,
        h('h2', null, t.title),
        h('p', { class: 'learn' }, `You’ll learn: ${t.learn.charAt(0).toLowerCase()}${t.learn.slice(1)}`),
        h('p', { class: 'how' }, t.text)),
      h('div', { class: 'go' },
        h('span', { class: 'time' }, `About ${t.minutes} min`),
        h('button', { class: 'btn primary', onclick: () => start(t), 'aria-label': `Start tutorial ${t.n}: ${t.title}` }, 'Start')))))),
  footer());
}
