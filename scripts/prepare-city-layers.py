"""Native-pixel, one-owner artwork decomposition of the approved ArkZone city.

The flattened source is immutable. Draw semantic ownership contours around
complete connected structures, not soft depth crossfades. Only actual pigment
gets moving alpha; the original blank paper remains on an opaque backing.
Native lossless cropped WebP planes retain exact source coordinates and quality.
Run locally with Pillow, NumPy, OpenCV and SciPy; no network or generated art.
"""
from pathlib import Path
import hashlib,json
import numpy as np
import cv2
from scipy.interpolate import RBFInterpolator
from PIL import Image,ImageDraw

ROOT=Path(__file__).resolve().parents[1]
ART=ROOT/'public/art/abode';QA=ROOT/'art/test/qa-rig-repair';QA.mkdir(parents=True,exist_ok=True)
W,H,S=1536,658,2
FULL=(0,0,W,H);DISTANT=(345,0,585,300);WEST=(0,0,490,H);EAST=(810,0,W,H);DECK=(965,250,1151,392)
source_img=Image.open(ART/'city.jpg').convert('RGB');assert source_img.size==(W*S,H*S)
source=np.array(source_img,dtype=np.uint8)
logical=np.asarray(source_img.resize((W,H),Image.Resampling.LANCZOS),dtype=np.float32)/255

# Only open paper samples. Avoid the known former source samples in the
# eastern cliff face (1169,317) and west near rock (10,646). Reject local
# edge/ink texture automatically; retain quiet vignette near the border.
samples=[(2,2),(100,4),(200,4),(300,5),(400,4),(500,4),(600,3),(830,3),(1000,3),(1100,3),(1200,3),(1300,3),(1450,2),(1533,3),
 (14,65),(95,65),(118,37),(280,56),(340,70),(395,50),(411,126),(565,37),(600,66),(593,132),(597,182),(552,143),
 (350,125),(358,169),(355,213),(409,297),(438,290),(440,417),(483,426),(506,449),(527,420),
 (955,206),(977,211),(988,265),(938,274),(915,284),(975,339),(960,383),(1015,384),(1143,408),(1155,217),
 (475,615),(510,635),(600,630),(700,622),(800,626),(900,620),(1000,631),(1100,630),(1160,639),(80,650),(111,641),(1515,646)]
pts=[];colors=[]
for x,y in samples:
 patch=logical[max(y-4,0):min(y+5,H),max(x-4,0):min(x+5,W)]
 c=np.median(patch,axis=(0,1));v=patch.mean(axis=2)
 if (c.mean()>.815 or y<8) and (np.percentile(v,90)-np.percentile(v,10))<.045:pts.append((x/W,y/H));colors.append(c)
assert len(pts)>25
rbf=RBFInterpolator(np.array(pts),np.array(colors),kernel='thin_plate_spline',smoothing=.008)
xx,yy=np.meshgrid(np.linspace(0,1,193),np.linspace(0,1,84))
paper=cv2.resize(np.clip(rbf(np.stack([xx.ravel(),yy.ravel()],axis=-1)).reshape(84,193,3),.72,.98).astype(np.float32),(W,H),interpolation=cv2.INTER_CUBIC)

# One *semantic* owner per coordinate. Each outer path routes through open
# paper or soft mist. The actual alpha is independently estimated from the
# source ink; these paths never become colored rectangles in the output.
# In particular the audited eastern branch/boulder belongs to its central
# vertical pillar; the nearby separate pine is kept with the eastern island.
near_west=[(-20,-20),(350,-20),(350,135),(350,220),(368,242),(375,271),(413,281),(426,317),(445,338),(456,398),(432,420),(453,443),(474,492),(480,573),(451,625),(441,685),(-20,685)]
near_east=[(828,-20),(1560,-20),(1560,686),(1092,686),(1092,550),(1133,536),(1126,526),(1128,522),(1132,513),(1134,505),(1145,485),(1157,471),(1172,456),(1175,448),(1177,426),(1173,400),(1155,380),(1138,356),(1117,346),(1116,323),(1133,319),(1142,304),(1149,283),(1144,256),(1114,241),(1061,242),(1005,242),(970,258),(923,285),(875,286),(853,278),(843,262),(841,243),(842,225),(841,207),(839,191),(835,174),(828,167),(817,147),(817,122),(823,112),(826,100),(828,70)]
# Upper eastern temple, pines, and pale ridge intersect in the painting;
# keep that entire connected assembly on nearEast rather than split a dark
# branch across the ridge. A one-pixel source ownership label is decisive.
distant_paths=[
 [(432,2),(565,2),(565,125),(432,125)],
 [(355,139),(472,139),(473,185),(473,194),(473,214),(464,228),(456,237),(445,256),(432,261),(427,274),(413,279),(398,266),(388,247),(376,230),(365,216),(357,204),(354,190)]
]
# Exact complete silhouette groups; the deck mask includes the rim, original
# left/right posts and flag, and the distinct immediately neighboring debris.
deck_paths=[
 [(1005,295),(1011,289),(1027,285),(1048,286),(1089,285),(1111,288),(1120,295),(1123,302),(1121,316),(1117,320),(1110,337),(1105,347),(1094,356),(1087,355),(1081,346),(1078,355),(1073,367),(1069,379),(1061,388),(1053,380),(1046,362),(1045,349),(1045,362),(1028,363),(1023,348),(1017,337),(1010,327),(1006,316),(1003,310)],
 [(1009,277),(1025,274),(1028,284),(1026,301),(1009,301)],[(1099,277),(1116,276),(1119,301),(1098,301)],
 [(1092,255),(1105,259),(1125,270),(1123,279),(1107,275),(1103,280),(1103,295),(1092,295)],
 [(972,310),(986,313),(991,308),(999,303),(1011,306),(1012,319),(1005,328),(990,332),(977,330),(973,325)],
 [(994,323),(1025,322),(1026,342),(1000,341)],[(1115,296),(1127,299),(1132,305),(1136,314),(1133,324),(1125,324),(1120,317),(1112,314)]
]
# Clear the special audited source shapes independently of polygon rounding.
# The lower mid-pillar contour stays mid until the true pine tip begins in
# the paper gap. Far-side pebbles touching the pale ridge move with nearEast.
mid_overrides=[
 # Preserve the entire narrow central rock/tree contour and city roof tips;
 # the near high-cliff group begins in the open wash to their right.
 [(795,105),(819,106),(824,113),(828,119),(842,119),(849,125),(851,133),(846,139),(840,143),(836,151),(833,170),(831,177),(810,179),(795,167)],
 [(812,240),(839,243),(848,248),(856,254),(864,261),(869,272),(879,279),(884,292),(813,293)],
 [(1118,404),(1171,404),(1174,450),(1157,463),(1123,464),(1107,458),(1100,445)],
 [(1096,466),(1112,466),(1122,498),(1131,504),(1133,512),(1119,515),(1125,522),(1125,531),(1129,542),(1123,549),(1096,549)]]
west_overrides=[[(350,242),(369,240),(375,264),(355,270)],[(350,286),(414,280),(423,322),(400,340),(355,338)]]
east_overrides=[[(1117,319),(1154,316),(1158,349),(1120,347)],[(1120,514),(1135,513),(1150,517),(1136,521),(1123,521)]]

# Bright falls inside a rock face are actual structure, not sky. Preserve the
# white cascade surfaces as solid source pigment; mist at their outer ends
# may still taper out naturally. Coordinates are the existing waterfall tracks.
highlight_protect_paths=[
 [(74,397),(145,397),(151,518),(75,528)],[(275,528),(377,529),(380,658),(273,658)],
 [(757,37),(810,38),(815,181),(754,184)],[(867,8),(910,8),(912,182),(864,185)],
 [(1257,197),(1320,197),(1315,422),(1254,425)],[(1385,250),(1442,250),(1441,435),(1378,436)],
 [(1055,176),(1138,176),(1158,192),(1158,220),(1050,225)]
]
waterfall_paths=[
 [(87,411),(99,414),(107,431),(119,448),(126,470),(126,493),(118,485),(111,463),(100,445),(92,428)],
 [(302,547),(318,547),(329,558),(340,580),(348,609),(351,651),(344,664),(333,664),(330,625),(323,594),(311,572)],
 [(781,64),(786,70),(796,99),(802,125),(806,155),(799,160),(793,130),(787,102),(778,80)],
 [(882,25),(894,22),(894,54),(893,84),(888,126),(881,159),(876,158),(881,117),(884,79)],
 [(1285,205),(1294,207),(1284,243),(1279,278),(1278,328),(1283,385),(1271,380),(1267,329),(1270,272),(1278,228)],
 [(1414,265),(1426,265),(1419,292),(1415,323),(1413,365),(1411,397),(1402,395),(1405,357),(1408,316),(1410,288)]
]
# Measured soft source-wash areas, not new depth ownership. These envelopes
# taper across the low-contrast base of the actual cliffs/foundation; only
# low-texture pale fog pixels within them may lose excess solid opacity.
haze_paths=[
 [(-20,213),(139,211),(225,213),(309,219),(371,240),(420,285),(409,309),(270,301),(137,279),(-20,277)],
 [(608,138),(643,133),(697,137),(748,145),(806,150),(836,167),(840,204),(772,208),(715,187),(655,189),(618,211)],
 [(816,122),(859,133),(900,139),(944,134),(988,145),(1045,162),(1069,201),(1060,244),(994,238),(924,228),(866,212),(825,188)],
 [(1086,254),(1150,255),(1201,277),(1222,326),(1217,384),(1178,395),(1127,377),(1096,340)],
 [(494,470),(600,496),(717,494),(844,491),(968,479),(1044,514),(1031,580),(941,605),(821,583),(697,596),(588,583),(520,556)]
]
# Broad support contours cover *all* visible ink clusters, with clear air at
# the outside. They are not opaque masks. Actual color-dependent matte support
# follows local pigment and preserves mist/blank paper on the backplate.
# Native source detail outside the moving support is kept exactly in the
# backing, never deleted or fabricated. These broad paths also prevent sky
# vignette from being misclassified as a great colored foreground rectangle.
support_paths=[
 [(-20,70),(65,73),(119,112),(163,94),(183,70),(239,76),(257,124),(278,146),(306,149),(334,185),(352,207),(374,241),(429,281),(461,337),(462,402),(484,470),(490,548),(470,628),(454,686),(-20,686)],
 [(606,-16),(838,-16),(849,40),(833,100),(856,135),(847,171),(838,209),(861,241),(879,270),(932,303),(969,355),(1022,434),(1021,506),(980,566),(870,589),(610,591),(528,555),(505,506),(522,432),(544,352),(572,269),(598,203)],
 [(824,-16),(929,-16),(933,98),(943,143),(935,159),(927,182),(922,268),(834,283),(824,229),(813,158)],
 [(902,21),(1014,20),(1015,110),(1004,153),(954,175),(905,168)],
 [(971,47),(1130,47),(1130,22),(1193,19),(1218,22),(1297,61),(1334,95),(1384,99),(1411,132),(1459,25),(1539,18),(1560,18),(1560,686),(1085,686),(1087,538),(1104,485),(1129,447),(1140,382),(1117,356),(1107,324),(1132,295),(1140,248),(1062,247),(995,245),(969,207)],
 [(966,252),(1129,247),(1140,284),(1144,361),(1110,389),(1069,397),(1011,369),(968,332)],
 [(1029,369),(1120,368),(1132,394),(1174,397),(1180,454),(1151,481),(1128,511),(1129,551),(1116,567),(1034,551),(1010,499),(980,482),(972,456),(986,416)],
 [(462,172),(551,170),(566,193),(566,245),(581,261),(587,309),(559,336),(556,402),(540,446),(480,444),(460,414),(453,339),(453,245)],
 [(443,326),(478,327),(486,360),(451,367)],[(391,336),(435,340),(438,394),(394,413)],[(572,205),(617,205),(625,250),(599,286),(570,274)],
 [(744,179),(762,180),(768,207),(746,218)],[(909,274),(959,271),(970,337),(921,358)],[(962,466),(1014,461),(1032,517),(969,531)],
]+distant_paths+deck_paths+west_overrides+east_overrides

def mask(paths,scale=S):
 m=Image.new('1',(W*scale,H*scale));draw=ImageDraw.Draw(m)
 for path in paths:draw.polygon([(round(x*scale),round(y*scale)) for x,y in path],fill=1)
 return np.asarray(m,dtype=bool)

owner=np.full((H*S,W*S),2,dtype=np.uint8) # 1 distant, 2 middle, 3 west, 4 east, 5 deck
owner[mask([near_west])]=3;owner[mask([near_east])]=4
owner[mask(west_overrides)]=3;owner[mask(mid_overrides)]=2;owner[mask(east_overrides)]=4
owner[mask(distant_paths)]=1;owner[mask(deck_paths)]=5
# Assert each cropped plane covers every selected pixel, regardless of alpha.
crops={1:DISTANT,2:FULL,3:WEST,4:EAST,5:DECK}
for key,box in crops.items():
 yy0,yy1=box[1]*S,box[3]*S;xx0,xx1=box[0]*S,box[2]*S
 assert np.count_nonzero(owner==key)==np.count_nonzero(owner[yy0:yy1,xx0:xx1]==key),(key,box)

# Local source-aware matte. Strong continuous dark strokes & small enclosed
# surfaces get a solid core; soft real ink washes retain fractional pigment.
# Use the clean source samples to infer background, not the source RGB across
# an arbitrary ownership blur, and never make a light exterior halo opaque.
region=mask(support_paths,1)
dark=np.max(paper-logical,axis=2)
# Preserve every strong source contour, including dark detached specks outside
# the broad hand-authored support. Only pale wash classification uses region.
strong=((dark>.075)&region)|((dark>.10)&(logical.mean(axis=2)<.79))
kernel=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(5,5))
core=cv2.morphologyEx(strong.astype(np.uint8),cv2.MORPH_CLOSE,kernel)
contours,hierarchy=cv2.findContours(core,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_SIMPLE)
filled=core.copy()
if hierarchy is not None:
 for cnt,entry in zip(contours,hierarchy[0]):
  if entry[3]>=0:
   bx,by,bw,bh=cv2.boundingRect(cnt);cx=bx+bw/2;cy=by+bh/2
   small_structure=(DISTANT[0]<=cx<DISTANT[2] and cy<DISTANT[3]) or (DECK[0]<=cx<DECK[2] and DECK[1]<=cy<DECK[3])
   if cv2.contourArea(cnt)<(65 if small_structure else 2200):cv2.drawContours(filled,[cnt],0,1,cv2.FILLED)
filled=(filled.astype(bool)|mask(waterfall_paths,1)).astype(np.uint8)
# Thin strokes/faded genuine ink need not be forced opaque. Retain them when
# inside the authored broad silhouette and near contrast even in narrow gaps.
weak=((dark>.020)&region)|filled.astype(bool)|strong
# The geometric support has a narrow antialiased boundary for pigment only.
# Exclude all observed ink from the samples used to reconstruct revealed sky.
removed=cv2.dilate(weak.astype(np.uint8),cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(15,15))).astype(bool)
valid=(~removed).astype(np.float32)
# Normalized source-paper convolution: extrapolate nearby real paper, at
# progressively larger support only when closer samples are unavailable.
# Far plate fallback is only low-frequency source-interpolated clean paper.
clean=paper.copy()
weighted=logical*valid[...,None]
def smooth01(x):
 t=np.clip(x,0,1);return t*t*(3-2*t)
# Smooth, confidence-weighted multiscale blending rather than discontinuous
# switches between blur scales. This keeps reconstructed paper continuous
# at an extracted shape's edge and eliminates ghost outlines in revealed sky.
for sigma in (155,72,32,16):
 weight=cv2.GaussianBlur(valid,(0,0),sigma)
 color=cv2.GaussianBlur(weighted,(0,0),sigma)/np.maximum(weight[...,None],1e-5)
 blend=smooth01((weight-.025)/.42)[...,None]
 clean=clean*(1-blend)+color*blend
# Actual opaque pigment is un-mixed against reconstructed clean paper. Keep
# source-exact paper at all non-ink coordinates, and only replace what moves.
# Use native pixel resolutions; no resampling of actual source pigment itself.
# Clean paper must not retain the JPEG's pale contour-shaped rim when the
# opaque ink moves away. Reconstruct the entire ink+rim region from quiet
# background samples, with a broad smooth transition outside it. Exact source
# pixels in untouched open sky are retained. The thin old paper halo itself
# is not painted onto any depth texture: only genuinely visible ink moves.
soft_region=cv2.resize((region|strong).astype(np.float32),(W*S,H*S),interpolation=cv2.INTER_LINEAR)
replace_log=cv2.GaussianBlur(cv2.dilate(removed.astype(np.uint8),cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(23,23))).astype(np.float32),(0,0),5.0)
replace=cv2.resize(replace_log,(W*S,H*S),interpolation=cv2.INTER_LINEAR)
clean_native=np.uint8(np.clip(np.rint(cv2.resize(clean,(W*S,H*S),interpolation=cv2.INTER_CUBIC)*255),0,255))
src=source.astype(np.int16);estimate=clean_native.astype(np.int16)
native_dark=np.max(estimate-src,axis=-1)
replace=np.maximum(replace,smooth01((native_dark-12)/22)*(soft_region>.05))
# Genuine white/light surfaces are preserved on their own silhouette. The
# source's old exterior paper rim is not a moving bright pigment; retaining
# it would print a second outline against the moving night sky.
distance=cv2.distanceTransform(filled,cv2.DIST_L2,5)
core_native=cv2.resize(np.clip((distance-.7)/1.1,0,1).astype(np.float32),(W*S,H*S),interpolation=cv2.INTER_LINEAR)
fall_native=mask(waterfall_paths).astype(np.float32);core_native=np.maximum(core_native,fall_native)
# Continuous wash alpha at measured cliff and foundation fade regions. Keep
# dark/structured source strokes, real white highlights and water entirely
# independent of this low-texture, pale atmospheric treatment. Ownership
# labels do not change; the neutral source still reconstructs from the new
# backing and decontaminated fractional alpha.
luma=np.asarray(source_img.convert('L'),dtype=np.int16)
chroma=src.max(axis=2)-src.min(axis=2)
protect=mask(highlight_protect_paths)
haze=cv2.resize(cv2.GaussianBlur(mask(haze_paths,1).astype(np.float32),(0,0),10),(W*S,H*S),interpolation=cv2.INTER_LINEAR)
lf=luma.astype(np.float32)
texture=cv2.GaussianBlur(np.hypot(cv2.Sobel(lf,cv2.CV_32F,1,0,ksize=3),cv2.Sobel(lf,cv2.CV_32F,0,1,ksize=3))/8,(0,0),2.0)
wash=haze*smooth01((lf-174)/37)*(1-smooth01((native_dark-12)/32))*(1-smooth01((texture-3)/13))*(1-protect.astype(np.float32))
core_native=np.maximum(fall_native,core_native*(1-.985*wash))
replace=np.maximum(replace,core_native)
# Blend the reconstructed paper into genuine open source fog continuously.
# No binary contrast gate or mask step may create a scalloped paper cutout.
actual_solid=(core_native>=.35)|((native_dark>=38)&(luma<200))
outer_dist=cv2.distanceTransform((~actual_solid).astype(np.uint8),cv2.DIST_L2,5)
open_paper=smooth01((lf-185)/22)*(1-smooth01((chroma.astype(np.float32)-34)/21))*(1-smooth01((core_native-.025)/.12))*(1-smooth01((native_dark-9)/18))*(1-protect.astype(np.float32))
replace=replace*(1-open_paper*smooth01((outer_dist-3)/18))
back=np.uint8(np.clip(np.rint(src*(1-replace[...,None])+estimate*replace[...,None]),0,255))
bg=back.astype(np.int16)
# Clear original paper belongs to the sky rather than to a moving terrain
# layer. Use continuous distance/contrast gates so a fog boundary never
# jumps from original opaque paper to reconstructed paper at a cutoff. Fade
# the bright residual smoothly enough that its synthetic-night contribution
# cannot turn into a white rim; full exterior light samples stay source exact.
original_contrast=np.max(np.abs(src-bg),axis=2)
strong_source=(original_contrast>=35)|(luma<=145)
strong_dist=cv2.distanceTransform((~strong_source).astype(np.uint8),cv2.DIST_L2,5)
clear_light=smooth01((lf-167)/26)*(1-smooth01((core_native-.012)/.11))*(1-protect.astype(np.float32))
clear_contrast=1-smooth01((original_contrast.astype(np.float32)-10)/18)
clear_dist=smooth01((strong_dist-2.5)/5.5)
open_weight=clear_light*clear_contrast*clear_dist
# Required source-paper contribution to keep low-contrast bright alpha <=.09
# against the darker night sky. Blending is limited to measured open fog,
# never a solid silhouette. For the genuinely exterior clear sky the source
# is exact (alpha zero), not a second near-plane copy.
positive_clear=np.maximum(src-bg,0).astype(np.float32)
required=np.max(np.clip((positive_clear-.09*(255-bg))/np.maximum(.91*positive_clear,1e-6),0,1),axis=2)
open_weight=np.maximum(open_weight,required*clear_light*clear_contrast*smooth01((strong_dist-2.5)/1.5))
back=np.uint8(np.clip(np.rint(bg*(1-open_weight[...,None])+src*open_weight[...,None]),0,255))
# The eastern upper cliffs have a narrow original-paper crevice at x908-925.
# Once the cliffs have moved, this isolated crevice would remain as a straight
# visible streak of light/dark paper in the far plate. Diffuse ONLY this small
# exposed upper-sky region horizontally, retaining the broader paper gradient.
# The exact source colour still reconstructs through the exclusive matte.
x0,x1,y1=860*S,1000*S,140*S
patch=back[:y1,x0:x1].astype(np.float32)
blur=cv2.GaussianBlur(patch,(0,0),20,5)
px=np.arange(x0,x1,dtype=np.float32)[None,:]/S
py=np.arange(y1,dtype=np.float32)[:,None]/S
fade=smooth01((px-878)/21)*smooth01((978-px)/25)*smooth01((128-py)/35)
back[:y1,x0:x1]=np.uint8(np.clip(np.rint(patch*(1-fade[...,None])+blur*fade[...,None]),0,255))
# Six independently checked remaining native exterior paper-rim texels on
# the detached upper shrine differ only two RGB levels from backing and
# have no solid ink within five native pixels. They are genuine open paper,
# not translucent moving pigment. Keep their original RGB on the far plate.
for x,y in [(977,94),(978,94),(928,181),(924,185),(917,187),(973,190)]:
 back[y,x]=source[y,x];core_native[y,x]=0
open_exact=np.all(back==source,axis=2)
bg=back.astype(np.int16)
# The only non-rounding cleanup is verified bright paper skirting a true ink
# edge, never a solid structural pixel or a real white/light highlight. It
# is narrow, quantitatively bounded, and reduces toward the clean backing.
contrast=np.max(np.abs(src-bg),axis=2)
grad=np.hypot(cv2.Sobel(luma.astype(np.float32),cv2.CV_32F,1,0,ksize=3),cv2.Sobel(luma.astype(np.float32),cv2.CV_32F,0,1,ksize=3))/8
paper_luma=np.asarray(Image.fromarray(back).convert('L'),dtype=np.int16)
source_edge=(luma<=170)|(grad>=8)|((contrast>=35)&(luma<paper_luma))
kn=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(13,13))
near_edge=cv2.dilate(source_edge.astype(np.uint8),kn)>0
# Use the actual strong opaque pigment core as a slightly conservative
# structural anchor; a thin bright-paper pixel cannot serve as its own anchor.
delta0=src-bg
pre_min=np.max(np.where(delta0<0,-delta0/np.maximum(bg,1),delta0/np.maximum(255-bg,1)),axis=-1)
solid_ink=(core_native>=.45)|((pre_min>=.38)&(luma<205)&(luma<paper_luma))
near_solid=cv2.dilate(solid_ink.astype(np.uint8),kn)>0
pre_fringe=(luma>=215)&(chroma<=42)&(core_native<.04)&(fall_native==0)&~protect&(~solid_ink)&near_solid&near_edge&(paper_luma>=185)&(luma>=paper_luma)&(replace>.001)&~open_exact
positive=np.maximum(src-bg,0)
pre_fringe&=(np.min(src-bg,axis=2)>=-3)
target=source.copy()
# Keep exact source except when a real verified exterior rim needs a little
# cleanup. Even selected corrections preserve as much original highlight as
# is compatible with less than ~20 luma of synthetic-dark sky excess.
cap=np.uint8(np.clip(np.floor(bg+.08*(255-bg)),0,255))
safe_target=np.minimum(source,cap)
need=pre_fringe&(np.max(src-safe_target.astype(np.int16),axis=2)>3)
score=np.max(positive/np.maximum(255-bg,1),axis=2)
# Prioritize the two actual floating shrines for the tightly bounded cleanup,
# not approximated large sky fields or an unrelated waterfall highlight.
yy,xx=np.mgrid[:H*S,:W*S];score+=((xx>=860)&(xx<1120)&(yy<240))*2
idx=np.flatnonzero(need);budget=min(7500,len(idx))
if len(idx)>budget:idx=idx[np.argpartition(score.ravel()[idx],-budget)[-budget:]]
selected=np.zeros((H*S,W*S),bool);selected.ravel()[idx]=True
# Correct only truly necessary light rim; outside it neutral RGB is exact.
modest=pre_fringe&(np.max(src-safe_target.astype(np.int16),axis=2)<=3)
target[modest]=safe_target[modest];target[selected]=safe_target[selected]
delta=target.astype(np.int16)-bg
minimum=np.max(np.where(delta<0,-delta/np.maximum(bg,1),delta/np.maximum(255-bg,1)),axis=-1)
alpha=np.maximum(minimum,core_native*.995)
A=np.uint8(np.clip(np.ceil(alpha*255),0,255));Af=A.astype(np.float32)/255
F=np.uint8(np.clip(np.rint((target.astype(np.float32)-back.astype(np.float32)*(1-Af[...,None]))/np.maximum(Af[...,None],1/255)),0,255))
print('Paper-only correction native pixels',int(np.count_nonzero(np.any(target!=source,axis=2))),'greater than 3',int(np.count_nonzero(np.max(np.abs(target.astype(np.int16)-src),axis=2)>3)),'selected',int(selected.sum()),'open background exact',int(open_exact.sum()),flush=True)
# ZERO overlap by construction: a source coordinate is present in one moving
# plane only. Nonowner alpha is zero. RGB may bleed invisibly for texture filtering. Cropped bounds and native
# resolution are part of the art contract; renderer translates only.
planes={'city-sky.webp':(Image.fromarray(back),FULL)}
for key,name in [(1,'city-distant.webp'),(2,'city-middle.webp'),(3,'city-near-west.webp'),(4,'city-near-east.webp'),(5,'city-deck.webp')]:
 box=crops[key];x0,y0,x1,y1=(v*S for v in box);a=np.where(owner[y0:y1,x0:x1]==key,A[y0:y1,x0:x1],0).astype(np.uint8)
 rgb=F[y0:y1,x0:x1].copy();rgb[a==0]=0
 # Bleed edge pigment RGB up to 6 native pixels under zero alpha, solely for
 # GPU texture filtering. It is invisible in exact composite and cannot
 # appear as a duplicate source stroke; alpha ownership remains unchanged.
 visible=a>0
 distance,labels=cv2.distanceTransformWithLabels((~visible).astype(np.uint8),cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL)
 table=np.zeros((int(labels.max())+1,3),np.uint8);table[labels[visible]]=rgb[visible]
 hidden=(~visible)&(distance<=6);rgb[hidden]=table[labels[hidden]]
 planes[name]=(Image.fromarray(np.dstack((rgb,a)),'RGBA'),box)
for name,(im,box) in planes.items():
 assert im.size==((box[2]-box[0])*S,(box[3]-box[1])*S),name
 im.save(ART/name,'WEBP',lossless=True,method=4,quality=90,exact=True)

# Inspect the exact encoded bytes, not pre-encode arrays. Composite at native
# resolution, then preview intermediate scrolls & both clamps without any
# scaling distortion or hidden mirrored artwork. Private QA only.
enc={n:Image.open(ART/n).convert('RGBA') for n in planes}
neutral=enc['city-sky.webp'].copy()
for n in ('city-distant.webp','city-middle.webp','city-near-west.webp','city-near-east.webp','city-deck.webp'):
 box=planes[n][1];neutral.alpha_composite(enc[n],(box[0]*S,box[1]*S))
neutral.save(QA/'native-neutral.png');err=np.abs(np.asarray(neutral.convert('RGB'),dtype=np.int16)-src)
print('Decoded native neutral MAE',round(float(err.mean()),5),'max',int(err.max()),flush=True)
assert err.mean()<=2.62,'neutral source pigment mismatch'
# The only allowed differences from source are measured paper-fringe cleanup.
assert np.abs(np.asarray(neutral.convert('RGB'),dtype=np.int16)-target.astype(np.int16)).max()<=1,'encoded source-pigment recomposition mismatch'
for name,im in enc.items():
 im.thumbnail((1600,800));im.save(QA/(name+'.png'))
# Record an independent source ownership raster for art review (never public).
colors=np.array([[0,0,0],[75,170,240],[155,170,170],[230,120,90],[170,110,210],[230,190,70]],dtype=np.uint8)
Image.fromarray(colors[owner]).resize((W,H),Image.Resampling.NEAREST).save(QA/'ownership.png')
# Render actual cutouts from disk at logical coordinates to reveal edge issues.
logical_layers={n:Image.open(ART/n).convert('RGBA').resize((b[2]-b[0],b[3]-b[1]),Image.Resampling.LANCZOS) for n,(_,b) in planes.items()}
for view,vw in [('phone',350),('wide',1250)]:
 for f in (-1,-.75,-.5,-.25,0,.25,.5,.75,1):
  origin=(vw-W)/2;p=(W-vw)/2*f;canvas=Image.new('RGBA',(vw,H))
  for n,factor in [('city-sky.webp',.23),('city-distant.webp',.78),('city-middle.webp',1),('city-near-west.webp',1.14),('city-near-east.webp',1.14),('city-deck.webp',1)]:
   x=origin-p*factor;box=planes[n][1]
   if 'city-near-' in n:x=min(0,max(vw-W,x))
   canvas.alpha_composite(logical_layers[n],(round(x+box[0]),box[1]))
  canvas.save(QA/(f'{view}-{f:+.2f}.png'))
manifest={n:{'crop':b,'size':Image.open(ART/n).size,'bytes':(ART/n).stat().st_size,'sha256':hashlib.sha256((ART/n).read_bytes()).hexdigest()} for n,(_,b) in planes.items()}
(QA/'layers.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf8');print(json.dumps(manifest,indent=2),flush=True)
