// Every item from the user's "Robotics Parts Master List" mapped to where it lives in the editor:
//   'type'            a part
//   'type:key=value'  a part with that size/option choice
//   'material:id'     a Material choice (MATERIALS)
//   'supply:id'       the Tools and supplies list (SUPPLIES / TOOLS in parts-list.js)
// Checked by tests/run.js ("library coverage: …"). Later stages add their sections here.
export const COVERAGE = {
  '1. Frames, chassis and structural materials': [
    ['aluminum sheet', 'material:aluminium'], ['aluminum tooling plate', 'material:aluminium_tooling'], ['mild steel sheet', 'material:steel'],
    ['stainless steel sheet', 'material:stainless'], ['polycarbonate', 'material:polycarbonate'], ['acrylic', 'material:acrylic'], ['ABS', 'material:abs'],
    ['HDPE', 'material:hdpe'], ['UHMW polyethylene', 'material:uhmw'], ['plywood', 'material:plywood'], ['MDF', 'material:mdf'],
    ['fiberglass laminate', 'material:fibreglass'], ['carbon-fiber plate', 'material:carbon'], ['sheet part', 'sheet'],
    ['2020 T-slot', 'extrusion:profile=2020'], ['2040 T-slot', 'extrusion:profile=2040'], ['3030 T-slot', 'extrusion:profile=3030'], ['V-slot', 'extrusion:profile=v2020'],
    ['aluminum angle', 'angle'], ['aluminum channel', 'channel'], ['square tubing', 'square_tube'], ['round tubing', 'round_tube'],
    ['flat bar', 'flat_bar'], ['round bar', 'round_bar'], ['hex bar', 'hex_bar'], ['threaded rod', 'threaded_rod'],
    ['PLA', 'material:pla'], ['PETG', 'material:petg'], ['ASA', 'material:asa'], ['nylon', 'material:nylon'], ['carbon-fiber-filled nylon', 'material:cf_nylon'],
    ['flexible TPU', 'material:tpu'], ['rigid resin', 'material:resin'], ['tough resin', 'material:tough_resin'],
    ['corner brackets', 'corner_bracket'], ['gusset plates', 'gusset_plate'], ['flat joining plates', 'joining_plate'], ['T-slot nuts', 'tslot_nut'],
    ['roll-in nuts', 'rollin_nut'], ['end caps', 'end_cap'], ['extrusion hinges', 'extrusion_hinge'], ['adjustable feet', 'adjustable_foot'], ['leveling feet', 'leveling_foot'],
    ['chassis plates', 'plate'], ['electronics trays', 'electronics_tray'], ['motor plates', 'motor_plate'], ['bulkheads', 'bulkhead'], ['crossmembers', 'crossmember'],
    ['sensor towers', 'sensor_tower'], ['battery trays', 'battery_tray'], ['payload decks', 'payload_deck'], ['mounting rails', 'mounting_rail'], ['backbone tubes', 'backbone_tube'],
    ['rubber bobbin mounts', 'bobbin_mount'], ['silicone vibration isolators', 'silicone_isolator'], ['rubber feet', 'rubber_foot'], ['foam pads', 'foam_pad'],
    ['neoprene sheet', 'neoprene_sheet'], ['elastomer bushings', 'elastomer_bushing'], ['shock mounts', 'shock_mount'],
    ['pinch-point guards', 'pinch_guard'], ['gear covers', 'gear_cover'], ['belt covers', 'belt_cover'], ['wire mesh', 'wire_mesh'],
    ['polycarbonate shields', 'poly_shield'], ['edge trim', 'edge_trim'], ['brush strips', 'brush_strip'],
  ],
  '2. Fasteners, joining and retention': [
    ['socket-head cap screws', 'cap_screw'], ['button-head screws', 'button_screw'], ['countersunk screws', 'countersunk_screw'], ['pan-head screws', 'pan_screw'],
    ['shoulder bolts', 'shoulder_bolt'], ['carriage bolts', 'carriage_bolt'], ['flange bolts', 'flange_bolt'], ['U-bolts', 'u_bolt'], ['eye bolts', 'eye_bolt'],
    ['M2 screws', 'cap_screw:size=M2'], ['M2.5 screws', 'cap_screw:size=M2.5'], ['M3 screws', 'cap_screw:size=M3'], ['M4 screws', 'cap_screw:size=M4'],
    ['M5 screws', 'cap_screw:size=M5'], ['M6 screws', 'cap_screw:size=M6'], ['matching nuts', 'hex_nut:size=M3'], ['matching washers', 'flat_washer:size=M3'],
    ['servo mounting screws', 'servo_screw'], ['horn screws', 'horn_screw'], ['PCB mounting screws', 'pcb_screw'],
    ['hex nuts', 'hex_nut'], ['nyloc nuts', 'nyloc_nut'], ['flange nuts', 'flange_nut'], ['jam nuts', 'jam_nut'], ['square nuts', 'square_nut'], ['wing nuts', 'wing_nut'],
    ['captive nuts', 'captive_nut'], ['cage nuts', 'cage_nut'], ['weld nuts', 'weld_nut'], ['T-nuts', 't_nut'],
    ['flat washers', 'flat_washer'], ['fender washers', 'fender_washer'], ['thrust washers', 'thrust_washer'], ['shim washers', 'shim_washer'], ['spring washers', 'spring_washer'],
    ['Belleville washers', 'belleville_washer'], ['wave washers', 'wave_washer'], ['insulating washers', 'insulating_washer'], ['threaded standoffs', 'threaded_standoff'], ['unthreaded spacers', 'spacer'],
    ['heat-set inserts', 'heatset_insert'], ['press-fit inserts', 'pressfit_insert'], ['rivet nuts', 'rivet_nut'], ['self-clinching nuts', 'clinch_nut'],
    ['self-clinching standoffs', 'clinch_standoff'], ['threaded repair inserts', 'thread_repair_insert'],
    ['dowel pins', 'dowel_pin'], ['spring pins', 'spring_pin'], ['clevis pins', 'clevis_pin'], ['cotter pins', 'cotter_pin'], ['hairpin clips', 'hairpin_clip'],
    ['detent pins', 'detent_pin'], ['quick-release pins', 'quick_release_pin'], ['E-clips', 'e_clip'], ['internal retaining rings', 'retaining_ring:kind=internal'],
    ['external retaining rings', 'retaining_ring:kind=external'],
    ['blind rivets', 'blind_rivet'], ['solid rivets', 'solid_rivet'], ['hinges', 'hinge'], ['latches', 'latch'], ['cam locks', 'cam_lock'], ['toggle clamps', 'toggle_clamp'],
    ['spring clips', 'spring_clip'], ['magnets', 'magnet'], ['hook-and-loop straps', 'hook_loop_strap'],
    ['removable threadlocker', 'supply:threadlocker'], ['retaining compound', 'supply:retaining_compound'], ['anti-seize', 'supply:anti_seize'],
    ['cyanoacrylate', 'supply:superglue'], ['two-part epoxy', 'supply:epoxy'], ['structural tape', 'supply:structural_tape'],
    ['double-sided foam tape', 'supply:foam_tape'], ['silicone sealant', 'supply:silicone_sealant'],
  ],
};
