# Sprocket Studio

Build a robot in your browser, wire it to an Arduino or ESP32, program it with blocks or C++, and drive it around a physics sim before you build the real one.

Live at https://sprocket-studio.com. Why I built it and how it works: https://portfolio.eliott-grivelet.workers.dev/projects/sprocket-studio/

## Running it locally

Double-click `start.cmd`, or run:

```
powershell -ExecutionPolicy Bypass -File serve.ps1      # http://localhost:5173/
```

There's no build step and nothing to install. It's plain ES modules, and the libraries (Three.js, Rapier, Blockly, three-bvh-csg, supabase-js) and fonts are in `vendor/` with their licenses in `vendor/NOTICE.md`, so it works offline. Any static server is fine, but opening `index.html` straight from disk won't work because ES modules need HTTP.

Locally, accounts and robots are saved in the browser. The live site keeps them in Supabase and runs on Cloudflare Pages. DEPLOY.md covers that setup.

## What you can do

- Build from a big parts library: motors, servos, steppers, wheels, a gripper, sensors, displays, LEDs, and basic shapes you can cut and join.
- Wire everything up by hand or with auto-wire, then run the check to see what's wrong.
- Write code with blocks or in Arduino C++. Blocks turn into C++ and both run on the same interpreter. It handles the usual Arduino subset plus Servo, Stepper, Adafruit SSD1306/GFX, NeoPixel, MPU6050 and IRremote.
- Test in the simulator on a line track, in an obstacle room or on ramps and stairs, under Earth, Moon, Mars or zero gravity.
- Design 3D printed parts, upload your own STL/3MF/OBJ/PLY/GLB files, and export STLs for your slicer.
- Hit "Build it for real" for a list of everything you'd need to buy and print.

## Searching Thingiverse

The parts search goes through the local server (`start.cmd`) or the hosted Worker, which adds your Thingiverse app token on the server side so the browser never sees it. Make a free app at <https://www.thingiverse.com/apps/create>, copy its App Token and paste it in when the app asks. It gets saved to `.thingiverse-token`, which is gitignored and never served. You can set `THINGIVERSE_TOKEN` instead. Printables and MakerWorld don't allow this kind of access, so those tabs open the site's own search and you drop the downloaded file in.

## Tests

`bash tests/run-all.sh` runs all the suites in headless Edge. Careful with `tests/e2e.html` in a browser you actually use: it wipes the site's localStorage.

## Notes for working on it

Internally everything is in meters, kilograms and radians, and the UI shows cm, g and degrees. A robot faces +Z with its left at +X. Motor shafts point along the motor's local +X, and sensors look along local +Z (IR sensors look down). A mirrored motor needs Reverse ticked.

The C++ interpreter (`js/editor/interpreter.js`) runs on simulated time, so `delay()` doesn't block anything. It doesn't support pointers, structs, classes or function-like macros.
