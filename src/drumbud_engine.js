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

var VELOCITY_TIERS = [0, 52, 78, 100, 122];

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

// Curated 16-step patterns per role.
// Digits: 0 = rest, 1 = ghost (52), 2 = soft (78), 3 = medium (100), 4 = accent (122).
var ROLE_PATTERNS = {
  kick: [
    "4000400040004000", // 1: Four on the floor
    "4000000040000000", // 2: Half-time / 1 & 3
    "4000002000400000", // 3: Boom-bap classic
    "4002004000204000", // 4: Funky syncopated
    "4000004000400020", // 5: Breakbeat / Amen-ish
    "4000000000400200", // 6: Sparse trap
    "4000004040000020", // 7: Electro
    "4002000040000200", // 8: UK Garage 2-step
    "4000400040004020", // 9: House w/ pickup
    "4020004000200040", // 10: Broken beat
    "4000000200400000", // 11: Deep dub
    "4000400240004010"  // 12: Driving techno
  ],
  rim: [
    "0000400000004000", // 1: 2 & 4
    "3003003000303000", // 2: Son clave
    "3003000300300300", // 3: Rumba-ish
    "0020003000200030", // 4: Offbeat perc
    "0000300102003000", // 5: Syncopated rim
    "0030000000300200", // 6: Minimal clicks
    "2000300200203001", // 7: Afro-tech
    "0001003001003020"  // 8: Ghosted rim
  ],
  snare: [
    "0000400000004000", // 1: Classic 2 & 4
    "0000000040000000", // 2: Half-time (beat 3)
    "0000400101004001", // 3: Boom-bap w/ ghosts
    "0000400202004020", // 4: Breakbeat
    "0000400000004012", // 5: 2 & 4 w/ end fill
    "0000300001004000", // 6: Pocket snare
    "0000401000204000", // 7: Funky ghost
    "0000000040010120", // 8: Trap half-time
    "0000400000300040", // 9: Reggaeton / dembow feel
    "0020400000204002"  // 10: Jungle / DnB
  ],
  clap: [
    "0000400000004000", // 1: 2 & 4
    "0000000040000000", // 2: Half-time
    "0000400000004002", // 3: 2 & 4 w/ pickup
    "0000400200004000", // 4: House double clap
    "0000000000004020", // 5: Beat 4 accent
    "0002400000024000", // 6: Pre-clap flam
    "0020000000200000", // 7: Syncopated clap
    "0000400000204001"  // 8: Groovy clap
  ],
  snare_alt: [
    "0000000102000001", // 1: Pure ghost notes
    "0010002000100020", // 2: Offbeat chatter
    "0000300000003020", // 3: Layered 2 & 4
    "0102010001020102", // 4: Rolling ghosts
    "0000002000000230", // 5: Turnaround accents
    "0020000002000030"  // 6: Sparse alt hits
  ],
  tom_low: [
    "3000002000003000", // 1: Tribal pulse
    "0030000030000020", // 2: Syncopated low
    "3002003000200000", // 3: Electro tom
    "0000002000000032", // 4: Bar-end low fill
    "2000200020002020", // 5: Minimalist tom
    "0002003000020030"  // 6: Rolling 3-over-4
  ],
  hat_closed: [
    "3030303030303030", // 1: Straight 8ths
    "3131313131313131", // 2: Accented 16ths
    "0030003000300030", // 3: Classic offbeat 8ths
    "3221322132213221", // 4: Dynamic 16ths
    "3020302230203022", // 5: Trap bounce
    "3230323032303230", // 6: Shuffle 8th/16th
    "0031003100310031", // 7: House offbeat w/ tail
    "3333333333333333", // 8: Driving 16ths
    "3002300230023002", // 9: Dotted 8th feel
    "3121312231213231"  // 10: Breakbeat hats
  ],
  tom_lowmid: [
    "0020003000200000", // 1: Answer to low tom
    "0000200000200300", // 2: Syncopated mid-low
    "0200020002000230", // 3: Offbeat pulse
    "0000000200002030", // 4: End-of-bar roll
    "2020002020002000", // 5: Afro-latin
    "0030020000300200"  // 6: Dotted groove
  ],
  hat_pedal: [
    "0000200000002000", // 1: Chick on 2 & 4
    "0020002000200020", // 2: Offbeat pedal
    "2000200020002000", // 3: Quarter-note pulse
    "0000200100002001", // 4: Jazz/swing chick
    "0020000000200000", // 5: Sparse pedal
    "0101010101010101"  // 6: Soft 8th ticks
  ],
  tom_mid: [
    "0003002000030020", // 1: Syncopated mid
    "0000030000000320", // 2: Melodic response
    "2000020020000230", // 3: Driving mid
    "0020002000200230", // 4: Tribal roll
    "0000000000203020", // 5: Beat 4 fill
    "3000000300000300"  // 6: Poly-tom
  ],
  hat_open: [
    "0030003000300030", // 1: Classic disco/house upbeats
    "0000003000000030", // 2: Beats 2& and 4&
    "0000000000000030", // 3: Beat 4& lift
    "0030000000300000", // 4: Beats 1& and 3&
    "0000003000000000", // 5: Beat 2& accent
    "0020003000200030", // 6: Dynamic upbeats
    "0000000000300030", // 7: Second-half lift
    "3000003000000030"  // 8: Downbeat + upbeats
  ],
  tom_high: [
    "0000000200000032", // 1: High turnaround
    "0200002002000020", // 2: Syncopated high
    "0002000200020030", // 3: Pre-beat ticks
    "0000000000003220", // 4: End fill
    "2002002000200000", // 5: Tribal high
    "0001020000010230"  // 6: Ghosted high tom
  ],
  perc_shaker: [
    "2121212121212121", // 1: Classic 16th shaker
    "1212121212121212", // 2: Offbeat accented shaker
    "2020202020202020", // 3: 8th shaker
    "0020002000200020", // 4: Upbeat tambourine
    "2131213121312131", // 5: Backbeat accented shaker
    "2012201220122012", // 6: Samba/Latin shaker
    "0120012001200120", // 7: Swung shaker feel
    "3112311231123112"  // 8: Driving perc
  ],
  crash: [
    "4000000000000000", // 1: Beat 1 crash
    "4000000030000000", // 2: Beat 1 & 3
    "0000000040000000", // 3: Half-time crash
    "3000000000000020", // 4: Crash + soft tail
    "4000000000000000"  // 5: Phrase crash
  ],
  perc_wood: [
    "3003003000300000", // 1: Clave / woodblock
    "0030030030003000", // 2: Reverse clave
    "3020302030203020", // 3: Cowbell 8ths
    "0020002002002020", // 4: Syncopated bongo
    "3000203000200030", // 5: House cowbell
    "0203002002030020"  // 6: Afro-perc
  ],
  ride: [
    "3020302030203020", // 1: Straight 8th ride
    "3021302130213021", // 2: Jazz skip-note ride
    "0030003000300030", // 3: Offbeat ride
    "3231323132313231", // 4: Driving 16th ride
    "4020302040203020", // 5: Bell on 1 & 3
    "3002300230023002", // 6: Syncopated ride
    "3121312131213121", // 7: Breakbeat ride
    "0030300000303020"  // 8: Broken ride
  ]
};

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

function parsePatternString(str) {
  var out = [];
  var k;
  for (k = 0; k < STEPS_PER_BAR; k++) {
    var ch = k < str.length ? str.charAt(k) : "0";
    var tier = parseInt(ch, 10);
    if (isNaN(tier) || tier < 0 || tier > 4) tier = 0;
    out.push(tier);
  }
  return out;
}

function generateBarTiers(padIndex, value) {
  if (value <= 0) {
    return [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }
  var spec = PAD_SPECS[padIndex];
  var library = ROLE_PATTERNS[spec.role] || ROLE_PATTERNS.perc_wood;
  var libLen = library.length;

  // Values 1..libLen return the pure curated patterns directly.
  if (value <= libLen) {
    return parsePatternString(library[value - 1]);
  }

  // Values (libLen + 1)..127 blend a curated base groove with deterministic
  // Euclidean / syncopated variations and velocity shaping.
  var rng = makeRng((padIndex + 1) * 4099 + value * 131);
  var baseIdx = (value - 1) % libLen;
  var tiers = parsePatternString(library[baseIdx]);

  var variationMode = Math.floor((value - libLen - 1) / libLen) % 4;
  var k;

  if (variationMode === 0) {
    // Subtle ghost-note & accent mutation on top of base groove
    for (k = 0; k < STEPS_PER_BAR; k++) {
      if (tiers[k] === 0 && rng() < 0.16 && spec.role !== "crash") {
        tiers[k] = 1; // add ghost
      } else if (tiers[k] > 0 && rng() < 0.18) {
        tiers[k] = Math.max(1, Math.min(4, tiers[k] + (rng() < 0.5 ? -1 : 1)));
      }
    }
  } else if (variationMode === 1) {
    // Euclidean rhythm blended with base anchors
    var minPulses = spec.role === "crash" ? 1 : (spec.role === "hat_closed" || spec.role === "perc_shaker" ? 5 : 2);
    var maxPulses = spec.role === "crash" ? 2 : (spec.role === "hat_closed" || spec.role === "perc_shaker" ? 13 : 7);
    var pulses = minPulses + Math.floor(rng() * (maxPulses - minPulses + 1));
    var rot = Math.floor(rng() * 8);
    var euc = euclidean(pulses, STEPS_PER_BAR, rot);
    for (k = 0; k < STEPS_PER_BAR; k++) {
      if (euc[k] === 1) {
        tiers[k] = (k % 4 === 0) ? 4 : (k % 2 === 0 ? 3 : 2);
      } else if (rng() < 0.5) {
        tiers[k] = 0;
      }
    }
  } else if (variationMode === 2) {
    // Half-bar rotation / call-and-response shift
    var shift = (Math.floor(rng() * 3) + 1) * 2; // shift by 2, 4, or 6 steps
    var shifted = [];
    for (k = 0; k < STEPS_PER_BAR; k++) {
      shifted.push(tiers[(k - shift + STEPS_PER_BAR) % STEPS_PER_BAR]);
    }
    tiers = shifted;
    if (spec.role === "kick" && tiers[0] === 0) tiers[0] = 4;
  } else {
    // Syncopated density scaling
    var density = 0.25 + (value / 127.0) * 0.55;
    if (spec.role === "crash") density = 0.12;
    for (k = 0; k < STEPS_PER_BAR; k++) {
      if (tiers[k] === 0 && rng() < density * 0.45) {
        tiers[k] = rng() < 0.35 ? 2 : 1;
      } else if (tiers[k] > 0 && tiers[k] < 4 && rng() < 0.22) {
        tiers[k] = 0;
      }
    }
  }

  // Ensure at least one hit when value > 0
  var hasHit = false;
  for (k = 0; k < STEPS_PER_BAR; k++) {
    if (tiers[k] > 0) {
      hasHit = true;
      break;
    }
  }
  if (!hasHit) {
    tiers[0] = 4;
  }

  return tiers;
}

function applyTurnaround(tiers, role, value) {
  var out = tiers.slice();
  var rng = makeRng(value * 997 + 73);
  if (role === "snare" || role === "snare_alt") {
    // Beat 4 turnaround fill
    out[12] = Math.max(out[12], 3);
    if (rng() < 0.7) out[14] = 2;
    if (rng() < 0.85) out[15] = 3;
  } else if (role === "tom_low" || role === "tom_lowmid" || role === "tom_mid" || role === "tom_high") {
    out[13] = 2;
    out[14] = 3;
    out[15] = 4;
  } else if (role === "kick") {
    // Subtle pickup on 4& or 4a
    if (rng() < 0.65) out[14] = 3;
    else out[15] = 2;
  } else if (role === "hat_open") {
    // Open hat lift into bar 1
    out[14] = 3;
  } else if (role === "hat_closed") {
    out[14] = 0;
    out[15] = 0;
  }
  return out;
}

/**
 * Generates an array of Live MIDI note objects for a given pad, value, length, and swing.
 * Each note object: { pitch, start_time, duration, velocity, mute }
 */
function generatePadNotes(padIndex, value, lengthBars, swingPct) {
  if (padIndex < 0 || padIndex >= NUM_PADS || value <= 0) {
    return [];
  }
  var bars = (lengthBars === 2 || lengthBars === 4) ? lengthBars : 1;
  var swing = Math.max(0, Math.min(100, swingPct || 0));
  // Max triplet swing offset on odd 16th notes: 1/3 - 1/4 = 1/12 beat
  var swingOffset = (swing / 100.0) * (1.0 / 12.0);

  var spec = PAD_SPECS[padIndex];
  var baseTiers = generateBarTiers(padIndex, value);
  var notes = [];
  var b, s;

  for (b = 0; b < bars; b++) {
    var barTiers = baseTiers;
    // Crash only hits on Bar 1 of a multi-bar phrase
    if (spec.role === "crash" && b > 0) {
      continue;
    }
    // Apply subtle turnaround on the last bar when length > 1
    if (bars > 1 && b === bars - 1) {
      barTiers = applyTurnaround(baseTiers, spec.role, value);
    }

    for (s = 0; s < STEPS_PER_BAR; s++) {
      var tier = barTiers[s];
      if (tier > 0) {
        var stepTime = (b * STEPS_PER_BAR + s) * STEP_BEATS;
        if (s % 2 === 1) {
          stepTime += swingOffset;
        }
        notes.push({
          pitch: spec.note,
          start_time: Math.round(stepTime * 10000) / 10000,
          duration: NOTE_DURATION,
          velocity: VELOCITY_TIERS[tier],
          mute: 0
        });
      }
    }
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

var padNamesSynced = false;

function formatPadName(rawName, fallback) {
  if (!rawName || typeof rawName !== "string") return fallback;
  var s = rawName;
  // Strip kit/model numbers (e.g., -707, _808, 909, 606, 505) and standalone digits
  s = s.replace(/(^|[-_\s])\d{2,4}(?=$|[-_\s])/g, " ");
  // Replace separators with spaces
  s = s.replace(/[-_]+/g, " ");
  // Abbreviate common long drum words for Push's ~8-10 char encoder label
  s = s.replace(/\bhi\s*hat\b|\bhihat\b/gi, "HH");
  s = s.replace(/\bclosed\b/gi, "Cl");
  s = s.replace(/\bopen\b/gi, "Op");
  s = s.replace(/\bpedal\b/gi, "Ped");
  s = s.replace(/\blow\b/gi, "Lo");
  s = s.replace(/\bhigh\b/gi, "Hi");
  s = s.replace(/\btambourine\b/gi, "Tamb");
  s = s.replace(/\bwoodblock\b/gi, "Wood");
  s = s.replace(/\btriangle\b/gi, "Tri");
  s = s.replace(/\bmaracas\b/gi, "Marac");
  s = s.replace(/\bshaker\b/gi, "Shake");
  s = s.replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
  if (!s) return fallback;
  if (s.length > 10) {
    s = s.substring(0, 10).replace(/\s+$/g, "");
  }
  return s;
}

function syncPadNamesFromRack(ApiCtor, patcherObj) {
  var pObj = patcherObj || (typeof this !== "undefined" && this.patcher ? this.patcher : null);
  if (!pObj || typeof pObj.getnamed !== "function") return false;

  var LiveApiClass = ApiCtor || (typeof LiveAPI !== "undefined" ? LiveAPI : null);
  if (!LiveApiClass) return false;

  var rack = resolveDrumRackView(ApiCtor);
  if (!rack) return false;

  var k;
  for (k = 0; k < NUM_PADS; k++) {
    var spec = PAD_SPECS[k];
    var drumPad = new LiveApiClass(rack.rackPath + " drum_pads " + spec.note);
    var rawName = isValidApi(drumPad) ? String(getApiProp(drumPad, "name") || "") : "";
    var cleanName = formatPadName(rawName, spec.name);
    var dialObj = pObj.getnamed(spec.varname);
    if (dialObj && typeof dialObj.message === "function") {
      dialObj.message("_parameter_shortname", cleanName);
    }
  }
  padNamesSynced = true;
  return true;
}

// ============================================================================
// Max `js` Message Handlers
// ============================================================================

function pad(padIndex, value) {
  var idx = parseInt(padIndex, 10);
  var val = Math.max(0, Math.min(127, parseInt(value, 10) || 0));
  if (isNaN(idx) || idx < 0 || idx >= NUM_PADS) return;

  if (!padNamesSynced) {
    syncPadNamesFromRack();
  }
  selectDrumPad(idx);

  if (state.padValues[idx] === val) return;

  state.padValues[idx] = val;
  state.pendingPads[idx] = true;
  scheduleFlush();
}

function length_idx(tabIndex) {
  var idx = parseInt(tabIndex, 10);
  var bars = idx === 1 ? 2 : (idx === 2 ? 4 : 1);
  if (state.lengthBars === bars) return;

  state.lengthBars = bars;
  state.pendingGlobal = true;
  scheduleFlush();
}

function bang() {
  // Banks are persisted natively in patcher.parameters.parameterbanks;
  // sync readable pad names from the track's Drum Rack on load.
  syncPadNamesFromRack();
}

// Node.js export for unit testing
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    BASE_NOTE: BASE_NOTE,
    NUM_PADS: NUM_PADS,
    PAD_SPECS: PAD_SPECS,
    ROLE_PATTERNS: ROLE_PATTERNS,
    formatPadName: formatPadName,
    syncPadNamesFromRack: syncPadNamesFromRack,
    generatePadNotes: generatePadNotes,
    generateBarTiers: generateBarTiers,
    resolveTargetClip: resolveTargetClip,
    setClipLength: setClipLength,
    writePadToClip: writePadToClip,
    selectDrumPad: selectDrumPad,
    pad: pad,
    bang: bang,
    state: state
  };
}
