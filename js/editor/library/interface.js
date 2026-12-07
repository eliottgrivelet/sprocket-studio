// Switches, inputs, displays, indicators, operator controls and safety parts.
import { epart } from './common.js';

const P = epart('interface');
const m = (id, label, p, specs, tags, x = {}) => P(id, label, 'board', p, specs, { tags, mass: 0.005, ...x });

export default [
  P('toggle_switch', 'Toggle switch', 'round', { d: 12, h: 10, kind: 'lever' }, [['Positions', 'on / off (SPDT)'], ['Rated', '3 A']], { material: 'steel', color: '#d4d4d8', mass: 0.008, tags: 'toggle,flip switch,slide switch,rocker' }),
  P('tilt_switch', 'Tilt switch', 'can', { d: 6, length: 12, plastic: true, wires: '#18181b' }, [['Closes', 'when tipped past ~30°']], { material: 'abs', color: '#a1a1aa', mass: 0.001, tags: 'ball switch,tilt sensor,sw-520d' }),
  P('vibration_motor', 'Vibration motor', 'can', { d: 10, length: 3, plastic: true, wires: '#ef4444' }, [['Voltage', '3 V'], ['Type', 'coin, for buzzing feedback']], { material: 'steel', color: '#a1a1aa', mass: 0.001, tags: 'haptic,buzz motor,coin motor' }),
  P('rgb_led', 'RGB LED', 'round', { d: 5, h: 2, kind: 'dome', base: '#f8fafc' }, [['Pins', 'red, green, blue + common'], ['Mix', 'any colour with PWM']], { material: 'acrylic', color: '#e0f2fe', mass: 0.0005, tags: 'rgb,colour led,common cathode' }),
  P('selector_switch', 'Selector switch', 'round', { d: 22, h: 12, style: 'lever' }, (p) => [['Positions', '2 or 3'], ['Type', p.kind === 'key' ? 'key-operated' : 'knob']], { opts: { kind: [['knob', 'Knob'], ['key', 'Key switch']] }, material: 'abs', color: '#18181b', mass: 0.03, tags: 'rotary selector,key switch,mode switch' }),
  m('joystick', 'Joystick module', { x: 34, z: 26, stick: true, header: 5 }, [['Axes', 'X and Y (analog)'], ['Button', 'press down']], 'thumbstick,analog stick,ps2 joystick', { color: '#18181b' }),
  P('foot_pedal', 'Foot pedal', 'pack', { x: 80, y: 30, z: 120, leads: true }, [['Switch', 'momentary'], ['Rated', '10 A']], { material: 'steel', color: '#27272a', mass: 0.4, tags: 'foot switch,pedal' }),
  m('keypad', 'Keypad', { x: 70, z: 77, keys: 16, pcb: 'black' }, [['Keys', '4 × 4'], ['Pins', '8 (rows and columns)']], 'membrane keypad,matrix keypad,keypad library', { color: '#e5e7eb', mass: 0.01 }),
  m('lcd1602', '16×2 character LCD (I2C)', { x: 80, z: 36, screen: [64, 14], header: 4, pcb: 'green' }, [['Shows', '2 lines of 16 characters'], ['Interface', 'I2C backpack'], ['Library', 'LiquidCrystal_I2C']], 'lcd,1602,character display,20x4', { mass: 0.035 }),
  m('tft_screen', 'TFT screen', { x: 50, z: 86, screen: [44, 60], header: 8, pcb: 'red' }, (p) => [['Size', '2.8 inch, 320 × 240'], ['Type', { tft: 'colour TFT', touch: 'colour TFT with touch', hmi: 'HMI panel with its own controller' }[p.kind]]], 'tft,ili9341,touchscreen,hmi,nextion-style', { opts: { kind: [['tft', 'TFT'], ['touch', 'Touchscreen'], ['hmi', 'HMI panel']] }, mass: 0.04 }),
  m('tm1637', 'TM1637 4-digit display', { x: 42, z: 24, screen: [30, 14], header: 4, pcb: 'blue' }, [['Digits', '4 seven-segment, with colon'], ['Pins', 'CLK and DIO']], 'seven segment,7-segment,clock display', { mass: 0.01 }),
  m('epaper', 'E-paper display', { x: 48, z: 34, screen: [38, 22], header: 8, pcb: 'black' }, [['Size', '2.13 inch'], ['Keeps', 'the picture with the power off']], 'e-ink,epaper', { mass: 0.01 }),
  P('panel_light', 'Panel indicator light', 'round', { d: 16, h: 8, kind: 'dome', base: '#a1a1aa' }, (p) => [['Voltage', '12 V'], ['Colour', p.size]], { opts: { size: [['green', 'Green', {}], ['red', 'Red'], ['amber', 'Amber']] }, material: 'abs', color: '#22c55e', mass: 0.01, tags: 'pilot light,indicator lamp' }),
  P('light_tower', 'Light tower', 'device', { x: 40, y: 20, z: 40, lights: ['#ef4444', '#f59e0b', '#22c55e'] }, [['Lights', 'red, amber, green'], ['Voltage', '24 V']], { material: 'abs', color: '#18181b', mass: 0.3, tags: 'stack light,andon,signal tower' }),
  P('beacon', 'Beacon', 'round', { d: 40, h: 15, kind: 'dome' }, [['Light', 'flashing or rotating'], ['Voltage', '12 V']], { material: 'abs', color: '#f59e0b', mass: 0.08, tags: 'strobe,warning light' }),
  P('speaker', 'Speaker', 'round', { d: 40, h: 6, kind: 'cone' }, [['Power', '3 W, 4 Ω'], ['Needs', 'an amplifier (e.g. PAM8403)']], { material: 'steel', color: '#18181b', mass: 0.03, tags: 'loudspeaker,audio,mp3,dfplayer,transducer' }),
  P('pendant', 'Wired pendant', 'device', { x: 60, y: 30, z: 150, face: '#0b1220', knobs: 1, lights: [] }, [['Has', 'jog buttons, e-stop, enable switch']], { material: 'abs', color: '#facc15', mass: 0.4, tags: 'teach pendant,jog pendant' }),
  P('gamepad', 'Handheld controller', 'device', { x: 150, y: 40, z: 90, knobs: 2 }, [['Connects', 'Bluetooth or USB'], ['Has', '2 sticks, buttons, triggers']], { material: 'abs', color: '#18181b', mass: 0.25, tags: 'game controller,ps4 controller,xbox controller,joypad' }),
  P('deadman_switch', 'Dead-man (enable) switch', 'pack', { x: 30, y: 30, z: 100, leads: true }, [['Positions', '3 (off, enable, panic-off)']], { material: 'abs', color: '#facc15', mass: 0.1, tags: 'enabling switch,hold-to-run' }),
  P('estop', 'Emergency stop', 'round', { d: 40, h: 25, kind: 'mushroom', base: '#facc15' }, [['Latches', 'until twisted to release'], ['Contacts', 'normally closed']], { material: 'abs', color: '#dc2626', mass: 0.08, tags: 'e-stop,kill switch,emergency stop,big red button' }),
  P('door_interlock', 'Guard-door interlock', 'pack', { x: 30, y: 30, z: 80 }, [['Stops', 'the machine when the guard opens']], { material: 'abs', color: '#facc15', mass: 0.1, tags: 'safety switch,interlock' }),
  P('safety_relay', 'Safety relay', 'device', { x: 22, y: 100, z: 115, din: true, screw: 8 }, [['Monitors', 'e-stops and interlocks, two channels']], { material: 'abs', color: '#facc15', mass: 0.2, tags: 'safety controller,pilz-style' }),
];
