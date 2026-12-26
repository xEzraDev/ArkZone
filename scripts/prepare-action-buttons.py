"""Prepare the owner's approved original action plaques for web delivery.

Only a proportional downsample and lossless RGBA export are applied. The
full transparent 3:1 canvas, painted ornaments, and neutral text field stay
intact; labels remain native HTML. The owner's source PNGs are private.
"""
import argparse
import hashlib
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE_SIZE = (2172, 724)
RELEASE_SIZE = (768, 256)
SOURCES = {
    "ArkZone-Cultivate.png": (
        "819206446117fc1b279768cc2f7c1e5e1c20b36d215e2b1823236634d8689889",
        "cultivate-button-ink.webp",
    ),
    "ArkZone-Breakthrough.png": (
        "cbb6ce7c6d38cee5d2d3c5c6bae0b55076d98b79b7224dd437a3a88e64ef0e12",
        "breakthrough-button-ink.webp",
    ),
}


def prepare(source_dir, destination):
    assert SOURCE_SIZE[0] * RELEASE_SIZE[1] == SOURCE_SIZE[1] * RELEASE_SIZE[0]
    destination.mkdir(parents=True, exist_ok=True)
    for name, (sha, output) in SOURCES.items():
        source = source_dir / name
        assert hashlib.sha256(source.read_bytes()).hexdigest() == sha, source
        with Image.open(source) as original:
            assert original.mode == "RGBA" and original.size == SOURCE_SIZE
            image = original.resize(RELEASE_SIZE, Image.Resampling.LANCZOS)
        result = destination / output
        image.save(result, format="WEBP", lossless=True, method=6, exact=True)
        with Image.open(result) as check:
            assert check.mode == "RGBA" and check.size == RELEASE_SIZE
            assert check.tobytes() == image.tobytes(), "Lossless export altered pixels"
            alpha = check.getchannel("A")
            assert alpha.getextrema() == (0, 255)
            assert all(alpha.getpixel(p) <= 3 for p in ((0,0),(767,0),(0,255),(767,255)))
            assert alpha.getpixel((384,128)) >= 250
        print(output, result.stat().st_size, hashlib.sha256(result.read_bytes()).hexdigest())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source_dir", type=Path,
                        help="Private directory containing the two original PNGs")
    parser.add_argument("--destination", type=Path,
                        default=ROOT / "public" / "art" / "interior")
    args = parser.parse_args()
    prepare(args.source_dir, args.destination)
