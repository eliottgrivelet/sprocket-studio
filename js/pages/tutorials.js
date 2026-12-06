import { h, toast } from '../ui/dom.js';
import { nav, footer } from '../ui/chrome.js';
import { currentUser } from '../data/db.js';
import { createProject } from '../data/projects.js';
import { EXAMPLES } from '../data/seed.js';
import { navigate } from '../router.js';

const TUTORIALS = [
  { n: 1, title: 'Your first build', make: null, text: 'Create a robot, add a Chassis plate, two Gear motors and two Wheels (they auto-attach), a Ball caster and an Arduino. Rotate the right motor 180° and tick Reverse.' },
  { n: 2, title: 'Button, LED and buzzer with blocks', make: 'blocksDemo', text: 'Open the Code tab and switch to Block Coding. Change the note, add a wait, and press the button in the simulator.' },
  { n: 3, title: 'Obstacle avoider', make: 'avoider', text: 'Read an ultrasonic sensor with pulseIn(), print distances to the Serial monitor and steer away from walls.' },
  { n: 4, title: 'Line follower', make: 'lineFollower', text: 'Two IR sensors straddle a black line. Tune the turn speeds so it gets round the loop faster.' },
  { n: 5, title: 'Battle bot', make: 'battleBot', text: 'Spin a blade, hunt the red bot with your sensor, and win the arena. Try adding a cannon and fire() it.' },
  { n: 6, title: 'Low gravity', make: null, text: 'In Simulate, switch World to Moon or Mars. Same code, very different robot. Why does it skid?' },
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
    h('p', { class: 'muted', style: { marginBottom: '24px' } }, 'Each tutorial opens a starter robot in your workshop.'),
    ...TUTORIALS.map((t) => h('div', { class: 'tut' }, h('div', { class: 'num' }, t.n), h('div', null, h('h2', { class: 'h3', style: { margin: 0 } }, t.title), h('p', null, t.text)),
      h('button', { class: 'btn primary', onclick: () => start(t) }, 'Start')))), footer());
}
