/**
 * DrumBud Engine (Max for Live `js` + Node.js testable)
 *
 * Maps 16 Push encoders (Pages 1 & 2) to standard Drum Rack MIDI notes 36..51,
 * plus Page 3 global Length (1, 2, 4 bars) and Swing (0..100%).
 *
 * ES5-strict compatible for Max's SpiderMonkey `js` engine (Push 3 Standalone safe).
 */

/* global inlets, outlets, autowatch, post, Task, LiveAPI */

if (typeof inlets !== "undefined") {
  inlets = 1;
  outlets = 1;
  autowatch = 1;
}

var BASE_NOTE = 36; // C1
var NUM_PADS = 16;
var STEPS_PER_BAR = 16;
var STEP_BEATS = 0.25;
var NOTE_DURATION = 0.2;
var THROTTLE_MS = 16;
var CLIP_CACHE_TTL_MS = 250;

var PAD_SPECS = [
  { note: 36, varname: "Pad01_Kick",   name: "Kick",    role: "kick" },
  { note: 37, varname: "Pad02_Rim",    name: "Rim",     role: "rim" },
  { note: 38, varname: "Pad03_Snare",  name: "Snare",   role: "snare" },
  { note: 39, varname: "Pad04_Clap",   name: "Clap",    role: "clap" },
  { note: 40, varname: "Pad05_Snare2", name: "Snare 2", role: "snare_alt" },
  { note: 41, varname: "Pad06_LowTom", name: "Low Tom", role: "tom_low" },
  { note: 42, varname: "Pad07_ClHat",  name: "Cl Hat",  role: "hat_closed" },
  { note: 43, varname: "Pad08_LoMid",  name: "Lo-Mid",  role: "tom_lowmid" },
  { note: 44, varname: "Pad09_PedHat", name: "Ped Hat", role: "hat_pedal" },
  { note: 45, varname: "Pad10_MidTom", name: "Mid Tom", role: "tom_mid" },
  { note: 46, varname: "Pad11_OpHat",  name: "Op Hat",  role: "hat_open" },
  { note: 47, varname: "Pad12_HiTom",  name: "Hi Tom",  role: "tom_high" },
  { note: 48, varname: "Pad13_Perc1",  name: "Perc 1",  role: "perc_shaker" },
  { note: 49, varname: "Pad14_Crash",  name: "Crash",   role: "crash" },
  { note: 50, varname: "Pad15_Perc2",  name: "Perc 2",  role: "perc_wood" },
  { note: 51, varname: "Pad16_Ride",   name: "Ride",    role: "ride" }
];

// State
var state = {
  padValues: [],
  lengthBars: 1,     // 1, 2, or 4
  swingPct: 0,       // 0..100
  pendingPads: {},
  pendingGlobal: false
};

var i;
for (i = 0; i < NUM_PADS; i++) {
  state.padValues.push(0);
}

var throttleTask = null;
var throttleScheduled = false;
var lastFlushMs = 0;
var clipCache = {
  clip: null,
  clipEnd: 0,
  timestamp: 0
};
var rackCache = {
  rackPath: null,
  view: null,
  timestamp: 0
};
var lastSelectedPadIndex = -1;

// Deterministic ES5-safe PRNG (Xorshift32; avoids ES6 Math.imul unsupported in Max js)
function makeRng(seed) {
  var x = (seed >>> 0) || 1;
  return function () {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}

// Bjorklund / Euclidean rhythm generator returning array of 0/1 of length `steps`
function euclidean(pulses, steps, rotation) {
  var pattern = [];
  var k;
  if (pulses <= 0) {
    for (k = 0; k < steps; k++) pattern.push(0);
    return pattern;
  }
  if (pulses >= steps) {
    for (k = 0; k < steps; k++) pattern.push(1);
    return pattern;
  }
  var bucket = 0;
  for (k = 0; k < steps; k++) {
    bucket += pulses;
    if (bucket >= steps) {
      bucket -= steps;
      pattern.push(1);
    } else {
      pattern.push(0);
    }
  }
  var rot = ((rotation % steps) + steps) % steps;
  if (rot === 0) return pattern;
  var rotated = [];
  for (k = 0; k < steps; k++) {
    rotated.push(pattern[(k - rot + steps) % steps]);
  }
  return rotated;
}

function normalizeLengthBars(lengthBars) {
  if (lengthBars === 2 || lengthBars === 4 || lengthBars === 8 || lengthBars === 16) {
    return lengthBars;
  }
  return 1;
}

/**
 * Generates an identical, density-ascending rhythm for any pad given (value, lengthBars).
 * - value 0: empty []
 * - value 1: 1 hit (least dense)
 * - value 127: totalSteps hits (most dense)
 * - Different lengthBars (1, 2, 4, 8, 16) produce distinct multi-bar phrases.
 */
function generatePatternSteps(value, lengthBars) {
  if (value <= 0) return [];
  var v = Math.max(1, Math.min(127, Math.floor(value)));
  var bars = normalizeLengthBars(lengthBars);
  var totalSteps = bars * STEPS_PER_BAR;
  var targetHits = Math.max(1, Math.min(totalSteps, Math.round(1 + ((v - 1) / 126.0) * (totalSteps - 1))));

  var rng = makeRng(v * 7919 + bars * 104729);
  var euc = euclidean(targetHits, totalSteps, (v * 3 + bars) % totalSteps);
  var scored = [];
  var s;

  for (s = 0; s < totalSteps; s++) {
    var posInBar = s % STEPS_PER_BAR;
    var barIdx = Math.floor(s / STEPS_PER_BAR);
    var score = 0;

    // Metric hierarchy
    if (posInBar === 0) score += 3.0;
    else if (posInBar % 4 === 0) score += 2.0;
    else if (posInBar % 2 === 0) score += 1.0;
    else score += 0.2;

    // Phrase-level Euclidean affinity
    if (euc[s] === 1) score += 2.5;

    // Multi-bar phrase evolution (distinct per bar length)
    if (bars > 1) {
      if (barIdx === bars - 1 && posInBar >= 12) {
        score += 0.7; // end-of-phrase fill bias
      } else if (barIdx % 2 === 1 && posInBar % 4 === 2) {
        score += 0.4; // call-and-response offbeat on even bars
      }
    }

    // Deterministic per-(value, lengthBars) variation
    score += rng() * 2.2;
    scored.push({ step: s, score: score });
  }

  scored.sort(function (a, b) {
    return b.score - a.score;
  });

  var chosen = scored.slice(0, targetHits);
  chosen.sort(function (a, b) {
    return a.step - b.step;
  });

  var out = [];
  var i;
  for (i = 0; i < chosen.length; i++) {
    var st = chosen[i].step;
    var m = st % STEPS_PER_BAR;
    var vel = m === 0 ? 122 : (m % 4 === 0 ? 105 : (m % 2 === 0 ? 88 : 66));
    out.push({ step: st, velocity: vel });
  }
  return out;
}

/**
 * Generates an array of Live MIDI note objects for a given pad, value, length, and swing.
 * All pads share the exact same 127 patterns; only pitch (36 + padIndex) differs.
 */
function generatePadNotes(padIndex, value, lengthBars, swingPct) {
  if (padIndex < 0 || padIndex >= NUM_PADS || value <= 0) {
    return [];
  }
  var swing = Math.max(0, Math.min(100, swingPct || 0));
  var swingOffset = (swing / 100.0) * (1.0 / 12.0);
  var pitch = PAD_SPECS[padIndex].note;
  var steps = generatePatternSteps(value, lengthBars);
  var notes = [];
  var i;

  for (i = 0; i < steps.length; i++) {
    var st = steps[i].step;
    var stepTime = st * STEP_BEATS;
    if (st % 2 === 1) {
      stepTime += swingOffset;
    }
    notes.push({
      pitch: pitch,
      start_time: Math.round(stepTime * 10000) / 10000,
      duration: NOTE_DURATION,
      velocity: steps[i].velocity,
      mute: 0
    });
  }

  return notes;
}

// ============================================================================
// Live Object Model (LOM) Integration (used inside Max for Live)
// ============================================================================

function getApiProp(api, prop) {
  var val = api.get(prop);
  if (val && val.length !== undefined) {
    return val[0];
  }
  return val;
}

function isValidApi(api) {
  if (!api) return false;
  var id = parseInt(api.id, 10);
  return !isNaN(id) && id > 0;
}

/**
 * Resolves the target MIDI clip on this device's track.
 * 1. Selected clip slot on this track (auto-creates a clip if empty).
 * 2. Fallback: currently playing clip on this track.
 */
function resolveTargetClip(lengthBars, ApiCtor) {
  var LiveApiClass = ApiCtor || (typeof LiveAPI !== "undefined" ? LiveAPI : null);
  if (!LiveApiClass) return null;

  var track = new LiveApiClass("this_device canonical_parent");
  if (!isValidApi(track)) return null;
  var trackId = parseInt(track.id, 10);

  var lengthBeats = lengthBars * 4.0;

  // 1. Check highlighted clip slot in Session View
  var highlightedSlot = new LiveApiClass("live_set view highlighted_clip_slot");
  if (isValidApi(highlightedSlot)) {
    var slotParent = new LiveApiClass("live_set view highlighted_clip_slot canonical_parent");
    if (isValidApi(slotParent) && parseInt(slotParent.id, 10) === trackId) {
      var hasClip = Number(getApiProp(highlightedSlot, "has_clip"));
      if (!hasClip) {
        highlightedSlot.call("create_clip", lengthBeats);
      }
      var clip = new LiveApiClass("live_set view highlighted_clip_slot clip");
      if (isValidApi(clip) && Number(getApiProp(clip, "is_midi_clip")) === 1) {
        return clip;
      }
    }
  }

  // 2. Fallback: currently playing clip on this track
  var playingIdx = Number(getApiProp(track, "playing_slot_index"));
  if (!isNaN(playingIdx) && playingIdx >= 0) {
    var playingClip = new LiveApiClass("this_device canonical_parent clip_slots " + playingIdx + " clip");
    if (isValidApi(playingClip) && Number(getApiProp(playingClip, "is_midi_clip")) === 1) {
      return playingClip;
    }
  }

  return null;
}

function setClipLength(clip, lengthBars) {
  var lengthBeats = lengthBars * 4.0;
  var currentLoopEnd = Number(getApiProp(clip, "loop_end"));
  clip.set("looping", 1);
  clip.set("loop_start", 0.0);
  if (lengthBeats >= currentLoopEnd) {
    clip.set("end_marker", lengthBeats);
    clip.set("loop_end", lengthBeats);
  } else {
    clip.set("loop_end", lengthBeats);
    clip.set("end_marker", lengthBeats);
  }
  clipCache.clipEnd = lengthBeats;
}

function resolveTargetClipCached(lengthBars) {
  var now = Date.now();
  if (
    clipCache.clip &&
    (now - clipCache.timestamp) < CLIP_CACHE_TTL_MS &&
    isValidApi(clipCache.clip)
  ) {
    return clipCache.clip;
  }
  var clip = resolveTargetClip(lengthBars);
  if (clip) {
    clipCache.clip = clip;
    clipCache.clipEnd = Number(getApiProp(clip, "end_marker")) || 0;
    clipCache.timestamp = now;
  } else {
    clipCache.clip = null;
    clipCache.clipEnd = 0;
    clipCache.timestamp = 0;
  }
  return clip;
}

function writePadToClip(clip, padIndex, value, lengthBars, swingPct, knownClipEnd) {
  var spec = PAD_SPECS[padIndex];
  var notes = value > 0 ? generatePadNotes(padIndex, value, lengthBars, swingPct) : [];
  var clipEnd = (typeof knownClipEnd === "number" && knownClipEnd > 0)
    ? knownClipEnd
    : (Number(getApiProp(clip, "end_marker")) || 0);
  var searchSpan = Math.max(lengthBars * 4.0, clipEnd, 16.0);

  // Overwrite only this pad's MIDI note
  clip.call("remove_notes_extended", spec.note, 1, 0.0, searchSpan);

  if (notes.length > 0) {
    clip.call("add_new_notes", { notes: notes });
  }
}

function flushPending() {
  var clip = resolveTargetClipCached(state.lengthBars);
  if (!clip) {
    state.pendingPads = {};
    state.pendingGlobal = false;
    return;
  }

  if (state.pendingGlobal) {
    setClipLength(clip, state.lengthBars);
    var p;
    for (p = 0; p < NUM_PADS; p++) {
      if (state.padValues[p] > 0) {
        writePadToClip(clip, p, state.padValues[p], state.lengthBars, state.swingPct, clipCache.clipEnd);
      }
    }
  } else {
    var key;
    for (key in state.pendingPads) {
      if (state.pendingPads.hasOwnProperty(key) && state.pendingPads[key]) {
        var idx = parseInt(key, 10);
        writePadToClip(clip, idx, state.padValues[idx], state.lengthBars, state.swingPct, clipCache.clipEnd);
      }
    }
  }

  state.pendingPads = {};
  state.pendingGlobal = false;
}

function runScheduledFlush() {
  throttleScheduled = false;
  lastFlushMs = Date.now();
  flushPending();
}

function scheduleFlush() {
  if (typeof Task === "undefined") {
    lastFlushMs = Date.now();
    flushPending();
    return;
  }
  var now = Date.now();
  var elapsed = now - lastFlushMs;
  if (elapsed >= THROTTLE_MS && !throttleScheduled) {
    lastFlushMs = now;
    flushPending();
    return;
  }
  if (!throttleScheduled) {
    if (!throttleTask) {
      throttleTask = new Task(runScheduledFlush, this);
    }
    throttleScheduled = true;
    var delay = Math.max(1, THROTTLE_MS - elapsed);
    throttleTask.schedule(delay);
  }
}

function findDrumRackPathInContainer(containerPath, LiveApiClass, depth) {
  if (depth > 3) return null;
  var container = new LiveApiClass(containerPath);
  if (!isValidApi(container)) return null;

  var count = Number(container.getcount("devices")) || 0;
  var d;
  for (d = 0; d < count; d++) {
    var devPath = containerPath + " devices " + d;
    var dev = new LiveApiClass(devPath);
    if (!isValidApi(dev)) continue;

    if (Number(getApiProp(dev, "can_have_drum_pads")) === 1) {
      return devPath;
    }
    if (Number(getApiProp(dev, "can_have_chains")) === 1) {
      var chainCount = Number(dev.getcount("chains")) || 0;
      var c;
      for (c = 0; c < chainCount; c++) {
        var found = findDrumRackPathInContainer(devPath + " chains " + c, LiveApiClass, depth + 1);
        if (found) return found;
      }
    }
  }
  return null;
}

function resolveDrumRackView(ApiCtor) {
  var LiveApiClass = ApiCtor || (typeof LiveAPI !== "undefined" ? LiveAPI : null);
  if (!LiveApiClass) return null;

  var now = Date.now();
  if (
    !ApiCtor &&
    rackCache.view &&
    rackCache.rackPath &&
    (now - rackCache.timestamp) < CLIP_CACHE_TTL_MS &&
    isValidApi(rackCache.view)
  ) {
    return { rackPath: rackCache.rackPath, view: rackCache.view };
  }

  var rackPath = findDrumRackPathInContainer("this_device canonical_parent", LiveApiClass, 0);
  if (rackPath) {
    var view = new LiveApiClass(rackPath + " view");
    if (isValidApi(view)) {
      rackCache.rackPath = rackPath;
      rackCache.view = view;
      rackCache.timestamp = now;
      return { rackPath: rackPath, view: view };
    }
  }

  rackCache.rackPath = null;
  rackCache.view = null;
  rackCache.timestamp = now;
  return null;
}

function selectDrumPad(padIndex, ApiCtor) {
  if (padIndex < 0 || padIndex >= NUM_PADS) return false;
  if (padIndex === lastSelectedPadIndex) return false;

  var LiveApiClass = ApiCtor || (typeof LiveAPI !== "undefined" ? LiveAPI : null);
  if (!LiveApiClass) return false;

  var rack = resolveDrumRackView(ApiCtor);
  if (!rack) return false;

  var note = PAD_SPECS[padIndex].note;
  var padPath = rack.rackPath + " drum_pads " + note;
  var drumPad = new LiveApiClass(padPath);
  if (!isValidApi(drumPad)) return false;

  var padId = parseInt(drumPad.id, 10);
  rack.view.set("selected_drum_pad", "id", padId);

  lastSelectedPadIndex = padIndex;
  return true;
}

// ============================================================================
// Max `js` Message Handlers
// ============================================================================

function pad(padIndex, value) {
  var idx = parseInt(padIndex, 10);
  var val = Math.max(0, Math.min(127, parseInt(value, 10) || 0));
  if (isNaN(idx) || idx < 0 || idx >= NUM_PADS) return;

  selectDrumPad(idx);

  if (state.padValues[idx] === val) return;

  state.padValues[idx] = val;
  state.pendingPads[idx] = true;
  scheduleFlush();
}

function length_idx(tabIndex) {
  var idx = parseInt(tabIndex, 10);
  var barMap = [1, 2, 4, 8, 16];
  var bars = (idx >= 0 && idx < barMap.length) ? barMap[idx] : 1;
  if (state.lengthBars === bars) return;

  state.lengthBars = bars;
  state.pendingGlobal = true;
  scheduleFlush();
}

function bang() {
  // Banks are persisted natively in patcher.parameters.parameterbanks
}

// Node.js export for unit testing
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    BASE_NOTE: BASE_NOTE,
    NUM_PADS: NUM_PADS,
    PAD_SPECS: PAD_SPECS,
    generatePatternSteps: generatePatternSteps,
    generatePadNotes: generatePadNotes,
    resolveTargetClip: resolveTargetClip,
    setClipLength: setClipLength,
    writePadToClip: writePadToClip,
    selectDrumPad: selectDrumPad,
    pad: pad,
    bang: bang,
    state: state
  };
}
