"""Run from the repo root: python tests/hand-photo-check.py DIRECTORY_WITH_TEST_JPEGS.

Uses MediaPipe Tasks for Python and numpy. Public fixtures are available under
https://storage.googleapis.com/mediapipe-assets/ with the filenames below.
"""
import json
from pathlib import Path
import subprocess
import sys

import mediapipe as mp
from mediapipe.tasks.python import BaseOptions, vision
import numpy as np


options = vision.HandLandmarkerOptions(
    base_options=BaseOptions(model_asset_path="public/assets/vision/hand_landmarker.task"),
    running_mode=vision.RunningMode.VIDEO,
    num_hands=1,
)
rows = []
for name in ("pointing_up", "fist", "right_hands", "victory", "blank"):
    if name == "blank":
        source = mp.Image(image_format=mp.ImageFormat.SRGB, data=np.zeros((480, 640, 3), dtype=np.uint8))
    else:
        source = mp.Image.create_from_file(str(Path(sys.argv[1]) / (name + ".jpg")))
    for flipped in (False, True):
        image = mp.Image(image_format=mp.ImageFormat.SRGB, data=source.numpy_view()[:, ::-1].copy()) if flipped else source
        with vision.HandLandmarker.create_from_options(options) as detector:
            for t in (0, 42, 84):
                result = detector.detect_for_video(image, t)
                def pack(hands):
                    return [dict(x=p.x, y=p.y, z=p.z) for p in hands[0]] if hands else None
                rows.append(dict(name=name, t=t, aspect=image.width / image.height,
                                 hand=pack(result.hand_landmarks), world=pack(result.hand_world_landmarks)))

check = """
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {AirPen} from './src/vision/AirPen.js';
const pen=new AirPen();
for (const row of JSON.parse(fs.readFileSync(0,'utf8'))) {
  if (!row.t) pen.reset();
  const p=pen.sample(row.hand,row.t,row.aspect,row.world);
  if (row.name==='blank') {
    assert.equal(row.hand,null);
    assert.equal(p,null);
  } else {
    assert.equal(row.hand?.length,21,row.name);
    assert.ok(Number.isFinite(p?.x) && Number.isFinite(p?.y),row.name);
    assert.equal(p.down,row.name==='pointing_up',row.name);
    assert.equal(p.start,row.name==='pointing_up' && row.t===0,row.name);
  }
}
"""
subprocess.run(["node", "--input-type=module", "-e", check], input=json.dumps(rows), text=True, check=True)
print("24 real-photo frames: 6 writing, 18 hovering. 6 blank controls: no hand.")
