"""Build the two local skyline textures from Poly Haven's CC0 Alps Field JPG.

Usage: python tools/assets/prepare-valley.py path/to/alps_field.jpg
Requires Pillow, NumPy and OpenCV. Coordinates below refer to a 1600 × 800
preview. The surveyed points constrain the colour-edge search through snow,
thin clouds and the wooded cols without drawing the final silhouette by hand.
"""

import argparse
import hashlib
from pathlib import Path

import cv2
import numpy as np
from PIL import Image


CREST = [
    (0,301),(80,305),(116,310),(147,323),(191,341),(205,337),(244,340),
    (285,349),(329,351),(400,365),(440,381),(462,375),(488,365),(531,355),
    (558,346),(582,315),(593,308),(611,305),(650,295),(704,285),(754,289),
    (802,297),(833,289),(886,278),(923,277),(948,284),(978,282),(1002,297),
    (1050,319),(1100,332),(1140,353),(1173,357),(1193,365),(1228,354),
    (1253,357),(1264,365),(1286,350),(1308,341),(1355,336),(1410,325),
    (1450,319),(1500,312),(1546,300),(1600,301),
]


def skyline(photo):
    width = photo.shape[1]
    scale = width / 1600
    anchors = np.array(CREST) * scale
    guide = np.interp(np.arange(width), anchors[:, 0], anchors[:, 1])
    # The original high-frequency edge supplies individual rocks and tree tips.
    band = np.asarray(photo[round(252*scale):round(399*scale)], dtype=np.float32) / 255
    lab = cv2.cvtColor(cv2.GaussianBlur(band, (0, 0), .72), cv2.COLOR_RGB2Lab)
    jump = np.linalg.norm(lab[2:] - lab[:-2], axis=2)
    y = np.arange(jump.shape[0])[:, None] + round(252*scale) + 1
    distance = np.abs(y - guide)
    # Follow a continuous path. Penalise a turn toward a parallel cloud line.
    score = np.log1p(jump * .35) - .058 * distance / scale
    score[distance > 8 * scale] = -1e4
    prev = score[:, 0].copy()
    trace = np.empty(score.shape, dtype=np.int8)
    shifts = np.arange(-3, 4)
    for x in range(1, width):
        padded = np.pad(prev, 3, constant_values=-1e5)
        options = np.stack([padded[3+d:3+d+len(prev)] - .22*abs(d) for d in shifts])
        best = np.argmax(options, axis=0)
        trace[:, x] = shifts[best]
        prev = np.max(options, axis=0) + score[:, x]
    contour = np.empty(width, dtype=np.int32)
    contour[-1] = prev.argmax()
    for x in range(width-1, 0, -1):
        contour[x-1] = contour[x] + trace[contour[x], x]
    return contour + round(252*scale) + 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('--out', type=Path, default=Path('public/field-guide'))
    args = parser.parse_args()
    if hashlib.md5(args.source.read_bytes()).hexdigest() != '6693084c7fd3831ba3c183314fbb6ade':
        raise ValueError('Expected the published 8192 × 4096 Alps Field tonemapped JPEG')
    photo = np.asarray(Image.open(args.source).convert('RGB'))
    height, width = photo.shape[:2]
    crest = skyline(photo)
    top, bottom = round(height*.32), round(height*.55)
    ys = np.arange(top, bottom)[:, None]
    # Extend the land colour through the edge so filtered texels cannot pick up blue sky.
    rgb = photo[np.maximum(ys, crest + 2), np.arange(width)]
    alpha = np.clip((ys - crest - .25) * .67 + .5, 0., 1.)
    rgba = np.dstack([rgb, (alpha * 255 + .5).astype(np.uint8)])
    master = Image.fromarray(rgba)
    args.out.mkdir(parents=True, exist_ok=True)
    for name, size, quality in [('valley-preview', 2048, 82), ('valley-ridgeline', width, 88)]:
        tile = master if size == width else master.resize((size, round(master.height*size/width)), Image.Resampling.LANCZOS)
        path = args.out / (name + '.webp')
        tile.save(path, quality=quality, method=6, exact=True)
        print(path, tile.size, path.stat().st_size)


if __name__ == '__main__':
    main()
