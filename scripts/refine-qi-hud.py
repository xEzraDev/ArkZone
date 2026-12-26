"""Build the visually thinner gauge and bar-inspired breakthrough plate.

The source frame and cavity mask are the approved derivatives of the owner's
bar.png. Preserve those sources, never stretch the decorative ends, and keep
all label text and accessibility in HTML rather than baking it into the art.
"""
from pathlib import Path
from PIL import Image
from math import exp

ROOT = Path(__file__).resolve().parents[1] / "public" / "art" / "interior"
SIZE = (1040, 260)
FRAME = "qi-frame-new.webp"
MASK = "qi-cavity-mask.webp"

def source(name):
    im = Image.open(ROOT/name).convert("RGBA")
    assert im.size == SIZE
    return im

def thin(im):
    # 4160 x 260 = 16:1. Copy both original halves and repeat only the
    # straight middle rail. Then uniformly scale the entire composite,
    # not just its height, to 3328 x 208 (fits a 4096px GPU texture limit).
    cut, width = 520, 4160
    extra = width - SIZE[0]
    out = Image.new("RGBA", (width, SIZE[1]))
    left, right = im.crop((0, 0, cut, SIZE[1])), im.crop((cut, 0, SIZE[0], SIZE[1]))
    tile = im.crop((516, 0, 524, SIZE[1]))
    assert extra % tile.width == 0
    out.paste(left, (0, 0))
    for x in range(cut, cut+extra, tile.width):
        out.paste(tile, (x, 0))
    out.paste(right, (cut+extra, 0))
    assert out.crop((0, 0, cut, SIZE[1])).tobytes()==left.tobytes()
    assert out.crop((cut+extra, 0, width, SIZE[1])).tobytes()==right.tobytes()
    return out.resize((3328, 208), Image.Resampling.LANCZOS)

def compact(im):
    # Remove only 160px of the straight center to make a compact button.
    # Both smoky silver end caps and the brass/silver borders stay intact.
    out = Image.new("RGBA", (880, SIZE[1]))
    out.paste(im.crop((0,0,440,SIZE[1])), (0,0))
    out.paste(im.crop((600,0,SIZE[0],SIZE[1])), (440,0))
    return out

def breakthrough():
    frame, mask = compact(source(FRAME)), compact(source(MASK))
    w,h=frame.size
    base=Image.new("RGBA",frame.size); data=[]
    for y in range(h):
        v=(y-72)/119
        # The supplied bar is charcoal ink with silver clouds. A subdued
        # jade-gold central reflection signals the ready breakthrough without
        # turning the original smoke ornament into a bright modern button.
        edge=exp(-((v-.10)/.18)**2)*.8 + exp(-((v-.88)/.13)**2)*.26
        for x in range(w):
            glow=exp(-((x-w*.5)/(w*.42))**2-((v-.46)/.72)**2)
            rgb=tuple(round(min(255,a+b*edge+c*glow)) for a,b,c in [(19,21,13),(29,30,13),(27,21,8)])
            data.append((*rgb,255))
    base.putdata(data);base.putalpha(mask.getchannel("A"))
    return Image.alpha_composite(base,frame)

def save(im,name):
    im.save(ROOT/name,format="WEBP",lossless=True,method=6,exact=True)
    print(name,im.size)

if __name__=="__main__":
    save(thin(source(FRAME)),"qi-frame-thin.webp")
    save(thin(source(MASK)),"qi-cavity-thin.webp")
    save(breakthrough(),"breakthrough-button-jade.webp")
