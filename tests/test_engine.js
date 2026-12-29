"use strict";

const assert = require("assert");
const engine = require("../src/drumbud_engine.js");

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log("  PASS:", name);
}

console.log("Running DrumBud Engine tests...");

test("16 pad specs map chromatically to MIDI notes 36..51", () => {
  assert.strictEqual(engine.PAD_SPECS.length, 16);
  for (let i = 0; i < 16; i++) {
    assert.strictEqual(engine.PAD_SPECS[i].note, 36 + i);
  }
});

test("Value 0 clears notes (returns empty array) for every pad", () => {
  for (let i = 0; i < 16; i++) {
    const notes = engine.generatePadNotes(i, 0, 1, 0);
    assert.deepStrictEqual(notes, []);
  }
});

test("Values 1..127 generate valid notes for all 16 pads", () => {
  for (let padIdx = 0; padIdx < 16; padIdx++) {
    const expectedPitch = 36 + padIdx;
    for (let val = 1; val <= 127; val++) {
      const notes = engine.generatePadNotes(padIdx, val, 1, 0);
      assert.ok(notes.length > 0, `Pad ${padIdx} val ${val} produced 0 notes`);
      for (const n of notes) {
        assert.strictEqual(n.pitch, expectedPitch);
        assert.ok(n.start_time >= 0 && n.start_time < 4.0, `start_time out of range: ${n.start_time}`);
        assert.ok(n.velocity >= 1 && n.velocity <= 127, `velocity out of range: ${n.velocity}`);
        assert.strictEqual(n.mute, 0);
      }
    }
  }
});

test("Generation is deterministic for identical inputs", () => {
  const a = engine.generatePadNotes(0, 77, 2, 35);
  const b = engine.generatePadNotes(0, 77, 2, 35);
  assert.deepStrictEqual(a, b);
});

test("Multi-bar generation (2 & 4 bars) spans all bars and Crash hits only on Bar 1", () => {
  const kick4 = engine.generatePadNotes(0, 1, 4, 0);
  const maxStart = Math.max(...kick4.map((n) => n.start_time));
  assert.ok(maxStart >= 12.0 && maxStart < 16.0, `Expected kick in bar 4, maxStart=${maxStart}`);

  const crash4 = engine.generatePadNotes(13, 1, 4, 0); // Pad 14 = Crash (note 49)
  assert.ok(crash4.every((n) => n.start_time < 4.0), "Crash should only fire in bar 1");
});

test("Swing shifts odd 16th-note steps without shifting downbeats", () => {
  // Pad 6 = Closed Hat (note 42), val 2 = accented 16ths (every step)
  const straight = engine.generatePadNotes(6, 2, 1, 0);
  const swung100 = engine.generatePadNotes(6, 2, 1, 100);
  assert.strictEqual(straight.length, swung100.length);

  // Step 0 (downbeat) stays at 0
  assert.strictEqual(swung100[0].start_time, 0);
  // Step 1 (odd 16th) shifts from 0.25 to 0.25 + 1/12 = 0.3333
  assert.strictEqual(straight[1].start_time, 0.25);
  assert.ok(Math.abs(swung100[1].start_time - 0.3333) < 0.001, `got ${swung100[1].start_time}`);
});

test("Mocked LOM: writePadToClip overwrites only target pitch and respects value 0", () => {
  const calls = [];
  const mockClip = {
    get(prop) {
      if (prop === "end_marker") return [4.0];
      return [0];
    },
    call(method, ...args) {
      calls.push({ method, args });
    }
  };

  // Write Kick (pad 0, note 36)
  engine.writePadToClip(mockClip, 0, 1, 1, 0);
  assert.strictEqual(calls[0].method, "remove_notes_extended");
  assert.strictEqual(calls[0].args[0], 36); // pitch
  assert.strictEqual(calls[0].args[1], 1);  // pitch span = 1
  assert.strictEqual(calls[1].method, "add_new_notes");
  assert.ok(calls[1].args[0].notes.every((n) => n.pitch === 36));

  // Clear Kick (val 0) -> only remove_notes_extended, no add_new_notes
  calls.length = 0;
  engine.writePadToClip(mockClip, 0, 0, 1, 0);
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].method, "remove_notes_extended");
  assert.strictEqual(calls[0].args[0], 36);
});

test("Mocked LOM: resolveTargetClip auto-creates clip on empty selected slot on same track", () => {
  let createdBeats = null;
  let hasClip = 0;

  class MockLiveAPI {
    constructor(path) {
      this.path = path;
      this.id = 100;
      if (path === "this_device canonical_parent") this.id = 10;
      if (path === "live_set view highlighted_clip_slot") this.id = 20;
      if (path === "live_set view highlighted_clip_slot canonical_parent") this.id = 10;
      if (path === "live_set view highlighted_clip_slot clip") this.id = 30;
    }
    get(prop) {
      if (prop === "has_clip") return [hasClip];
      if (prop === "is_midi_clip") return [1];
      return [0];
    }
    call(method, arg) {
      if (method === "create_clip") {
        createdBeats = arg;
        hasClip = 1;
      }
    }
  }

  const clip = engine.resolveTargetClip(2, MockLiveAPI);
  assert.ok(clip !== null);
  assert.strictEqual(createdBeats, 8.0);
});

test("ES5 compatibility: all 16 pads across 1..127 work without Math.imul", () => {
  const origImul = Math.imul;
  Math.imul = undefined;
  try {
    for (let padIdx = 0; padIdx < 16; padIdx++) {
      for (let val = 1; val <= 127; val++) {
        const notes = engine.generatePadNotes(padIdx, val, 4, 25);
        assert.ok(notes.length > 0, `Pad ${padIdx} val ${val} produced 0 notes`);
      }
    }
  } finally {
    Math.imul = origImul;
  }
});

test("writePadToClip uses knownClipEnd without querying end_marker", () => {
  let getCalls = 0;
  const mockClip = {
    get() {
      getCalls++;
      return [4.0];
    },
    call() {}
  };
  engine.writePadToClip(mockClip, 0, 50, 1, 0, 4.0);
  assert.strictEqual(getCalls, 0);
});

test("Leading + trailing throttle flushes immediately on first turn and batches rapid turns", () => {
  const scheduled = [];
  let clipResolutions = 0;
  const addCalls = [];

  global.Task = class MockTask {
    constructor(fn) {
      this.fn = fn;
    }
    schedule(ms) {
      scheduled.push({ ms, fn: this.fn });
    }
    cancel() {}
  };

  global.LiveAPI = class MockLiveAPI {
    constructor(path) {
      this.path = path;
      this.id = 10;
      if (path === "live_set view highlighted_clip_slot clip") {
        this.id = 30;
        clipResolutions++;
      }
    }
    get(prop) {
      if (prop === "has_clip" || prop === "is_midi_clip") return [1];
      if (prop === "end_marker") return [4.0];
      return [0];
    }
    getcount() {
      return 0;
    }
    call(method, arg) {
      if (method === "add_new_notes") addCalls.push(arg);
    }
  };

  try {
    // First turn fires immediately (leading edge)
    engine.pad(0, 20);
    assert.strictEqual(addCalls.length, 1);
    assert.strictEqual(scheduled.length, 0);

    // Rapid second & third turns within 16ms schedule a single trailing task
    engine.pad(0, 21);
    engine.pad(0, 22);
    assert.strictEqual(addCalls.length, 1);
    assert.strictEqual(scheduled.length, 1);

    // Trailing task fires and reuses cached clip
    scheduled[0].fn();
    assert.strictEqual(addCalls.length, 2);
    assert.strictEqual(clipResolutions, 1);
  } finally {
    delete global.Task;
    delete global.LiveAPI;
  }
});

test("selectDrumPad selects nested Drum Rack pad and chain on Push step sequencer", () => {
  const setCalls = [];
  const nestedRackPath = "this_device canonical_parent devices 1 chains 0 devices 0";

  class MockRackLiveAPI {
    constructor(path) {
      this.path = path;
      this.id = 0;
      if (path === "this_device canonical_parent") this.id = 10;
      if (path === "this_device canonical_parent devices 0") this.id = 100;
      if (path === "this_device canonical_parent devices 1") this.id = 150; // Instrument Rack
      if (path === "this_device canonical_parent devices 1 chains 0") this.id = 151;
      if (path === nestedRackPath) this.id = 200; // Nested Drum Rack
      if (path === `${nestedRackPath} view`) this.id = 201;
      if (path === `${nestedRackPath} drum_pads 36`) this.id = 360;
      if (path === `${nestedRackPath} drum_pads 36 chains 0`) this.id = 361;
      if (path === `${nestedRackPath} drum_pads 38`) this.id = 380;
      if (path === `${nestedRackPath} drum_pads 38 chains 0`) this.id = 381;
    }
    getcount(prop) {
      if (this.path === "this_device canonical_parent" && prop === "devices") return 2;
      if (this.path === "this_device canonical_parent devices 1" && prop === "chains") return 1;
      if (this.path === "this_device canonical_parent devices 1 chains 0" && prop === "devices") return 1;
      return 0;
    }
    get(prop) {
      if (prop === "can_have_drum_pads") {
        return [this.path === nestedRackPath ? 1 : 0];
      }
      if (prop === "can_have_chains") {
        return [this.path === "this_device canonical_parent devices 1" ? 1 : 0];
      }
      return [0];
    }
    set(prop, kind, val) {
      setCalls.push({ prop, kind, val });
    }
  }

  // First selection of pad 0 (Kick, note 36 -> pad id 360)
  assert.strictEqual(engine.selectDrumPad(0, MockRackLiveAPI), true);
  assert.deepStrictEqual(setCalls, [
    { prop: "selected_drum_pad", kind: "id", val: 360 }
  ]);

  // Turning same pad 0 again does not re-send LOM call
  assert.strictEqual(engine.selectDrumPad(0, MockRackLiveAPI), false);
  assert.strictEqual(setCalls.length, 1);

  // Switching to pad 2 (Snare, note 38 -> pad id 380)
  assert.strictEqual(engine.selectDrumPad(2, MockRackLiveAPI), true);
  assert.deepStrictEqual(setCalls.slice(1), [
    { prop: "selected_drum_pad", kind: "id", val: 380 }
  ]);
});

test("DrumBud.amxd defines native patcher.parameters.parameterbanks with Length in Bank 3", () => {
  const fs = require("fs");
  const path = require("path");
  const raw = fs.readFileSync(path.join(__dirname, "..", "dist", "DrumBud.amxd"));
  const ptchIdx = raw.indexOf("ptch");
  assert.ok(ptchIdx >= 0);
  const len = raw.readUInt32LE(ptchIdx + 4);
  const patch = JSON.parse(raw.subarray(ptchIdx + 8, ptchIdx + 8 + len).toString("utf8"));
  const params = patch.patcher.parameters;
  assert.ok(params && params.parameterbanks);
  assert.strictEqual(params["obj-dial-0"][0], "Pad01_Kick");
  assert.strictEqual(params["obj-length"][0], "Length");
  assert.strictEqual(params.parameterbanks["0"].name, "Pads 1-8");
  assert.strictEqual(params.parameterbanks["0"].parameters[0], "Pad01_Kick");
  assert.strictEqual(params.parameterbanks["1"].name, "Pads 9-16");
  assert.strictEqual(params.parameterbanks["1"].parameters[0], "Pad09_PedHat");
  assert.strictEqual(params.parameterbanks["2"].name, "Global");
  assert.deepStrictEqual(params.parameterbanks["2"].parameters, ["Length", "-", "-", "-", "-", "-", "-", "-"]);
});

test("formatPadName strips kit numbers and abbreviates long drum names for Push", () => {
  assert.strictEqual(engine.formatPadName("Kick-707", "Kick"), "Kick");
  assert.strictEqual(engine.formatPadName("Hihat-707-Closed", "Cl Hat"), "HH Cl");
  assert.strictEqual(engine.formatPadName("Hihat-707-Open", "Op Hat"), "HH Op");
  assert.strictEqual(engine.formatPadName("Tom-707-Low", "Low Tom"), "Tom Lo");
  assert.strictEqual(engine.formatPadName("Tom-707-Mid", "Mid Tom"), "Tom Mid");
  assert.strictEqual(engine.formatPadName("Cowbell-707", "Perc 2"), "Cowbell");
  assert.strictEqual(engine.formatPadName("", "Kick"), "Kick");
});

test("syncPadNamesFromRack updates _parameter_shortname on each live.dial", () => {
  const renamed = {};
  const rackPath = "this_device canonical_parent devices 0";
  const padNames = {
    36: "Kick-707",
    37: "Rim-707",
    38: "Snare-707",
    39: "Clap-707",
    42: "Hihat-707-Closed",
    50: "Cowbell-707"
  };

  class MockNameLiveAPI {
    constructor(path) {
      this.path = path;
      this.id = 10;
    }
    getcount(prop) {
      return this.path === "this_device canonical_parent" && prop === "devices" ? 1 : 0;
    }
    get(prop) {
      if (prop === "can_have_drum_pads") return [this.path === rackPath ? 1 : 0];
      if (prop === "name") {
        const m = this.path.match(/drum_pads (\d+)$/);
        return [m && padNames[m[1]] ? padNames[m[1]] : ""];
      }
      return [0];
    }
  }

  const mockPatcher = {
    getnamed(varname) {
      return {
        message(msg, val) {
          if (msg === "_parameter_shortname") renamed[varname] = val;
        }
      };
    }
  };

  assert.strictEqual(engine.syncPadNamesFromRack(MockNameLiveAPI, mockPatcher), true);
  assert.strictEqual(renamed.Pad01_Kick, "Kick");
  assert.strictEqual(renamed.Pad02_Rim, "Rim");
  assert.strictEqual(renamed.Pad07_ClHat, "HH Cl");
  assert.strictEqual(renamed.Pad15_Perc2, "Cowbell");
  assert.strictEqual(renamed.Pad16_Ride, "Ride"); // fallback when empty
});

console.log(`All ${passed} tests passed!`);
