"""Extend the approved Qi gauge without scaling or changing its original art."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1] / "public" / "art" / "interior"
SIZE = (1040, 260)
NEW_WIDTH = 3120  # 12:1 aspect; cap and rail height are unchanged
CUT = 520
TILE = (516, 0, 524, 260)

def extend(source, destination):
    original = Image.open(ROOT/source).convert("RGBA")
    assert original.size == SIZE
    result = Image.new("RGBA", (NEW_WIDTH, SIZE[1]))
    # Preserve both original halves exactly. Repeat only the narrow, straight
    # middle rail strip, never resize the decorative ends or the rail thickness.
    result.paste(original.crop((0, 0, CUT, SIZE[1])), (0, 0))
    extra = NEW_WIDTH - SIZE[0]
    middle = original.crop(TILE)
    assert extra % middle.width == 0
    for x in range(CUT, CUT+extra, middle.width):
        result.paste(middle, (x, 0))
    result.paste(original.crop((CUT, 0, SIZE[0], SIZE[1])), (CUT+extra, 0))
    result.save(ROOT/destination, format="WEBP", lossless=True, exact=True, method=6)
    check = Image.open(ROOT/destination).convert("RGBA")
    assert check.crop((0, 0, CUT, SIZE[1])).tobytes() == original.crop((0, 0, CUT, SIZE[1])).tobytes()
    assert check.crop((CUT+extra, 0, NEW_WIDTH, SIZE[1])).tobytes() == original.crop((CUT, 0, SIZE[0], SIZE[1])).tobytes()
    print(destination, check.size)

if __name__ == "__main__":
    extend("qi-frame-new.webp", "qi-frame-long.webp")
    extend("qi-cavity-mask.webp", "qi-cavity-long.webp")
