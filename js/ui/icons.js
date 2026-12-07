// Line icons, drawn for Sprocket Studio on a 20px grid: 1.75 stroke, round caps,
// currentColor. icon(name) returns an inline <svg>; decorative unless given a label.
const C = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}"/>`;
const P = (d) => `<path d="${d}"/>`;
const DOT = (cx, cy) => `<circle cx="${cx}" cy="${cy}" r="1.1" fill="currentColor" stroke="none"/>`;

const ICONS = {
  // ---- shapes
  box: P('M4 7l6-3 6 3v6l-6 3-6-3z') + P('M4 7l6 3 6-3') + P('M10 10v6'),
  sphere: C(10, 10, 6.5) + P('M3.6 10c2.2 2.4 10.6 2.4 12.8 0'),
  cylinder: P('M5 6c0-1.1 2.2-2 5-2s5 .9 5 2-2.2 2-5 2-5-.9-5-2z') + P('M5 6v8c0 1.1 2.2 2 5 2s5-.9 5-2V6'),
  cone: P('M4 14L10 3l6 11') + P('M4 14c0 1.1 2.7 2 6 2s6-.9 6-2-2.7-2-6-2-6 .9-6 2z'),
  torus: P('M2.5 10c0-2.2 3.4-4 7.5-4s7.5 1.8 7.5 4-3.4 4-7.5 4-7.5-1.8-7.5-4z') + P('M7 9.6c1.6 1 4.4 1 6 0'),
  wedge: P('M3 15h14V6z') + P('M17 6l-3 2.5v6.5'),
  tube: P('M5 6c0-1.1 2.2-2 5-2s5 .9 5 2-2.2 2-5 2-5-.9-5-2z') + P('M5 6v8c0 1.1 2.2 2 5 2s5-.9 5-2V6') + P('M8 6c0-.4.9-.8 2-.8s2 .4 2 .8-.9.8-2 .8-2-.4-2-.8z'),
  plate: P('M3 9l7-3 7 3-7 3z') + P('M3 9v2l7 3 7-3V9'),
  combine: C(7.5, 10, 4.8) + C(12.5, 10, 4.8),
  mesh: P('M4 15L10 4l6 11z') + P('M10 4v11') + P('M4 15l6-4 6 4'),
  // ---- mechanical
  wheel: C(10, 10, 7) + C(10, 10, 2.4) + P('M10 3v4.6M10 12.4V17M3 10h4.6M12.4 10H17'),
  caster: P('M6 4h8M10 4v5') + C(10, 13, 3.4),
  motor: P('M3 6h10v8H3z') + P('M13 9h4v2h-4') + P('M6 6V4.5M10 6V4.5'),
  servo: P('M3 8h11v7H3z') + P('M9 8V5') + P('M5.5 5h7'),
  stepper: P('M4 4h12v12H4z') + C(10, 10, 3) + DOT(10, 10),
  gripper: P('M6 3v5l-2 4v5') + P('M14 3v5l2 4v5') + P('M6 8h8'),
  // ---- electronics
  board: P('M3 5h14v10H3z') + P('M6 5v2M9 5v2M12 5v2M15 5v2') + P('M7 10h4v3H7z'),
  battery: P('M3 7h12v6H3z') + P('M15 9h2v2h-2') + P('M6 9v2M8.5 9v2'),
  ultrasonic: P('M2 6h16v8H2z') + C(6.5, 10, 2.4) + C(13.5, 10, 2.4),
  sensor: P('M6 3h8v5H6z') + P('M10 8v4') + P('M7 12.5l3 3 3-3') + P('M5 17h10'),
  led: P('M7 11.5a4 4 0 1 1 6 0c-.7.8-1 1.4-1 2.5H8c0-1.1-.3-1.7-1-2.5z') + P('M8 16.5h4'),
  buzzer: P('M4 8h3l4-3v10l-4-3H4z') + P('M14 7.5c1 1.4 1 3.6 0 5'),
  knob: C(10, 10, 6) + P('M10 10l3.2-3.2'),
  screen: P('M3 4h14v9H3z') + P('M7 17h6M10 13v4'),
  compass: C(10, 10, 7) + P('M10 5.5v9M5.5 10h9'),
  leds: C(6, 6, 2) + C(14, 6, 2) + C(6, 14, 2) + C(14, 14, 2),
  receiver: DOT(10, 10) + P('M6.5 13.5a5 5 0 0 1 0-7') + P('M13.5 6.5a5 5 0 0 1 0 7') + P('M4 16a8.5 8.5 0 0 1 0-12') + P('M16 4a8.5 8.5 0 0 1 0 12'),
  button: P('M4 13h12v3H4z') + P('M7 13v-2a3 3 0 0 1 6 0v2'),
  // ---- 3D print
  gear: C(10, 10, 2.6) + C(10, 10, 5.6) + P('M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4'),
  bracket: P('M5 3h3v10h9v3H5z'),
  mount: P('M3 6h3v8h8V6h3') + P('M6 14v2h8v-2'),
  horn: C(6.5, 10, 2.2) + P('M8.6 9.2l8-1.2v4l-8-1.2'),
  standoff: P('M6 4h8l2 3-2 3H6L4 7z') + P('M4 7v6l2 3h8l2-3V7'),
  pulley: C(10, 10, 6.5) + C(10, 10, 4) + DOT(10, 10),
  holeplate: P('M3 5h14v10H3z') + DOT(6.5, 8) + DOT(10, 8) + DOT(13.5, 8) + DOT(6.5, 12) + DOT(10, 12) + DOT(13.5, 12),
  print: P('M6 7V3h8v4') + P('M4 7h12v7H4z') + P('M6 12h8v5H6z'),
  // ---- steps and tools
  wire: P('M3 14c4.5 0 4.5-8 9-8h5') + P('M3 14H2M17 6h1') + C(3.5, 14, 1.2) + C(16.5, 6, 1.2),
  code: P('M7 6l-4 4 4 4') + P('M13 6l4 4-4 4'),
  blocks: P('M4 4h5v5H4zM11 4h5v5h-5zM4 11h5v5H4zM11 11h5v5h-5z'),
  robot: P('M5 7h10v8H5z') + P('M10 4v3') + C(10, 3.4, .9) + DOT(8, 11) + DOT(12, 11) + P('M3 10v3M17 10v3'),
  move: P('M10 3v14M3 10h14') + P('M8 5l2-2 2 2M8 15l2 2 2-2M5 8l-2 2 2 2M15 8l2 2-2 2'),
  target: C(10, 10, 5.5) + P('M10 2.5v4M10 13.5v4M2.5 10h4M13.5 10h4'),
  bolt: P('M11 2L4.5 11h5l-1 7 6.5-9h-5z'),
  sliders: P('M4 6h12M4 14h12') + C(8, 6, 2) + C(13, 14, 2),
  // ---- actions
  play: P('M7 5l8 5-8 5z'),
  pause: P('M7 5v10M13 5v10'),
  restart: P('M4.5 10a5.5 5.5 0 1 0 1.8-4.1') + P('M4.5 3.5v3h3'),
  share: P('M10 3v10') + P('M6 7l4-4 4 4') + P('M4 12v4h12v-4'),
  copy: P('M7 7h9v9H7z') + P('M4 13V4h9'),
  trash: P('M4 6h12') + P('M8 6V4h4v2') + P('M6 6l1 10h6l1-10'),
  like: P('M10 16s-6-3.6-6-8a3.2 3.2 0 0 1 6-1.6A3.2 3.2 0 0 1 16 8c0 4.4-6 8-6 8z'),
  liked: '<path d="M10 16s-6-3.6-6-8a3.2 3.2 0 0 1 6-1.6A3.2 3.2 0 0 1 16 8c0 4.4-6 8-6 8z" fill="currentColor"/>',
  report: P('M5 17V3') + P('M5 4h9l-2 3 2 3H5'),
  more: DOT(4.5, 10) + DOT(10, 10) + DOT(15.5, 10),
  sun: C(10, 10, 3.4) + P('M10 2.5v1.8M10 15.7v1.8M2.5 10h1.8M15.7 10h1.8M4.7 4.7l1.3 1.3M14 14l1.3 1.3M4.7 15.3L6 14M14 6l1.3-1.3'),
  moon: P('M15.5 12.5A6.5 6.5 0 0 1 7.5 4.5a6.5 6.5 0 1 0 8 8z'),
  palette: P('M10 2.5a7.5 7.5 0 0 0 0 15c1.2 0 1.8-.8 1.8-1.7 0-1.2-1-1.6-1-2.6 0-.9.7-1.5 1.7-1.5h1.6a3.4 3.4 0 0 0 3.4-3.4C17.5 5 14.2 2.5 10 2.5z') + C(6.4, 9, 1) + C(8.6, 5.9, 1) + C(12.3, 6.2, 1),
  // ---- hardware (parts library)
  screw: P('M7 3h6v4H7z') + P('M10 7v10') + P('M8 9.5l4 1M8 12.5l4 1M8 15.5l4 1'),
  nut: P('M10 3l6 3.5v7L10 17l-6-3.5v-7z') + C(10, 10, 2.6),
  washer: C(10, 10, 6.5) + C(10, 10, 2.5),
  extrusion: P('M4 4h12v12H4z') + P('M8.5 4v3h3V4M16 8.5h-3v3h3M11.5 16v-3h-3v3M4 11.5h3v-3H4'),
  foot: P('M10 3v8') + P('M7.5 11h5') + P('M4 16c0-2.2 2.7-4 6-4s6 1.8 6 4z'),
  hinge: P('M3 6h6v8H3zM11 6h6v8h-6z') + P('M10 4v12'),
  tray: P('M3 8v7h14V8') + P('M3 8h2M15 8h2') + P('M6 11h8'),
  damper: P('M6 4h8M6 16h8') + P('M7 4c-1 4 7 8 6 12M13 4c1 4-7 8-6 12'),
  guard: P('M10 3l6 2.5V10c0 3.4-2.6 6-6 7-3.4-1-6-3.6-6-7V5.5z') + P('M7 9h6M7 12h6'),
  strip: P('M3 8h14v4H3z') + P('M5 12v3M8 12v3M11 12v3M14 12v3'),
  pin: P('M10 2.5v15') + C(10, 4.5, 2) + P('M8 14h4'),
  clip: P('M14.5 6A6 6 0 1 0 15.5 12') + P('M14.5 6l1.5-1M15.5 12l1.5 1'),
  shaft: P('M3 8.5h14v3H3z') + P('M6 8.5v3M14 8.5v3'),
  bearing: C(10, 10, 7) + C(10, 10, 3) + DOT(10, 5) + DOT(15, 10) + DOT(10, 15) + DOT(5, 10),
  coupling: P('M3 7h5v6H3zM12 7h5v6h-5z') + P('M8 9h4M8 11h4'),
  linkage: P('M5 7h10a3 3 0 0 1 0 6H5a3 3 0 0 1 0-6z') + C(5, 10, 1.2) + C(15, 10, 1.2),
  spring: P('M10 2v2M10 16v2') + P('M6 4l8 2-8 2 8 2-8 2 8 2-8 2'),
  belt: P('M5 6h10a4 4 0 0 1 0 8H5a4 4 0 0 1 0-8z') + C(5, 10, 2) + C(15, 10, 2),
  actuator: P('M2.5 7.5h9v5h-9z') + P('M11.5 10H17') + C(17.5, 10, 1),
  rail: P('M2 13h16') + P('M2 15.5h16') + P('M6 7h8v6H6z'),
  cup: P('M5 9h10l-2 5H7z') + P('M10 9V3') + P('M8 3h4'),
  tank: P('M6 4h8a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z') + P('M10 4V2'),
  pump: C(8, 11, 5) + P('M12.5 9H17v4h-4') + P('M8 6V3h3'),
  valve: P('M2 13h5M13 13h5') + P('M7 10h6v6H7z') + P('M10 10V6') + P('M7 6h6'),
  gauge: C(10, 10, 7) + P('M10 10l3.5-3.5') + P('M10 17v1.5'),
  fitting: P('M3 8h14v4H3z') + P('M6 6v8M14 6v8'),
  hose: P('M3 14c3 0 3-8 7-8s4 8 7 8'),
  fan: P('M3 3h14v14H3z') + C(10, 10, 1.5) + P('M10 8.5c0-3 3-4 4-2M11.5 10c3 0 4 3 2 4M10 11.5c0 3-3 4-4 2M8.5 10c-3 0-4-3-2-4'),
  heatsink: P('M3 15h14') + P('M5 15V6M8 15V4M11 15V4M14 15V6'),
  magnet: P('M5 3.5v6.5a5 5 0 0 0 10 0V3.5h-3.2V10a1.8 1.8 0 0 1-3.6 0V3.5z') + P('M5 6.5h3.2M11.8 6.5H15'),
  grid: P('M3.5 3.5h13v13h-13zM3.5 7.8h13M3.5 12.2h13M7.8 3.5v13M12.2 3.5v13'),
  back: P('M12 5l-5 5 5 5'),
  forward: P('M8 5l5 5-5 5'),
  up: P('M5 12.5l5-5 5 5'),
  down: P('M5 7.5l5 5 5-5'),
  check: P('M4 10.5l4 4 8-9'),
  cross: P('M5 5l10 10M15 5L5 15'),
  warning: P('M10 3l8 14H2z') + P('M10 8.5v3.5') + DOT(10, 14.5),
  search: C(9, 9, 5) + P('M12.7 12.7L17 17'),
  plus: P('M10 4v12M4 10h12'),
  download: P('M10 3v10') + P('M6 9l4 4 4-4') + P('M4 16.5h12'),
  upload: P('M10 13V3') + P('M6 7l4-4 4 4') + P('M4 16.5h12'),
  undo: P('M7 5.5L4 8.5l3 3') + P('M4 8.5h8a4 4 0 0 1 0 8h-2'),
  redo: P('M13 5.5l3 3-3 3') + P('M16 8.5H8a4 4 0 0 0 0 8h2'),
  external: P('M8 4H4v12h12v-4') + P('M11 3h6v6') + P('M17 3l-8 8'),
  edit: P('M4 16l1-4 8.5-8.5 3 3L8 15z') + P('M11.5 5.5l3 3'),
  lock: P('M5 9h10v8H5z') + P('M7 9V6.5a3 3 0 0 1 6 0V9'),
  link: P('M8.5 11.5l3-3') + P('M7.2 9.3l-2 2a2.9 2.9 0 0 0 4.1 4.1l2-2') + P('M12.8 10.7l2-2a2.9 2.9 0 0 0-4.1-4.1l-2 2'),
  globe: C(10, 10, 7) + P('M3 10h14') + P('M10 3c2.6 2 2.6 12 0 14M10 3c-2.6 2-2.6 12 0 14'),
  menu: P('M3 5h14M3 10h14M3 15h14'),
  folder: P('M3 5h5l2 2h7v9H3z'),
  frame: P('M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4'),
  enter: P('M16 4v6a3 3 0 0 1-3 3H4') + P('M7 10l-3 3 3 3'),
};

const NS = 'http://www.w3.org/2000/svg';
export const ICON_NAMES = Object.keys(ICONS);

export function icon(name, { size = 18, label } = {}) {
  const body = ICONS[name];
  if (body == null) throw new Error(`No icon called "${name}"`);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('width', size); svg.setAttribute('height', size);
  svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.75'); svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('class', `icon icon-${name}`);
  if (label) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', label); } else svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = body;
  return svg;
}
