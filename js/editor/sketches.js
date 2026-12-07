// Starter sketches offered in the C++ tab.

export const SKETCHES = {
  blank: { label: 'Blank sketch', code: `void setup() {
  Serial.begin(9600);
}

void loop() {

}
` },
  blink: { label: 'Blink', code: `// Blink the on-board LED once a second.
void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  Serial.println("on");
  delay(500);
  digitalWrite(LED_BUILTIN, LOW);
  Serial.println("off");
  delay(500);
}
` },
  drive: { label: 'Drive square', code: `// Two-wheel robot: drive forward, turn, repeat.
// Wire each motor's IN1/IN2 to PWM pins in the Wiring tab, then edit these:
#define L1 5
#define L2 6
#define R1 9
#define R2 10

void motors(int left, int right) {
  analogWrite(L1, left > 0 ? left : 0);
  analogWrite(L2, left < 0 ? -left : 0);
  analogWrite(R1, right > 0 ? right : 0);
  analogWrite(R2, right < 0 ? -right : 0);
}

void setup() {
  pinMode(L1, OUTPUT); pinMode(L2, OUTPUT);
  pinMode(R1, OUTPUT); pinMode(R2, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  Serial.println("forward");
  motors(200, 200);
  delay(1500);
  Serial.println("turn");
  motors(160, -160);
  delay(450);
}
` },
  avoid: { label: 'Obstacle avoider', code: `// Drive forward; back up and turn when something is closer than 20 cm.
#define L1 5
#define L2 6
#define R1 9
#define R2 10
#define TRIG 7
#define ECHO 8

void motors(int left, int right) {
  analogWrite(L1, left > 0 ? left : 0);
  analogWrite(L2, left < 0 ? -left : 0);
  analogWrite(R1, right > 0 ? right : 0);
  analogWrite(R2, right < 0 ? -right : 0);
}

long distanceCm() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  return pulseIn(ECHO, HIGH) / 58;
}

void setup() {
  pinMode(L1, OUTPUT); pinMode(L2, OUTPUT);
  pinMode(R1, OUTPUT); pinMode(R2, OUTPUT);
  pinMode(TRIG, OUTPUT); pinMode(ECHO, INPUT);
  Serial.begin(9600);
}

void loop() {
  long d = distanceCm();
  Serial.print("distance: ");
  Serial.println(d);
  if (d < 20) {
    motors(-150, -150);
    delay(400);
    motors(170, -170);
    delay(350);
  } else {
    motors(200, 200);
  }
  delay(50);
}
` },
  line: { label: 'Line follower', code: `// Two IR sensors sit over a black line. Try it on the "Line track" terrain.
#define L1 5
#define L2 6
#define R1 9
#define R2 10
#define IR_LEFT 2
#define IR_RIGHT 3

void motors(int left, int right) {
  analogWrite(L1, left > 0 ? left : 0);
  analogWrite(L2, left < 0 ? -left : 0);
  analogWrite(R1, right > 0 ? right : 0);
  analogWrite(R2, right < 0 ? -right : 0);
}

void setup() {
  pinMode(IR_LEFT, INPUT);
  pinMode(IR_RIGHT, INPUT);
  Serial.begin(9600);
}

int lastSide = 0;  // -1 = line was last seen on the left, 1 = right

void loop() {
  bool left = digitalRead(IR_LEFT) == HIGH;   // HIGH = sensor sees black
  bool right = digitalRead(IR_RIGHT) == HIGH;
  if (left && right) {
    motors(150, 150);                         // centred on the line
  } else if (left) {
    motors(40, 160);                          // line drifting left: steer left
    lastSide = -1;
  } else if (right) {
    motors(160, 40);                          // line drifting right: steer right
    lastSide = 1;
  } else if (lastSide < 0) {
    motors(-80, 140);                         // lost it: spin back toward it
  } else {
    motors(140, -80);
  }
}
` },
  servo: { label: 'Servo sweep', code: `#include <Servo.h>

Servo arm;

void setup() {
  arm.attach(9);
}

void loop() {
  for (int a = 0; a <= 180; a += 5) {
    arm.write(a);
    delay(30);
  }
  for (int a = 180; a >= 0; a -= 5) {
    arm.write(a);
    delay(30);
  }
}
` },
  stepper: { label: 'Stepper turns', code: `// 28BYJ-48 stepper on a ULN2003 driver. 2048 steps = one full turn.
// Wire IN1..IN4 to pins 8, 9, 10, 11, then pass them in the order IN1, IN3, IN2, IN4.
#include <Stepper.h>

const int STEPS = 2048;
Stepper motor(STEPS, 8, 10, 9, 11);

void setup() {
  Serial.begin(9600);
  motor.setSpeed(12); // rpm (this motor tops out around 15)
}

void loop() {
  Serial.println("Quarter turn forward");
  motor.step(STEPS / 4);
  delay(500);
  Serial.println("Quarter turn back");
  motor.step(-STEPS / 4);
  delay(500);
}
` },
  gripper: { label: 'Gripper grab', code: `// Servo gripper on pin 3: 0 = open, 180 = closed.
#include <Servo.h>

Servo claw;

void setup() {
  Serial.begin(9600);
  claw.attach(3);
  claw.write(0);
  delay(1000);
}

void loop() {
  Serial.println("Grab");
  for (int a = 0; a <= 180; a += 5) { claw.write(a); delay(20); }
  delay(1500);
  Serial.println("Release");
  claw.write(0);
  delay(1500);
}
` },
  encoder: { label: 'Encoder counting', code: `// Encoder motor: IN1 -> 5, IN2 -> 6, A -> 2 (interrupt pin), B -> 4.
// Counts pulses with an interrupt and prints speed and distance.
const int IN1 = 5, IN2 = 6, ENC_A = 2, ENC_B = 4;
const float COUNTS_PER_TURN = 360;

volatile long count = 0;

void onPulse() {
  // A leads B when turning forward
  if (digitalRead(ENC_B) == HIGH) count--;
  else count++;
}

void setup() {
  Serial.begin(9600);
  pinMode(ENC_A, INPUT);
  pinMode(ENC_B, INPUT);
  attachInterrupt(digitalPinToInterrupt(ENC_A), onPulse, RISING);
  analogWrite(IN1, 150);
  analogWrite(IN2, 0);
}

long last = 0;
void loop() {
  delay(500);
  noInterrupts();
  long c = count;
  interrupts();
  float rpm = (c - last) / COUNTS_PER_TURN * 120.0; // counts per 0.5 s -> turns per minute
  last = c;
  Serial.print("count ");
  Serial.print(c);
  Serial.print("  turns ");
  Serial.print(c / COUNTS_PER_TURN);
  Serial.print("  rpm ");
  Serial.println(rpm);
}
` },
  oled: { label: 'OLED hello', code: `// SSD1306 OLED on I2C: SDA -> A4, SCL -> A5.
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

Adafruit_SSD1306 display(128, 64, &Wire, -1);

void setup() {
  Serial.begin(9600);
  if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
    Serial.println(F("SSD1306 not found: check SDA/SCL"));
    for (;;);
  }
  display.clearDisplay();
  display.setTextSize(2);
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(10, 0);
  display.println(F("Sprocket"));
  display.setTextSize(1);
  display.drawRoundRect(0, 20, 128, 44, 6, SSD1306_WHITE);
  display.display();
}

void loop() {
  display.fillRect(4, 28, 120, 30, SSD1306_BLACK);
  display.setCursor(10, 30);
  display.print(F("Uptime: "));
  display.print(millis() / 1000);
  display.println(F(" s"));
  int w = (millis() / 50) % 108;
  display.fillRect(10, 46, w, 6, SSD1306_WHITE);
  display.display();
  delay(100);
}
` },
  knob: { label: 'Knob controls servo', code: `// Potentiometer on A0 turns a servo on pin 9.
// Move the knob with its slider in the Test panel.
#include <Servo.h>

Servo s;

void setup() {
  Serial.begin(9600);
  s.attach(9);
}

void loop() {
  int raw = analogRead(A0);          // 0..1023
  int angle = map(raw, 0, 1023, 0, 180);
  s.write(angle);
  Serial.println(angle);
  delay(50);
}
` },
  serialcmd: { label: 'Serial commands', code: `// Type commands into the Serial monitor's Send box:
//   on / off       switch the LED on pin 13
//   blink 5        blink it 5 times
//   speed 120      drive a motor on pins 5/6 at 120 (-255..255)
void setup() {
  Serial.begin(9600);
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.println("Ready. Try: on, off, blink 3, speed 150");
}

void loop() {
  if (Serial.available()) {
    String cmd = Serial.readStringUntil('\\n');
    cmd.trim();
    if (cmd == "on") digitalWrite(LED_BUILTIN, HIGH);
    else if (cmd == "off") digitalWrite(LED_BUILTIN, LOW);
    else if (cmd.startsWith("blink")) {
      int n = cmd.substring(6).toInt();
      for (int i = 0; i < n; i++) { digitalWrite(LED_BUILTIN, HIGH); delay(200); digitalWrite(LED_BUILTIN, LOW); delay(200); }
    } else if (cmd.startsWith("speed")) {
      int s = constrain(cmd.substring(6).toInt(), -255, 255);
      analogWrite(5, s > 0 ? s : 0);
      analogWrite(6, s < 0 ? -s : 0);
    } else {
      Serial.print("Unknown command: ");
      Serial.println(cmd);
      return;
    }
    Serial.print("OK: ");
    Serial.println(cmd);
  }
}
` },
  rainbow: { label: 'NeoPixel rainbow', code: `// NeoPixel strip (8 LEDs) on pin 6.
#include <Adafruit_NeoPixel.h>

const int N = 8;
Adafruit_NeoPixel strip(N, 6, NEO_GRB + NEO_KHZ800);

void setup() {
  strip.begin();
  strip.setBrightness(80);
}

long firstHue = 0;
void loop() {
  for (int i = 0; i < N; i++) {
    long hue = firstHue + i * 65536L / N;
    strip.setPixelColor(i, strip.gamma32(strip.ColorHSV(hue)));
  }
  strip.show();
  firstHue += 1024;
  delay(20);
}
` },
  gyro: { label: 'Gyro: tilt + turn', code: `// MPU6050 on I2C (SDA A4, SCL A5). Prints tilt and turn rate, and
// integrates the gyro to track the robot's heading.
#include <Adafruit_MPU6050.h>
#include <Wire.h>

Adafruit_MPU6050 mpu;
float heading = 0; // degrees, + = turned left
unsigned long last = 0;

void setup() {
  Serial.begin(9600);
  if (!mpu.begin()) {
    Serial.println("MPU6050 not found: check SDA/SCL");
    while (true) delay(10);
  }
  mpu.setAccelerometerRange(MPU6050_RANGE_8_G);
  mpu.setGyroRange(MPU6050_RANGE_500_DEG);
  last = millis();
}

void loop() {
  sensors_event_t a, g, temp;
  mpu.getEvent(&a, &g, &temp);
  float dt = (millis() - last) / 1000.0;
  last = millis();
  heading += g.gyro.z * RAD_TO_DEG * dt;
  float pitch = atan2(a.acceleration.y, a.acceleration.z) * RAD_TO_DEG;
  float roll = atan2(a.acceleration.x, a.acceleration.z) * RAD_TO_DEG;
  Serial.print("pitch "); Serial.print(pitch, 1);
  Serial.print("  roll "); Serial.print(roll, 1);
  Serial.print("  heading "); Serial.println(heading, 1);
  delay(100);
}
` },
  remote: { label: 'IR remote drive', code: `// Drive a two-motor robot with the IR remote (Test panel or arrow keys).
// IR receiver OUT -> 2. Left motor IN1/IN2 -> 5/6, right motor -> 9/10.
#include <IRremote.hpp>

const int L1 = 5, L2 = 6, R1 = 9, R2 = 10;
unsigned long lastCmd = 0;

void drive(int left, int right) {
  analogWrite(L1, left > 0 ? left : 0);  analogWrite(L2, left < 0 ? -left : 0);
  analogWrite(R1, right > 0 ? right : 0); analogWrite(R2, right < 0 ? -right : 0);
}

void setup() {
  Serial.begin(9600);
  IrReceiver.begin(2, ENABLE_LED_FEEDBACK);
}

void loop() {
  if (IrReceiver.decode()) {
    IrReceiver.printIRResultShort(&Serial);
    switch (IrReceiver.decodedIRData.command) {
      case 0x18: drive(200, 200); break;   // up
      case 0x52: drive(-200, -200); break; // down
      case 0x08: drive(-150, 150); break;  // left
      case 0x5A: drive(150, -150); break;  // right
      case 0x1C: drive(0, 0); break;       // OK
    }
    lastCmd = millis();
    IrReceiver.resume();
  }
  if (millis() - lastCmd > 300) drive(0, 0); // stop when the button is released
}
` },
  inputs: { label: 'Switches, joystick and RGB LED', code: `// Joystick VRX -> A0, VRY -> A1, SW -> 7. RGB LED R -> 9, G -> 10, B -> 11.
// Limit switch -> 4, relay IN -> 5.
// In Test: drag the joystick pad to mix a colour, press the stick (click it) for white,
// and touch the limit switch's lever with a part to click the relay on.
const int STICK_X = A0, STICK_Y = A1, STICK_SW = 7;
const int RED = 9, GREEN = 10, BLUE = 11;
const int LIMIT = 4, RELAY = 5;

void setup() {
  Serial.begin(9600);
  pinMode(STICK_SW, INPUT_PULLUP); // the switches connect the pin to GND when pressed
  pinMode(LIMIT, INPUT_PULLUP);
  pinMode(RELAY, OUTPUT);
}

void loop() {
  int x = analogRead(STICK_X);           // 0 left .. 1023 right
  int y = analogRead(STICK_Y);           // 0 down .. 1023 up
  if (digitalRead(STICK_SW) == LOW) {    // stick pushed in: white
    analogWrite(RED, 255); analogWrite(GREEN, 255); analogWrite(BLUE, 255);
  } else {
    analogWrite(RED, map(x, 0, 1023, 0, 255));
    analogWrite(GREEN, map(y, 0, 1023, 0, 255));
    analogWrite(BLUE, 255 - map(x, 0, 1023, 0, 255));
  }
  bool pressed = digitalRead(LIMIT) == LOW;
  digitalWrite(RELAY, pressed ? HIGH : LOW);
  Serial.print("x "); Serial.print(x); Serial.print("  y "); Serial.print(y);
  Serial.println(pressed ? "  limit: pressed" : "");
  delay(100);
}
` },
  stepdir: { label: 'Stepper with A4988 driver', code: `// NEMA 17 through an A4988: STEP -> 3, DIR -> 4, EN -> 8.
// In the A4988's Design panel, choose the motor under "Drives".
const int STEP_PIN = 3, DIR_PIN = 4, EN_PIN = 8;

void turnSteps(long steps) {               // 200 steps = one turn (1.8 degrees each)
  digitalWrite(DIR_PIN, steps >= 0 ? HIGH : LOW);
  for (long i = 0; i < abs(steps); i++) {
    digitalWrite(STEP_PIN, HIGH);
    delayMicroseconds(800);
    digitalWrite(STEP_PIN, LOW);
    delayMicroseconds(800);
  }
}

void setup() {
  Serial.begin(9600);
  pinMode(STEP_PIN, OUTPUT);
  pinMode(DIR_PIN, OUTPUT);
  pinMode(EN_PIN, OUTPUT);
  digitalWrite(EN_PIN, LOW);               // LOW = motor powered
}

void loop() {
  Serial.println("quarter turn forward");
  turnSteps(50);
  delay(1000);
  Serial.println("quarter turn back");
  turnSteps(-50);
  delay(1000);
}
` },
  l298n: { label: 'Two motors on an L298N', code: `// L298N: ENA -> 5, IN1 -> 7, IN2 -> 8 (motor A); ENB -> 6, IN3 -> 9, IN4 -> 10 (motor B).
// In the L298N's Design panel, choose the left and right motors as Motor A and Motor B.
void drive(int en, int in1, int in2, int speed) {   // -255 .. 255
  digitalWrite(in1, speed > 0 ? HIGH : LOW);
  digitalWrite(in2, speed < 0 ? HIGH : LOW);
  analogWrite(en, abs(speed));
}

void setup() {
  for (int p = 5; p <= 10; p++) pinMode(p, OUTPUT);
}

void loop() {
  drive(5, 7, 8, 200);  drive(6, 9, 10, 200);   // forward
  delay(2000);
  drive(5, 7, 8, 120);  drive(6, 9, 10, -120);  // spin
  delay(800);
  drive(5, 7, 8, 0);    drive(6, 9, 10, 0);     // stop
  delay(1000);
}
` },
};
