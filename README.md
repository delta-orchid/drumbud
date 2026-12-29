<div align="center">

# 🥁 DrumBud

**Turn Push encoders to generate, overwrite, and explore density-ascending drum patterns directly inside Ableton Live 12 MIDI clips.**

[![Ableton Live](https://img.shields.io/badge/Ableton%20Live-12-black.svg?style=flat-square)](https://www.ableton.com/en/live/)
[![Push 3](https://img.shields.io/badge/Push%203-Standalone%20Ready-emerald.svg?style=flat-square)](https://www.ableton.com/en/push/)
[![Max for Live](https://img.shields.io/badge/Max%20for%20Live-MIDI%20Effect-blue.svg?style=flat-square)](https://cycling74.com/products/max-for-live)
[![ES5 JS](https://img.shields.io/badge/Engine-ES5%20JS-yellow.svg?style=flat-square)](src/drumbud_engine.js)

</div>

---

## Why DrumBud?

Programming drum variations on Push normally means step-sequencing one pad at a time or copying clips just to try a busier groove. **DrumBud** gives each of the 16 Drum Rack pads its own dedicated encoder on Push Pages 1 & 2—turn a knob from `1` to `127` to sweep from sparse hits to full 16th-note density, overwriting only that pad's MIDI note in real time while leaving every other pad untouched.

## At a Glance

| Capability | Details |
| --- | --- |
| **Push Bank 1 (`Pads 1-8`)** | `Pad1`–`Pad8` → MIDI notes `36`–`43` (`C1`–`G1`) |
| **Push Bank 2 (`Pads 9-16`)** | `Pad9`–`Pad16` → MIDI notes `44`–`51` (`G#1`–`D#2`) |
| **Push Bank 3 (`Global`)** | `Length` (`1 Bar`, `2 Bar`, `4 Bar`, `8 Bar`, `16 Bar`) |
| **Pattern Range** | `0` clears the note; `1` (1 hit) → `127` (all 16th notes) shared across all 16 pads |
| **Target Clip** | Selected Session clip slot on the track (auto-creates if empty), or playing clip fallback |
| **Hardware Support** | Ableton Live 12, Push 2, Push 3 & Push 3 Standalone (pure Max + ES5 `js`, no `node.script`) |

## Key Features

- **Unified 127 Density-Ascending Patterns:** Every pad shares the exact same 127 rhythms (`0` = clear, `1` = sparsest 1 hit, `127` = densest 16th-note grid) with metric velocity accents (`122` downbeat, `105` quarter, `88` eighth, `66` sixteenth).
- **Bar-Length-Aware Phrasing:** Changing `Length` (`1`, `2`, `4`, `8`, or `16` bars) generates genuine multi-bar phrases with end-of-phrase fills and call-and-response variations rather than tiling a 1-bar loop.
- **Per-Note Clip Overwrite:** Uses Live's `remove_notes_extended` + `add_new_notes` scoped to a single MIDI pitch (`span = 1`), streamed live via a `16ms` leading+trailing throttle and `250ms` LOM cache.
- **Auto-Selects Pad on Push Step Sequencer:** Turning any pad's encoder automatically sets `selected_drum_pad` on the track's Drum Rack (including Drum Racks nested inside Instrument Rack presets) without stealing device focus from DrumBud.
- **MIDI Thru:** Passes incoming pad hits (`midiin` → `midiout`) untouched for live playing and recording.

## Installation

### Ableton Live 12 (macOS / Windows)

1. Clone the repository:
   ```bash
   git clone https://github.com/delta-orchid/drumbud.git
   cd drumbud
   ```
2. Copy `dist/DrumBud.amxd` and `dist/drumbud_engine.js` (keep both in the same folder) into your Ableton User Library:
   ```bash
   cp dist/DrumBud.amxd dist/drumbud_engine.js "$HOME/Music/Ableton/User Library/Presets/MIDI Effects/Max MIDI Effect/"
   ```
3. In Ableton Live 12, drag **DrumBud** from **User Library → Presets → MIDI Effects → Max MIDI Effect** onto a MIDI track **before** a Drum Rack.

### Push 3 Standalone

1. Load `DrumBud.amxd` in Ableton Live 12 on your computer.
2. Click the **Edit** button on the DrumBud title bar to open it in Max.
3. Click the **Freeze** button (snowflake icon) in the bottom-left toolbar and save (`Cmd+S`) so `drumbud_engine.js` is embedded inside `DrumBud.amxd`.
4. Transfer the frozen `DrumBud.amxd` to your Push 3 User Library.

## Quick Start

1. Select an empty clip slot on your Drum Rack track in Session View.
2. Turn any encoder on Push **Bank 1** (`Pad1`–`Pad8`) or **Bank 2** (`Pad9`–`Pad16`)—a MIDI clip is created automatically and notes update live as you turn.
3. Switch to **Bank 3** (`Global`) to change loop length (`1`, `2`, `4`, `8`, or `16` bars).
4. Turn any pad encoder back to `0` to clear that pad's notes.

## Development & Tests

Rebuild `dist/DrumBud.amxd` and run the unit test suite (`15` tests):

```bash
python3 scripts/build_amxd.py && node tests/test_engine.js
```

## Repository

- **[delta-orchid/drumbud](https://github.com/delta-orchid/drumbud)** — Source, `.amxd` builder (`scripts/build_amxd.py`), and ES5 engine (`src/drumbud_engine.js`).
