"""Render the snowy Rift from aligned replay frames. Requires FFmpeg, NumPy and OpenCV."""
import argparse
import json
import subprocess
from pathlib import Path

import cv2
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import breadth_first_order, maximum_flow

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "captures/replay-map/alignment.json"


def source_weights(width, height):
    # The stationary spectator controls occupy the bottom left of every frame.
    mask = np.zeros((height, width), np.uint8)
    mask[8:-8, 8:-8] = 1
    mask[round(.886 * height):, :round(.163 * width)] = 0
    distance = cv2.distanceTransform(mask, cv2.DIST_L2, 3)
    # Prefer the camera with the clearest central view of each patch of terrain.
    y, x = np.ogrid[-1:1:height*1j, -1:1:width*1j]
    center = np.clip(1 - .35*x*x - .35*y*y, .2, 1)
    return (distance * center).astype(np.float32)


def choose_seam(tile, view, score, old):
    # Solve a small cut around the geometric boundary. Cuts through matching
    # ground cost less than cuts through a displaced tree, turret or cliff.
    h, w = score.shape
    size = (max(2, w//9), max(2, h//9))
    small = lambda im: cv2.resize(im, size, interpolation=cv2.INTER_AREA)
    a, b = small(score), small(old)
    cost = small(cv2.absdiff(tile, view)).mean(axis=2)
    idx = np.arange(a.size, dtype=np.int32).reshape(a.shape)
    tail = np.r_[idx[:, :-1].ravel(), idx[:-1].ravel()]
    head = np.r_[idx[:, 1:].ravel(), idx[1:].ravel()]
    edge = (4 + cost.ravel()[tail] + cost.ravel()[head]).astype(np.int32)
    source, sink = a.size, a.size+1
    delta = a-b
    take = np.clip(delta, 0, 90).ravel() * .45
    keep = np.clip(-delta, 0, 90).ravel() * .45
    take[((b<1) & (a>1)).ravel()] = 2000
    keep[(a<1).ravel()] = 2000
    rows = np.r_[tail, head, np.full(a.size, source), idx.ravel()]
    cols = np.r_[head, tail, idx.ravel(), np.full(a.size, sink)]
    graph = coo_matrix((np.r_[edge,edge,take,keep].astype(np.int32), (rows,cols)),
                       shape=(a.size+2,a.size+2)).tocsr()
    residual = graph-maximum_flow(graph, source, sink).flow
    residual.eliminate_zeros()
    reached = breadth_first_order(residual, source, return_predecessors=False)
    take = np.zeros(a.size, np.uint8)
    take[reached[reached < a.size]] = 255
    blend = cv2.resize(take.reshape(a.shape), (w,h), interpolation=cv2.INTER_LINEAR)
    blend[old == 0] = 255
    blend[score <= 1] = 0
    return blend


def composite(image, weights, matrix, canvas, scores, seam=True):
    h, w = image.shape[:2]
    corners = np.float32([[[0, 0], [w, 0], [w, h], [0, h]]])
    bounds = cv2.perspectiveTransform(corners, matrix)[0]
    x, y = np.maximum(0, np.floor(bounds.min(axis=0)).astype(int))
    right, bottom = np.minimum(canvas.shape[1::-1], np.ceil(bounds.max(axis=0)).astype(int))
    if x >= right or y >= bottom:
        return
    local = np.array([[1, 0, -x], [0, 1, -y], [0, 0, 1]]) @ matrix
    size = (right-x, bottom-y)
    score = cv2.warpPerspective(weights, local, size)
    old = scores[y:bottom, x:right]
    view = canvas[y:bottom, x:right]
    update = (score > 1) & (score > old)
    if update.any():
        tile = cv2.warpPerspective(image, local, size, flags=cv2.INTER_LINEAR)
        if seam and old.any():
            blend = choose_seam(tile, view, score, old)
            cv2.copyTo(tile, np.uint8(blend == 255), view)
            soft = (blend > 0) & (blend < 255)
            factor = blend[soft, None] / 255
            view[soft] = np.rint(tile[soft]*factor + view[soft]*(1-factor))
            update = blend >= 128
        else:
            view[update] = tile[update]
        old[update] = score[update]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("recording", type=Path)
    parser.add_argument("--manifest", type=Path, default=MANIFEST)
    parser.add_argument("--output", type=Path, default=ROOT / "src/assets/captured-rift.webp")
    args = parser.parse_args()
    report = json.loads(args.manifest.read_text())
    width, height = report["canvas_size"]
    sw, sh = report["source_size"]
    frames = report["frames"]
    select = "+".join(f"eq(n\\,{f['sample']})" for f in frames)
    command = ["ffmpeg", "-v", "error", "-i", str(args.recording), "-an",
               "-vf", f"fps={report['sample_fps']},select={select}", "-fps_mode", "passthrough",
               "-f", "rawvideo", "-pix_fmt", "bgr24", "pipe:1"]
    canvas = np.zeros((height, width, 3), np.uint8)
    scores = np.zeros((height, width), np.float32)
    weights = source_weights(sw, sh)
    with subprocess.Popen(command, stdout=subprocess.PIPE) as proc:
        try:
            for frame in frames:
                raw = proc.stdout.read(sw*sh*3)
                if len(raw) != sw*sh*3:
                    raise ValueError(f"Missing replay sample {frame['sample']}")
                image = np.frombuffer(raw, np.uint8).reshape(sh, sw, 3)
                composite(image, weights, np.array(frame["source_to_canvas"]), canvas, scores)
        finally:
            proc.stdout.close()
        if proc.wait():
            raise RuntimeError("FFmpeg failed to decode the recording.")
    alpha = np.uint8(scores > 0) * 255
    del scores
    output = cv2.cvtColor(canvas, cv2.COLOR_BGR2BGRA)
    output[:, :, 3] = alpha
    if not cv2.imwrite(str(args.output), output, [cv2.IMWRITE_WEBP_QUALITY, 90]):
        raise OSError(f"Could not write {args.output}")
    print(f"Rendered {len(frames)} views at {width} x {height}.")


if __name__ == "__main__":
    main()
