// First-run seed: example robots published to the community by a system user.
import { getState, commit, ensureSystemUser, now } from './db.js';
import { createProject } from './projects-local.js';
import { enabled as cloud } from './cloud.js';
import { newObject } from '../editor/catalog.js';
import { SKETCHES } from '../editor/sketches.js';
import { renderThumbnail } from '../editor/thumb.js';

const P = (x, y, z) => ({ x, y, z });

// Shared two-wheel chassis. Robot faces +Z; its left side is +X.
function chassis(prefix) {
  const o = (type, id, extra) => newObject(type, { id: `${prefix}_${id}`, ...extra });
  return [
    o('plate', 'plate', { name: 'Chassis', position: P(0, 0.047, 0), params: { x: 0.12, y: 0.006, z: 0.14 }, color: '#e2e8f0' }),
    o('motor_bo', 'ml', { name: 'Left motor', position: P(0.025, 0.033, 0.03) }),
    o('motor_bo', 'mr', { name: 'Right motor', position: P(-0.025, 0.033, 0.03), rotation: P(0, 180, 0), props: { invert: true } }),
    o('wheel', 'wl', { name: 'Left wheel', position: P(0.081, 0.033, 0.03), attach: { to: `${prefix}_ml` } }),
    o('wheel', 'wr', { name: 'Right wheel', position: P(-0.081, 0.033, 0.03), rotation: P(0, 180, 0), attach: { to: `${prefix}_mr` } }),
    o('caster', 'cs', { name: 'Caster', position: P(0, 0.022, -0.05), params: { r: 0.022 } }),
    o('arduino', 'uno', { name: 'Arduino', position: P(0, 0.0508, -0.02) }),
    o('battery', 'bat', { name: 'Battery', position: P(0, 0.058, 0.035) }),
  ];
}
const motorPins = (p) => ({ [`${p}_ml`]: { IN1: 5, IN2: 6 }, [`${p}_mr`]: { IN1: 9, IN2: 10 } });

function lineFollower() {
  const objs = chassis('lf');
  objs.push(
    newObject('ir_sensor', { id: 'lf_irl', name: 'IR left', position: P(0.009, 0.0432, 0.07) }),
    newObject('ir_sensor', { id: 'lf_irr', name: 'IR right', position: P(-0.009, 0.0432, 0.07) }),
  );
  return {
    title: 'Line Follower', description: 'Two IR sensors keep it on the black loop. Simulate on the Line track.',
    content: { version: '1.1', objects: objs, settings: { world: 'earth', terrain: 'line', gridVisible: true },
      electronics: { controller: 'lf_uno', codeMode: 'code', code: SKETCHES.line.code,
        connections: { ...motorPins('lf'), lf_irl: { OUT: 2 }, lf_irr: { OUT: 3 } } } },
  };
}

function avoider() {
  const objs = chassis('oa');
  objs.push(newObject('ultrasonic', { id: 'oa_us', name: 'Eyes', position: P(0, 0.0605, 0.068) }));
  return {
    title: 'Obstacle Avoider', description: 'Ultrasonic "eyes" spot walls and it backs away. Try the Obstacle room.',
    content: { version: '1.1', objects: objs, settings: { world: 'earth', terrain: 'obstacles', gridVisible: true },
      electronics: { controller: 'oa_uno', codeMode: 'code', code: SKETCHES.avoid.code,
        connections: { ...motorPins('oa'), oa_us: { TRIG: 7, ECHO: 8 } } } },
  };
}

function blocksDemo() {
  const objs = [
    newObject('plate', { id: 'bd_base', name: 'Base', position: P(0, 0.003, 0), params: { x: 0.16, y: 0.006, z: 0.1 }, color: '#1e293b', fixed: true }),
    newObject('arduino', { id: 'bd_uno', name: 'Arduino', position: P(-0.035, 0.0068, 0) }),
    newObject('led', { id: 'bd_led', name: 'Red LED', position: P(0.03, 0.006, -0.02), color: '#ef4444' }),
    newObject('button', { id: 'bd_btn', name: 'Button', position: P(0.045, 0.00775, 0.025) }),
    newObject('buzzer', { id: 'bd_buz', name: 'Buzzer', position: P(0.06, 0.01075, -0.02) }),
  ];
  const blocks = { blocks: { languageVersion: 0, blocks: [{
    type: 'arduino_program', x: 30, y: 30, deletable: false,
    inputs: { LOOP: { block: {
      type: 'controls_if', extraState: { hasElse: true },
      inputs: {
        IF0: { block: { type: 'button_pressed', fields: { C: 'bd_btn' } } },
        DO0: { block: { type: 'led_set', fields: { C: 'bd_led', S: 'HIGH' },
          next: { block: { type: 'buzzer_tone', fields: { C: 'bd_buz' }, inputs: { F: { shadow: { type: 'math_number', fields: { NUM: 523 } } } } } } } },
        ELSE: { block: { type: 'led_set', fields: { C: 'bd_led', S: 'LOW' }, next: { block: { type: 'buzzer_stop', fields: { C: 'bd_buz' } } } } },
      },
    } } },
  }] } };
  const code = `// Generated from blocks. Switch to the C++ tab to edit by hand.

void setup() {
  Serial.begin(9600);
  pinMode(12, OUTPUT); // Red LED SIG
  pinMode(2, INPUT); // Button SIG
  pinMode(8, OUTPUT); // Buzzer SIG
}

void loop() {
  if ((digitalRead(2) == HIGH)) {
    digitalWrite(12, HIGH);
    tone(8, 523);
  } else {
    digitalWrite(12, LOW);
    noTone(8);
  }
}
`;
  return {
    title: 'Button Buzzer (blocks)', description: 'Block-coded starter: press the button to light the LED and beep. Click the button while simulating.',
    content: { version: '1.1', objects: objs, settings: { world: 'earth', terrain: 'flat', gridVisible: true },
      electronics: { controller: 'bd_uno', codeMode: 'blocks', code, blocks,
        connections: { bd_led: { SIG: 12 }, bd_btn: { SIG: 2 }, bd_buz: { SIG: 8 } } } },
  };
}

export const EXAMPLES = { lineFollower, avoider, blocksDemo };

export async function seedIfNeeded() {
  if (cloud) return; // the hosted site starts with an empty community
  const s = getState();
  if (s.seeded) return;
  const sys = ensureSystemUser();
  const order = [blocksDemo, avoider, lineFollower];
  order.forEach((make, i) => {
    const ex = make();
    const row = createProject(ex, sys);
    const stored = s.projects.find((p) => p.id === row.id);
    const t = new Date(Date.now() - (order.length - i) * 3600_000).toISOString();
    Object.assign(stored, { is_public: true, published_at: t, created_at: t, updated_at: t, status: 'completed', completed_at: t, author_name: sys.name, thumbnail: renderThumbnail(ex.content) });
  });
  s.seeded = now();
  commit();
}
