# Third-party code and assets

Everything in `vendor/` and `assets/samples/` is copied unmodified from the upstream packages below, so the
app runs without any CDN. To upgrade one, replace its folder with the same files from the new version.

| Folder | Package | Version | Licence |
|---|---|---|---|
| `vendor/three/` | three.js (`build/three.module.js`, plus the `examples/jsm` add-ons the app imports and `libs/fflate`) | 0.170.0 | MIT (`three/LICENSE`); fflate is MIT |
| `vendor/rapier/` | @dimforge/rapier3d-compat (`rapier.es.js`, WASM inlined) | 0.14.0 | Apache-2.0 (`rapier/LICENSE`) |
| `vendor/three-bvh-csg/` | three-bvh-csg (`build/index.module.js`) | 0.0.17 | MIT (`three-bvh-csg/LICENSE`) |
| `vendor/three-mesh-bvh/` | three-mesh-bvh (`build/index.module.js`) | 0.8.3 | MIT (`three-mesh-bvh/LICENSE`) |
| `vendor/blockly/` | Blockly (`blockly_compressed.js`, `blocks_compressed.js`, `msg/en.js`, `media/`) | 11.2.1 | Apache-2.0 (`blockly/LICENSE`) |
| `vendor/fonts/` | Inter, Space Grotesk, JetBrains Mono (Google Fonts, latin + latin-ext woff2) | 2026-12 | SIL Open Font License 1.1 |
| `vendor/supabase/` | @supabase/supabase-js (esm.sh standalone ES2022 bundle, loaded only when Supabase is configured) | 2.120.0 | MIT (`supabase/LICENSE`) |
| `assets/samples/` | three.js example models: `slotted_disk.stl`, `pr2_head_pan.stl` (Willow Garage PR2), `cube_gears.3mf` (3MF Consortium sample) | r170 | Distributed with three.js |
