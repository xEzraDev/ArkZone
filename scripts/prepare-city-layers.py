"""Decompose the owner-approved flattened ink-wash city into registered depth planes.

All art samples are from the existing approved city and paper backing. The
manual mattes keep architecture and near foliage together; alpha reconstruction
removes the original silhouette from the paper without painting a replacement.
Run with Pillow, NumPy, OpenCV and SciPy from the project root.
"""
from pathlib import Path
import hashlib
import json
import numpy as np
import cv2
from scipy.interpolate import RBFInterpolator
from PIL import Image,ImageDraw,ImageFilter

ROOT=Path(__file__).resolve().parents[1]
ART=ROOT/'public/art/abode';QA=ROOT/'art/test/qa-layer-rig';QA.mkdir(parents=True,exist_ok=True)
W,H,S=1536,658,2
PAD=144
DECK=(965,250,1151,392)
src_img=Image.open(ART/'city.jpg').convert('RGB')
assert src_img.size==(W*S,H*S)
source=np.asarray(src_img,dtype=np.float32)/255
logical=np.asarray(src_img.resize((W,H),Image.Resampling.LANCZOS),dtype=np.float32)/255
# Samples are only in open paper/mist, never in a roof or rock. A low-order
# interpolant reconstructs the blank parchment behind the extracted shapes.
samples=[(2,2),(100,4),(200,4),(300,5),(400,4),(500,4),(600,3),(830,3),(1000,3),(1100,3),(1200,3),(1300,3),(1450,2),(1533,3),
 (14,65),(95,65),(118,37),(280,56),(340,70),(395,50),(411,126),(565,37),(600,66),(593,132),(597,182),(552,143),
 (350,125),(358,169),(355,213),(370,286),(409,297),(438,290),(440,417),(483,426),(506,449),(527,420),
 (955,206),(977,211),(988,265),(938,274),(915,284),(975,339),(960,383),(1015,384),(1155,217),(1169,317),(1162,365),(1143,408),(1416,422),
 (475,615),(510,635),(600,630),(700,622),(800,626),(900,620),(1000,631),(1100,630),(1160,639),(10,646),(80,650),(111,641),(1515,646)]
pts=np.array(samples,dtype=float);colors=[]
for x,y in samples:
 patch=logical[max(y-4,0):min(y+5,H),max(x-4,0):min(x+5,W)];colors.append(np.median(patch,axis=(0,1)))
# Low-frequency paper only. Subtle high frequency grain is taken from the
# existing approved mist backplate, not a new generated landscape.
rbf=RBFInterpolator(pts/np.array([W,H]),np.array(colors),kernel='thin_plate_spline',smoothing=.012)
xx,yy=np.meshgrid(np.linspace(0,1,193),np.linspace(0,1,84))
low=rbf(np.stack([xx.ravel(),yy.ravel()],axis=-1)).reshape(84,193,3)
low=np.clip(low,.72,.97).astype(np.float32)
paper=cv2.resize(low,(W*S,H*S),interpolation=cv2.INTER_CUBIC)
far=np.asarray(Image.open(ART/'far-match.webp').convert('RGB').resize((W*S,H*S),Image.Resampling.LANCZOS),dtype=np.float32)/255
paper=np.clip(paper*.78+far*.22+np.clip(far-cv2.GaussianBlur(far,(0,0),2),-.008,.008)*.45,.70,.98)
# Depth paths follow visible island groups; transitions are in mist or sky.
# The central city's foreground-facing roofs and Abode platform remain in the
# middle plane. The near edge rock folds have overscan, not stretched art.
distant_paths=[
 # Detached upper shrine and the lower floating pavilion, separated from
 # the neighboring city and rock pillars by actual open paper. The pale
 # distant ridges are in the independently moving far backing below.
 [(433,4),(560,4),(560,118),(440,121)],
 [(356,139),(472,139),(473,188),(470,211),(457,251),(441,281),(359,279)]
]
near_paths=[
 # Move each full connected framing mountain assembly intact. The rest of
 # the original painting (central mountains, city and Abode island) remains
 # the registered middle plane. No divided roofs, trees, or rock faces.
 [(-30,-30),(349,-30),(352,132),(353,214),(362,267),(337,281),(353,281),(379,290),(401,311),(423,329),(444,348),(444,395),(423,417),(440,440),(458,463),(474,501),(474,570),(454,608),(430,686),(-30,686)],
 [(1106,-30),(1560,-30),(1560,686),(1106,686),(1107,535),(1124,490),(1138,452),(1156,435),(1166,419),(1170,393),(1154,378),(1146,354),(1142,327),(1139,300),(1138,277),(1140,239),(1170,226),(1177,185),(1177,151),(1162,123),(1155,105),(1106,105)]
]
def mask(paths,blur):
 m=Image.new('L',(W*S,H*S));d=ImageDraw.Draw(m)
 for path in paths:d.polygon([(round(x*S),round(y*S)) for x,y in path],fill=255)
 return np.asarray(m.filter(ImageFilter.GaussianBlur(blur*S)),dtype=np.float32)/255
# Isolate the complete interactive floating deck, including its real posts,
# flag, rim and neighboring rocks, so near terrain cannot obscure its entrance.
deck=mask([
 [(1006,297),(1011,292),(1025,289),(1048,288),(1089,288),(1109,290),(1118,296),(1121,301),(1119,313),(1114,317),(1108,335),(1102,344),(1094,353),(1088,351),(1081,343),(1076,355),(1072,365),(1067,375),(1061,385),(1055,378),(1048,361),(1042,345),(1038,354),(1032,356),(1025,344),(1020,336),(1013,326),(1009,314),(1006,310)],
 [(1011,278),(1023,276),(1025,284),(1023,300),(1011,300)],
 [(1101,279),(1115,278),(1116,300),(1101,300)],
 [(1094,258),(1104,261),(1122,271),(1121,278),(1107,273),(1102,278),(1102,294),(1094,294)],
 [(974,315),(986,316),(992,311),(999,306),(1008,308),(1010,318),(1002,325),(991,329),(980,326),(975,322)],
 [(1001,325),(1023,325),(1025,341),(1002,338),(995,331)],
 [(1117,300),(1124,301),(1129,306),(1134,313),(1131,322),(1126,321),(1122,316),(1115,312)]
],1.6)
near=mask(near_paths,6)*(1-deck);distant=mask(distant_paths,1.8)*(1-near-deck);middle=np.maximum(0,1-near-distant-deck)
# Color-unmixing: source = foreground*A + blank paper*(1-A). Minimum alpha
# guarantees valid RGB when unmixing. Dark contours and enclosed surfaces
# get solid coverage so a moving celestial body cannot shine through them.
diff=source-paper
minimum=np.max(np.where(diff<0,-diff/np.maximum(paper,.01),diff/np.maximum(1-paper,.01)),axis=-1)
contrast=np.max(np.abs(diff),axis=-1)
# Discard imperceptible paper residuals rather than making a ghost opaque sky.
minimum=np.where(contrast>2/255,minimum,0)
small=cv2.resize((contrast>.075).astype(np.uint8),(W,H),interpolation=cv2.INTER_AREA)
solid=cv2.morphologyEx(small,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(15,15)))
# Fill true enclosed shapes (opaque roofs, cliffs, deck and white waterfalls).
contours,hierarchy=cv2.findContours(solid,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_SIMPLE)
closed=solid.copy()
if hierarchy is not None:
 for cnt,entry in zip(contours,hierarchy[0]):
  # Fill only small enclosed surfaces, never a large open-paper valley
  # bounded by several connecting silhouettes.
  if entry[3]>=0 and cv2.contourArea(cnt)<1800:cv2.drawContours(closed,[cnt],0,1,cv2.FILLED)
solid=cv2.resize(cv2.GaussianBlur(closed.astype(np.float32),(0,0),1.5),(W*S,H*S),interpolation=cv2.INTER_LINEAR)
gate=np.clip((contrast-5/255)/(12/255),0,1);gate=gate*gate*(3-2*gate)
alpha=np.clip(np.maximum(minimum*2.4*gate,solid*.97),0,1)
# Quantize upwards to preserve source colors. Residual alpha of clean sky
# stays low, allowing celestial sprites and glow to be seen behind terrain.
alpha=np.ceil(alpha*255)/255
foreground=np.clip((source-paper*(1-alpha[...,None]))/np.maximum(alpha[...,None],1/255),0,1)
# Composite contributions partition the original pigment exactly at the
# neutral camera. Feathered transitions assign continuous source coverage
# rather than painting overlapping copies of the same source into the sky.
ap=alpha*deck
an=np.divide(alpha*near,1-ap,out=np.zeros_like(alpha),where=(1-ap)>1e-6)
remaining=(1-ap)*(1-an)
am=np.divide(alpha*middle,remaining,out=np.zeros_like(alpha),where=remaining>1e-6)
remaining*=1-am
ad=np.divide(alpha*distant,remaining,out=np.zeros_like(alpha),where=remaining>1e-6)

def to_image(rgb,a=None):
 data=rgb if a is None else np.concatenate([rgb,a[...,None]],-1)
 return Image.fromarray(np.uint8(np.clip(np.rint(data*255),0,255)))
def rgba(a):return to_image(foreground,np.clip(a,0,1))
base=to_image(paper);dist=rgba(ad);mid=rgba(am);fg=rgba(an);deck_art=rgba(ap).crop(tuple(v*S for v in DECK))
# Transparent overscan preserves native logical registration. Geometry keeps
# the original clipped outer edge beyond the viewport rather than inventing
# mirrored mountains or stretching the source to cover an uncovered strip.
near_padded=Image.fromarray(np.pad(np.array(fg),((0,0),(PAD*S,PAD*S),(0,0)),mode='constant'))
planes={'city-sky.webp':(base,(1536,658)), 'city-distant.webp':(dist,(2304,987)), 'city-middle.webp':(mid,(3072,1316)), 'city-near.webp':(near_padded,((W+2*PAD)*3//2,H*3//2)), 'city-deck.webp':(deck_art,deck_art.size)}
for name,(im,size) in planes.items():
 if im.size!=size:im=im.resize(size,Image.Resampling.LANCZOS)
 # Lossless masks, moderate image quality only for RGB ink/paper to keep the
 # decoded and compressed footprint reasonable on iOS. WebP alpha is exact.
 im.save(ART/name,'WEBP',quality=89,method=4,alpha_quality=100)
# Compare a neutral image-space composite against the untouched source, and
# build phone/desktop preview strips at the real pan limits.
base=Image.open(ART/'city-sky.webp').convert('RGBA').resize((W,H),Image.Resampling.LANCZOS)
dist=Image.open(ART/'city-distant.webp').convert('RGBA').resize((W,H),Image.Resampling.LANCZOS)
mid=Image.open(ART/'city-middle.webp').convert('RGBA').resize((W,H),Image.Resampling.LANCZOS)
fg=Image.open(ART/'city-near.webp').convert('RGBA').resize((W+2*PAD,H),Image.Resampling.LANCZOS)
deck_art=Image.open(ART/'city-deck.webp').convert('RGBA').resize((DECK[2]-DECK[0],DECK[3]-DECK[1]),Image.Resampling.LANCZOS)
neutral=base.copy();neutral.alpha_composite(dist);neutral.alpha_composite(mid);neutral.alpha_composite(fg,(-PAD,0));neutral.alpha_composite(deck_art,DECK[:2]);neutral.save(QA/'neutral.png')
for n,im in [('sky',base),('distant',dist),('middle',mid),('near',fg),('deck',deck_art)]:im.save(QA/(n+'.png'))
a=np.asarray(neutral.convert('RGB'),dtype=float);b=logical*255
print('Neutral mean absolute RGB error', round(np.mean(np.abs(a-b)),3),'correlation', round(np.corrcoef(a.ravel(),b.ravel())[0,1],5))
for label,vw in [('phone',350),('desktop',1250)]:
 reach=(W-vw)/2
 for position,p in [('left',-reach),('center',0),('right',reach)]:
  canvas=Image.new('RGBA',(vw,H),(232,228,215,255));origin=(vw-W)/2
  for im,factor,pad in [(base,.23,0),(dist,.78,0),(mid,1,0),(fg,1.14,PAD)]:
   x=origin-p*factor
   if pad:x=min(0,max(vw-W,x))
   canvas.alpha_composite(im,(round(x-pad),0))
  canvas.alpha_composite(deck_art,(round(origin-p+DECK[0]),DECK[1]));canvas.save(QA/(label+'-'+position+'.png'))
manifest={name:{'size':Image.open(ART/name).size,'bytes':(ART/name).stat().st_size,'sha256':hashlib.sha256((ART/name).read_bytes()).hexdigest()} for name in planes}
(QA/'layers.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf8');print(json.dumps(manifest,indent=2))
