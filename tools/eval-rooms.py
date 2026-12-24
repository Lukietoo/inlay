"""Build a labeled room benchmark from the ADE20K validation split.

The recognition model was trained on ADE20K's training split, so these photos
are new to it. Needs pyarrow, numpy and Pillow. Downloads about 470 MB.

    python3 tools/eval-rooms.py /tmp/rooms
    node tools/eval-recognition.mjs /tmp/rooms
"""
import hashlib
import io
import json
import sys
import urllib.request
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq
from PIL import Image, ImageDraw

URL = "https://huggingface.co/datasets/1aurent/ADE20K/resolve/main/data/validation-00000-of-00001.parquet"
GRID = 128  # Matches the segmentation grid in dist/segments.mjs.
SCENES = set(
    """living_room bedroom home_office dining_room childs_room dorm_room hotel_room parlor
    nursery waiting_room office attic youth_hostel basement playroom berth reading_room""".split()
)
# ADE20K name -> product kinds that count as a correct tag.
KINDS = {
    "sofa": "sofa", "bed": "bed", "duvet": "bed", "mattress": "bed", "bedspread": "bed", "quilt": "bed",
    "chair": "chair", "armchair": "chair", "rocking chair": "chair", "swivel chair": "office chair",
    "table": "table", "side table": "night coffee", "night table": "night", "coffee table": "coffee",
    "desk": "desk", "table lamp": "lamp", "desk lamp": "lamp", "floor lamp": "floor",
    "torchiere lamp": "floor", "pendant lamp": "pendant", "chandelier": "pendant",
    "cabinet": "cabinet dresser", "sideboard": "cabinet dresser", "television stand": "cabinet dresser",
    "tv stand": "cabinet dresser", "wardrobe": "cabinet", "dresser": "dresser cabinet",
    "chest of drawers": "dresser cabinet", "shelves": "shelf", "shelf": "shelf", "bookcase": "shelf",
    "cushion": "pillow", "pillow": "pillow", "bench": "bench", "ottoman": "ottoman stool",
    "stool": "stool ottoman", "mirror": "mirror", "vase": "vase", "flowerpot": "vase",
    "blanket": "throw", "poster": "art",
}


def kinds(obj, has_desk):
    if obj["name"].startswith("painting"):
        return ["art"]
    if obj["name"].startswith("rug"):
        return ["rug"]
    if obj["raw_name"] == "chair" and has_desk:
        return ["chair", "office"]
    return KINDS.get(obj["raw_name"], "").split()


def main(folder):
    folder.mkdir(parents=True, exist_ok=True)
    source = folder / "validation.parquet"
    if not source.exists():
        partial = folder / "validation.part"
        urllib.request.urlretrieve(URL, partial)
        partial.rename(source)
    rooms = []
    columns = ["filename", "scene", "image", "objects"]
    for batch in pq.ParquetFile(source).iter_batches(50, columns=columns):
        for row in batch.to_pylist():
            scene = row["scene"] or []
            if len(scene) < 3 or scene[2] not in SCENES or "outdoor" in scene[0]:
                continue
            image = Image.open(io.BytesIO(row["image"]["bytes"])).convert("RGB")
            w, h = image.size
            whole = [o for o in row["objects"] if o["parts"]["part_level"] == 0 and len(o["polygon"]["x"]) > 2]
            has_desk = any(o["raw_name"] == "desk" for o in whole)
            shapes = []
            for obj in whole:
                mask = Image.new("L", (GRID, GRID))
                xy = [(x * GRID / w, y * GRID / h) for x, y in zip(obj["polygon"]["x"], obj["polygon"]["y"])]
                ImageDraw.Draw(mask).polygon(xy, fill=1)
                shapes.append((np.array(mask) > 0, obj))
            # Paint large objects first so smaller ones in front stay visible.
            shapes.sort(key=lambda s: -s[0].sum())
            shapes = shapes[:250]
            owner = np.full((GRID, GRID), 255, np.uint8)
            for i, (mask, _) in enumerate(shapes):
                owner[mask] = i
            area = np.bincount(owner.ravel(), minlength=256)
            name = row["filename"].rsplit(".", 1)[0]
            image.save(folder / f"{name}.jpg", quality=95)
            owner.tofile(folder / f"{name}.gt")
            rooms.append({
                "name": name,
                # Rules are tuned on half of the rooms and scored on the rest.
                "split": "test" if int(hashlib.md5(name.encode()).hexdigest(), 16) % 2 else "dev",
                "objects": [
                    {"name": o["raw_name"], "kinds": kinds(o, has_desk), "area": int(area[i])}
                    for i, (_, o) in enumerate(shapes)
                ],
            })
    (folder / "rooms.json").write_text(json.dumps(rooms))
    print(len(rooms), "rooms saved to", folder)


if __name__ == "__main__":
    main(Path(sys.argv[1] if len(sys.argv) > 1 else "rooms"))
