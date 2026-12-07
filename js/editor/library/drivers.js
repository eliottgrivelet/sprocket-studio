// Motor drivers, ESCs, servo boards, signal conditioning and feedback electronics.
import { epart } from './common.js';

const P = epart('drivers');
const mod = (id, label, p, specs, tags, x = {}) => P(id, label, 'board', p, specs, { tags, mass: 0.01, ...x });

export default [
  mod('l298n', 'L298N motor driver', { x: 43, z: 43, sink: 23, terminal: 3, header: 6, pcb: 'red' }, [['Motors', '2 brushed DC or 1 stepper'], ['Supply', '5–35 V'], ['Current', '2 A per motor'], ['Control', 'IN1–IN4 + ENA/ENB (PWM)']], 'h-bridge,dual motor driver,l298', { mass: 0.03 }),
  mod('tb6612', 'TB6612FNG motor driver', { x: 20, z: 20, chip: 5, header: 8, pcb: 'red' }, [['Motors', '2 brushed DC'], ['Supply', '4.5–13.5 V'], ['Current', '1.2 A per motor'], ['Control', 'AIN/BIN + PWMA/PWMB']], 'h-bridge,dual motor driver,small driver', { mass: 0.003 }),
  mod('high_current_driver', 'High-current motor controller', { x: 60, z: 45, sink: 30, terminal: 4, header: 4 }, [['Current', '30 A continuous'], ['Supply', '6–30 V'], ['Control', 'PWM, RC or serial']], 'bts7960,ibt-2,sabertooth-style,big motor driver', { mass: 0.07 }),
  mod('regen_drive', 'Regenerative motor drive', { x: 80, z: 60, sink: 40, terminal: 4, cap: true }, [['Current', '60 A'], ['Braking', 'puts energy back in the battery']], 'regenerative braking,motor controller', { mass: 0.2 }),
  P('esc', 'Brushless ESC', 'pack', { x: 45, y: 10, z: 25, leads: true, label: '#2563eb' }, (p) => [['Current', '30 A'], ['Battery', '2–4S LiPo'], ['Type', { fwd: 'forward only', reversible: 'reversible (3D mode)', sensored: 'sensored' }[p.kind]], ['Signal', 'servo PWM, DShot']], { opts: { kind: [['fwd', 'Forward only'], ['reversible', 'Reversible'], ['sensored', 'Sensored']] }, material: 'abs', color: '#18181b', mass: 0.03, tags: 'esc,speed controller,brushless controller,drone esc' }),
  mod('foc_driver', 'FOC brushless driver', { x: 40, z: 40, chip: 7, terminal: 3, header: 6 }, [['Control', 'field-oriented (smooth, quiet)'], ['Current', '5 A'], ['Feedback', 'encoder input']], 'simplefoc,odrive-style,gimbal driver', { mass: 0.015 }),
  mod('a4988', 'A4988 stepper driver', { x: 20, z: 15, chip: 5, header: 8, sink: 9 }, [['Microsteps', 'up to 1/16'], ['Current', '1 A (2 A cooled)'], ['Control', 'STEP + DIR']], 'stepstick,stepper driver,pololu', { mass: 0.003 }),
  mod('drv8825', 'DRV8825 stepper driver', { x: 20, z: 15, chip: 5, header: 8, sink: 9, pcb: 'purple' }, [['Microsteps', 'up to 1/32'], ['Current', '1.5 A (2.2 A cooled)'], ['Limit', 'set by trimmer']], 'stepstick,current-limited driver', { mass: 0.003 }),
  mod('tmc2209', 'TMC2209 stepper driver', { x: 20, z: 15, chip: 5, header: 8, sink: 9, pcb: 'black' }, [['Microsteps', 'up to 1/256'], ['Current', '2 A'], ['Quiet', 'StealthChop']], 'silent stepper driver,trinamic,microstepping', { mass: 0.004 }),
  mod('stepper_controller', 'Integrated stepper board', { x: 70, z: 50, chip: 8, terminal: 4, usb: true }, [['Axes', '4'], ['Drivers', 'built in'], ['Firmware', 'GRBL / Klipper']], 'cnc shield,3d printer board,grbl board', { mass: 0.04 }),
  mod('pca9685', 'PCA9685 16-channel servo board', { x: 62, z: 25, chip: 7, header: 16, terminal: 2, pcb: 'blue' }, [['Channels', '16 PWM'], ['Interface', 'I2C'], ['Servo power', 'separate terminal']], 'servo driver,pwm expander,servo hat', { mass: 0.01 }),
  mod('bus_servo_adapter', 'Smart-servo interface', { x: 30, z: 25, chip: 5, usb: true, header: 3 }, [['Talks to', 'serial bus servos'], ['From', 'USB or UART']], 'u2d2-style,servo bus adapter,half duplex', { mass: 0.01 }),
  P('servo_drive', 'Industrial servo drive', 'device', { x: 45, y: 160, z: 150, face: '#0b1220', screw: 8 }, [['Power', '400 W'], ['Safety', 'safe torque off (STO) input']], { material: 'steel', color: '#27272a', mass: 1.2, tags: 'ac servo drive,sto' }),
  mod('servo_power_board', 'Servo distribution board', { x: 50, z: 30, header: 12, terminal: 2 }, [['Outputs', '12 servo plugs'], ['Current', '10 A total']], 'servo hub,servo power', { mass: 0.01 }),
  P('uln2003', 'ULN2003 transistor array', 'board', { x: 35, z: 32, chip: 8, header: 4, leds: 4 }, [['Channels', '7 × 500 mA'], ['Use', 'small steppers, relays, lamps']], { tags: 'darlington array,28byj-48 driver', mass: 0.008 }),
  P('optocoupler', 'Optocoupler', 'component', { kind: 'dip', pins: 4 }, [['Isolates', 'a signal with light'], ['Part', 'PC817']], { color: '#18181b', mass: 0.0005, tags: 'opto isolator,pc817' }),
  mod('level_shifter', 'Logic level shifter', { x: 15, z: 13, chip: 2, header: 6 }, [['Converts', '3.3 V ⇄ 5 V'], ['Channels', '4']], 'level converter,bss138', { mass: 0.001 }),
  mod('digital_isolator', 'Digital isolator', { x: 20, z: 15, chip: 5, header: 6 }, [['Isolation', '2.5 kV'], ['Channels', '4']], 'iso7741,signal isolator', { mass: 0.002 }),
  mod('quad_decoder', 'Quadrature decoder', { x: 25, z: 20, chip: 6, header: 6 }, [['Counts', 'encoder pulses in hardware'], ['Interface', 'SPI']], 'ls7366r,encoder counter,encoder receiver', { mass: 0.002 }),
  mod('ina219', 'INA219 current/power sensor', { x: 25, z: 20, chip: 3, header: 6, terminal: 2, pcb: 'purple' }, [['Measures', 'volts, amps and watts'], ['Range', '26 V, ±3.2 A'], ['Interface', 'I2C']], 'current sensor,power monitor,shunt', { mass: 0.002 }),
  mod('hx711', 'HX711 load-cell amplifier', { x: 33, z: 20, chip: 5, header: 4 }, [['Resolution', '24-bit'], ['Reads', 'one load cell']], 'load cell amplifier,scale,weight sensor', { mass: 0.002 }),
  mod('inst_amp', 'Instrumentation amplifier', { x: 20, z: 15, chip: 5, header: 6 }, [['Gain', '1–1000'], ['Part', 'INA128 / AD620']], 'ina128,ad620,sensor amplifier', { mass: 0.002 }),
  P('brake_resistor', 'Braking resistor', 'pack', { x: 80, y: 18, z: 25, leads: true }, [['Value', '10 Ω, 100 W'], ['Use', 'burns off energy when a motor slows']], { material: 'aluminium', color: '#d4d4d8', mass: 0.15, tags: 'dump resistor,regen resistor' }),
];
