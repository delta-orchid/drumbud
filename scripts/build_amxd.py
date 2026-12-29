#!/usr/bin/env python3
"""
Builds dist/DrumBud.amxd (Ableton Live 12 Max MIDI Effect) and copies
src/drumbud_engine.js into dist/drumbud_engine.js.
"""

import json
import os
import shutil
import struct

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_JS = os.path.join(ROOT_DIR, "src", "drumbud_engine.js")
DIST_DIR = os.path.join(ROOT_DIR, "dist")
OUT_AMXD = os.path.join(DIST_DIR, "DrumBud.amxd")
OUT_JS = os.path.join(DIST_DIR, "drumbud_engine.js")

PADS = [
    ("Pad01_Kick",   "Kick",    36),
    ("Pad02_Rim",    "Rim",     37),
    ("Pad03_Snare",  "Snare",   38),
    ("Pad04_Clap",   "Clap",    39),
    ("Pad05_Snare2", "Snare 2", 40),
    ("Pad06_LowTom", "Low Tom", 41),
    ("Pad07_ClHat",  "Cl Hat",  42),
    ("Pad08_LoMid",  "Lo-Mid",  43),
    ("Pad09_PedHat", "Ped Hat", 44),
    ("Pad10_MidTom", "Mid Tom", 45),
    ("Pad11_OpHat",  "Op Hat",  46),
    ("Pad12_HiTom",  "Hi Tom",  47),
    ("Pad13_Perc1",  "Perc 1",  48),
    ("Pad14_Crash",  "Crash",   49),
    ("Pad15_Perc2",  "Perc 2",  50),
    ("Pad16_Ride",   "Ride",    51),
]


def make_box(box_dict):
    return {"box": box_dict}


def make_line(src_id, src_outlet, dst_id, dst_inlet):
    return {
        "patchline": {
            "source": [src_id, src_outlet],
            "destination": [dst_id, dst_inlet],
        }
    }


def build_patcher():
    boxes = []
    lines = []

    # 1. MIDI Thru (midiin -> midiout)
    boxes.append(make_box({
        "id": "obj-midiin",
        "maxclass": "newobj",
        "text": "midiin",
        "numinlets": 1,
        "numoutlets": 1,
        "outlettype": ["int"],
        "patching_rect": [20.0, 20.0, 45.0, 22.0],
    }))
    boxes.append(make_box({
        "id": "obj-midiout",
        "maxclass": "newobj",
        "text": "midiout",
        "numinlets": 1,
        "numoutlets": 0,
        "patching_rect": [20.0, 70.0, 50.0, 22.0],
    }))
    lines.append(make_line("obj-midiin", 0, "obj-midiout", 0))

    # 2. live.thisdevice -> js drumbud_engine.js
    boxes.append(make_box({
        "id": "obj-thisdevice",
        "maxclass": "newobj",
        "text": "live.thisdevice",
        "numinlets": 1,
        "numoutlets": 2,
        "outlettype": ["bang", "bang"],
        "patching_rect": [100.0, 20.0, 88.0, 22.0],
    }))
    boxes.append(make_box({
        "id": "obj-js",
        "maxclass": "newobj",
        "text": "js drumbud_engine.js",
        "numinlets": 1,
        "numoutlets": 1,
        "outlettype": [""],
        "patching_rect": [100.0, 320.0, 140.0, 22.0],
        "saved_object_attributes": {
            "filename": "drumbud_engine.js",
            "parameter_enable": 0,
        },
    }))
    lines.append(make_line("obj-thisdevice", 0, "obj-js", 0))

    # 3. Title & Section Labels in Presentation Mode
    boxes.append(make_box({
        "id": "obj-title",
        "maxclass": "comment",
        "text": "DRUMBUD",
        "fontface": 1,
        "fontsize": 12.0,
        "patching_rect": [220.0, 20.0, 80.0, 20.0],
        "presentation": 1,
        "presentation_rect": [12.0, 8.0, 80.0, 20.0],
    }))
    boxes.append(make_box({
        "id": "obj-sub",
        "maxclass": "comment",
        "text": "Push 16-Pad Pattern Generator",
        "fontsize": 10.0,
        "patching_rect": [310.0, 20.0, 180.0, 18.0],
        "presentation": 1,
        "presentation_rect": [92.0, 9.0, 180.0, 18.0],
    }))

    # 4. 16 Pad live.dials + prepend pad <i>
    for idx, (longname, shortname, _note) in enumerate(PADS):
        col = idx % 8
        row = idx // 8  # 0 = Page 1 (Pads 1-8), 1 = Page 2 (Pads 9-16)
        px = 20.0 + col * 62.0
        py = 80.0 + row * 100.0
        pres_x = 12.0 + col * 52.0
        pres_y = 32.0 + row * 64.0

        dial_id = "obj-dial-{}".format(idx)
        prep_id = "obj-prep-{}".format(idx)

        boxes.append(make_box({
            "id": dial_id,
            "maxclass": "live.dial",
            "varname": longname,
            "numinlets": 1,
            "numoutlets": 2,
            "outlettype": ["", "float"],
            "parameter_enable": 1,
            "patching_rect": [px, py, 44.0, 48.0],
            "presentation": 1,
            "presentation_rect": [pres_x, pres_y, 44.0, 48.0],
            "saved_attribute_attributes": {
                "valueof": {
                    "parameter_longname": longname,
                    "parameter_shortname": shortname,
                    "parameter_type": 1,       # Int
                    "parameter_mmin": 0.0,
                    "parameter_mmax": 127.0,
                    "parameter_unitstyle": 0,  # Int
                    "parameter_initial_enable": 1,
                    "parameter_initial": [0.0],
                    "parameter_automatable": 1,
                }
            },
        }))

        boxes.append(make_box({
            "id": prep_id,
            "maxclass": "newobj",
            "text": "prepend pad {}".format(idx),
            "numinlets": 1,
            "numoutlets": 1,
            "outlettype": [""],
            "patching_rect": [px, py + 56.0, 88.0, 22.0],
        }))

        lines.append(make_line(dial_id, 0, prep_id, 0))
        lines.append(make_line(prep_id, 0, "obj-js", 0))

    # 5. Page 3 Global Controls: Length (1 / 2 / 4 Bars) & Swing (0-100%)
    boxes.append(make_box({
        "id": "obj-len-label",
        "maxclass": "comment",
        "text": "Length",
        "fontsize": 10.0,
        "patching_rect": [540.0, 60.0, 50.0, 18.0],
        "presentation": 1,
        "presentation_rect": [442.0, 32.0, 76.0, 18.0],
    }))
    boxes.append(make_box({
        "id": "obj-length",
        "maxclass": "live.tab",
        "varname": "Length",
        "numinlets": 1,
        "numoutlets": 3,
        "outlettype": ["", "", "float"],
        "parameter_enable": 1,
        "num_lines_patching": 1,
        "num_lines_presentation": 1,
        "patching_rect": [540.0, 80.0, 96.0, 22.0],
        "presentation": 1,
        "presentation_rect": [442.0, 50.0, 84.0, 22.0],
        "saved_attribute_attributes": {
            "valueof": {
                "parameter_longname": "Length",
                "parameter_shortname": "Length",
                "parameter_type": 2,       # Enum
                "parameter_enum": ["1 Bar", "2 Bars", "4 Bars"],
                "parameter_unitstyle": 9,
                "parameter_initial_enable": 1,
                "parameter_initial": [0.0],
                "parameter_automatable": 1,
            }
        },
    }))
    boxes.append(make_box({
        "id": "obj-prep-len",
        "maxclass": "newobj",
        "text": "prepend length_idx",
        "numinlets": 1,
        "numoutlets": 1,
        "outlettype": [""],
        "patching_rect": [540.0, 112.0, 115.0, 22.0],
    }))
    lines.append(make_line("obj-length", 0, "obj-prep-len", 0))
    lines.append(make_line("obj-prep-len", 0, "obj-js", 0))

    boxes.append(make_box({
        "id": "obj-swing",
        "maxclass": "live.dial",
        "varname": "Swing",
        "numinlets": 1,
        "numoutlets": 2,
        "outlettype": ["", "float"],
        "parameter_enable": 1,
        "patching_rect": [540.0, 150.0, 44.0, 48.0],
        "presentation": 1,
        "presentation_rect": [460.0, 92.0, 48.0, 48.0],
        "saved_attribute_attributes": {
            "valueof": {
                "parameter_longname": "Swing",
                "parameter_shortname": "Swing",
                "parameter_type": 0,       # Float
                "parameter_mmin": 0.0,
                "parameter_mmax": 100.0,
                "parameter_unitstyle": 5,  # %
                "parameter_initial_enable": 1,
                "parameter_initial": [0.0],
                "parameter_automatable": 1,
            }
        },
    }))
    boxes.append(make_box({
        "id": "obj-prep-swing",
        "maxclass": "newobj",
        "text": "prepend swing",
        "numinlets": 1,
        "numoutlets": 1,
        "outlettype": [""],
        "patching_rect": [540.0, 210.0, 88.0, 22.0],
    }))
    lines.append(make_line("obj-swing", 0, "obj-prep-swing", 0))
    lines.append(make_line("obj-prep-swing", 0, "obj-js", 0))

    # 6. live.banks for Push Encoder Pages 1, 2, 3
    boxes.append(make_box({
        "id": "obj-banks",
        "maxclass": "live.banks",
        "numinlets": 1,
        "numoutlets": 0,
        "patching_rect": [260.0, 320.0, 120.0, 22.0],
        "saved_object_attributes": {
            "banks": {
                "0": {
                    "name": "Pads 1-8",
                    "parameters": [p[0] for p in PADS[:8]],
                },
                "1": {
                    "name": "Pads 9-16",
                    "parameters": [p[0] for p in PADS[8:]],
                },
                "2": {
                    "name": "Global",
                    "parameters": ["Length", "Swing", "-", "-", "-", "-", "-", "-"],
                },
            }
        },
    }))

    return {
        "patcher": {
            "fileversion": 1,
            "appversion": {
                "major": 8,
                "minor": 6,
                "revision": 0,
                "architecture": "x64",
                "modernui": 1,
            },
            "classnamespace": "box",
            "rect": [100.0, 100.0, 720.0, 400.0],
            "openinpresentation": 1,
            "default_fontsize": 11.0,
            "default_fontname": "Arial",
            "devicewidth": 540.0,
            "openrect": [0.0, 0.0, 540.0, 169.0],
            "boxes": boxes,
            "lines": lines,
            "dependency_cache": [
                {
                    "name": "drumbud_engine.js",
                    "bootpath": ".",
                    "type": "TEXT",
                    "implicit": 1,
                }
            ],
            "autosave": 0,
        }
    }


def write_amxd(patcher_dict, out_path):
    json_bytes = json.dumps(patcher_dict, separators=(",", ":")).encode("utf-8")
    header = (
        b"ampf"
        + struct.pack("<I", 4)
        + b"mmmm"
        + b"meta"
        + struct.pack("<I", 4)
        + struct.pack("<I", 0)
        + b"ptch"
        + struct.pack("<I", len(json_bytes))
    )
    with open(out_path, "wb") as f:
        f.write(header)
        f.write(json_bytes)


def main():
    os.makedirs(DIST_DIR, exist_ok=True)
    patcher = build_patcher()
    write_amxd(patcher, OUT_AMXD)
    shutil.copy2(SRC_JS, OUT_JS)
    print("Built:", OUT_AMXD)
    print("Copied:", OUT_JS)


if __name__ == "__main__":
    main()
