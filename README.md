# DrumBud

A Max for Live MIDI Effect for **Ableton Live 12** and **Push 3 Standalone** that generates drum patterns across a standard 16-pad Drum Rack layout.

## How It Works
- **Page 1 (`Pads 1-8`)**: Encoders 1–8 map to MIDI notes `36`–`43` (`Kick`, `Rim`, `Snare`, `Clap`, `Snare 2`, `Low Tom`, `Cl Hat`, `Lo-Mid`).
- **Page 2 (`Pads 9-16`)**: Encoders 1–8 map to MIDI notes `44`–`51` (`Ped Hat`, `Mid Tom`, `Op Hat`, `Hi Tom`, `Perc 1`, `Crash`, `Perc 2`, `Ride`).
- **Page 3 (`Global`)**: `Length` (`1 Bar`, `2 Bars`, `4 Bars`) and `Swing` (`0%`–`100%`).
- Turning any pad encoder (`1`–`127`) generates an instrument-aware rhythm and **overwrites only that pad's MIDI note** in the target clip. Turning it to `0` clears that note.
- Targets the **selected clip slot** on the device's track (auto-creating a MIDI clip if empty), or falls back to the **currently playing clip** on the track.

## Usage in Ableton Live 12
1. Build the device (already pre-built in `dist/`):
   ```bash
   python3 scripts/build_amxd.py
   ```
2. Drag `dist/DrumBud.amxd` onto a MIDI track **before** a Drum Rack (keep `dist/drumbud_engine.js` in the same folder).
3. Select an empty clip slot on that track and start turning Push encoders on Pages 1 & 2.

## Deploying to Push 3 Standalone
1. Load `dist/DrumBud.amxd` in Ableton Live 12 on your computer.
2. Click the **Edit** button (wrench/Max icon) on the device title bar to open it in Max.
3. Click the **Freeze** button (snowflake icon) in the bottom-left toolbar of the Max patcher, then save (`Cmd+S`).
4. Transfer the frozen `DrumBud.amxd` to your Push 3 User Library.

## Development & Tests
```bash
node tests/test_engine.js
```
