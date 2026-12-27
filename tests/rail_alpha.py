"""Compare the actual painted HUD alpha to the underlying production world."""
import io
from PIL import Image, ImageChops

TRANSPARENT = ['rgba(0, 0, 0, 0)', 'none']

def rail_geometry(pg):
    return pg.locator('.bottom-rail').evaluate("""e=>{
      let s=getComputedStyle(e),a=getComputedStyle(e,'::before'),r=e.getBoundingClientRect();
      let view=document.querySelector('#ark-app').dataset.view;
      let world=document.querySelector(view==='city'?'#landscape':'#interior-landscape').getBoundingClientRect();
      let source=document.querySelector('#landscape .city-original-art')?.getBoundingClientRect(),matte=document.querySelector('.city-bottom-field')?.getBoundingClientRect();
      return {
        view,color:s.backgroundColor,image:s.backgroundImage,borders:[
          s.borderTopWidth,s.borderBottomWidth,s.borderLeftWidth,s.borderRightWidth
        ],shadow:s.boxShadow,pseudo:[a.backgroundColor,a.backgroundImage],
        paintBottom:parseFloat(a.bottom),cap:parseFloat(a.borderLeftWidth),
        insets:[a.left,a.top,a.right,a.bottom].map(v=>parseFloat(v)||0),
        safeBottom:parseFloat(s.getPropertyValue('--safe-b'))||0,
        rect:[r.x,r.y,r.width,r.height],world:[world.x,world.y,world.width,world.height],
        viewport:[innerWidth,innerHeight], art:a.borderImageSource,sourceBottom:source?.bottom??null,matte:matte?[matte.x,matte.y,matte.width,matte.height]:null,
        underlay:!!document.elementFromPoint(innerWidth/2,innerHeight-2)?.closest('.world-area')
      }
    }""")

def assert_rail_geometry(pg):
    g=rail_geometry(pg)
    assert [g['color'],g['image']]==TRANSPARENT and g['pseudo']==TRANSPARENT,g
    assert g['borders']==['0px']*4 and g['shadow']=='none',('extra HUD plate',g)
    x,y,w,h=g['rect'];wx,wy,ww,wh=g['world']
    if g['view']=='city':
        assert wy+wh<=y+.65,('complete city behind rail',g)
        assert g['sourceBottom']<=y+.65,('original picture extends under bottom rail',g)
        assert g['matte'] and abs(g['matte'][1]+g['matte'][3]-(y+h))<1 and g['matte'][1]<=y+.65,('bottom color continuation missing under menu',g)
        assert g['underlay'],('exposed dark shell behind transparent menu',g)
    else:
        assert y>=wy and abs(wh+wy-(y+h))<.65 and abs(wx-x)<.65 and abs(ww-w)<.65,('no actual Abode world behind transparent dock',g)
        assert g['underlay'],('footer overlay intercepts input or exposes shell instead of world',g)
    W,H=g['viewport'];left,top,right,bottom=g['insets']
    assert max(left,right,bottom)<=.1,('art inset from outside edge',g)
    old=17 if W>H and H<=520 else max(24,min(40,.038*min(W,H)))
    # The reserved row now includes the four circles above the painted plate.
    # Check the plate itself, not the full row, against the original thickness.
    thick=(h-top-bottom)/1.258-g['safeBottom']
    assert old+3-.2<=thick<=old+12+.2,('modest plate thickness',old,thick,g)
    assert pg.locator('.dock-slots > span').count()==4
    assert h>=pg.locator('.dock-slots').bounding_box()['height']+g['safeBottom']-.65
    return g

def image_from_png(b):
    return Image.open(io.BytesIO(b)).convert('RGB')

def rail_alpha_map(image_path,g,size):
    # Reconstruct the source slices across the ink overrun, clip to screen.
    w,h=size;left,top,right,bottom=g['insets'];S=4
    def snap(v):return round(v*S)
    paint_w=max(1,snap(w-right)-snap(left));paint_h=max(1,snap(h-bottom)-snap(top))
    a=Image.open(image_path).convert('RGBA').getchannel('A');sw,sh=a.size
    cap=max(1,min((paint_w-1)//2,snap(g['cap'])))
    strip=Image.new('L',(paint_w,paint_h),0)
    for src,dst in [((0,0,400,sh),(0,cap)),((400,0,sw-400,sh),(cap,paint_w-2*cap)),((sw-400,0,sw,sh),(paint_w-cap,cap))]:
        x,dw=dst
        strip.paste(a.crop(src).resize((dw,paint_h),Image.Resampling.BOX),(x,0))
    result=Image.new('L',(w*S,h*S),0)
    result.paste(strip,(snap(left),snap(top)))
    return result.resize((w,h),Image.Resampling.BOX)

def visible_alpha(pg,dist,out,label):
    """Require real terrain beneath source-alpha holes, and visible opaque art."""
    g=assert_rail_geometry(pg)
    dock=pg.locator('.bottom-rail')
    assert dock.get_attribute('data-vfx')=='static', 'alpha fixture needs reduced motion'
    x,y,w,h=g['rect']
    clip={'x':round(x),'y':round(y),'width':round(w),'height':round(h)}
    def shot(name):
        data=pg.screenshot(clip=clip,animations='allow',timeout=20000)
        if out:(out/(label+'-'+name+'.png')).write_bytes(data)
        return image_from_png(data)
    # The new circles are tested separately. Isolate the original plate's
    # alpha so their intentional opaque centers do not count as rail leakage.
    slots=pg.add_style_tag(content='.dock-slots{visibility:hidden!important}')
    try:
        dressed=shot('rail')
        hidden=pg.add_style_tag(content='.bottom-rail{visibility:hidden!important}')
        try:ground=shot('bare-world')
        finally:hidden.evaluate('e=>e.remove()')
    finally:slots.evaluate('e=>e.remove()')
    alpha=rail_alpha_map(dist/'art/hud/bottom-rail.webp',g,dressed.size)
    delta=ImageChops.difference(dressed,ground)
    # Ignore fractional-resampling transition pixels: compare only source
    # alpha holes and fully painted regions. This is an evidence-based test,
    # not a new screenshot substituted for the art.
    pairs=list(zip(alpha.getdata(),delta.getdata()))
    z=[max(rgb) for a,rgb in pairs if a<=2]
    solid=[max(rgb) for a,rgb in pairs if a>=250]
    zero_equal=sum(v<=3 for v in z)/max(1,len(z))
    painted=sum(v>5 for v in solid)/max(1,len(solid))
    assert len(z)>50 and zero_equal>.88,('extra plate bleeds into the intended alpha openings',len(z),zero_equal,g)
    assert len(solid)>100 and painted>.45,('the real HUD art did not paint',len(solid),painted,g)
    # Actual pixels reach outside edge, while genuine shaped alpha remains.
    W,H=delta.size;pix=delta.load()
    pts=[(x,y) for y in range(H) for x in range(W) if max(pix[x,y])>4]
    edge=(min(x for x,y in pts),min(y for x,y in pts),max(x for x,y in pts),max(y for x,y in pts))
    bottom_center=sum(max(pix[x,H-1])>4 for x in range(W//3,2*W//3))/max(1,(2*W//3-W//3))
    assert edge[0]==0 and edge[2]==W-1 and edge[3]==H-1 and bottom_center>.90,('visible outside padding remains',edge,(W,H),bottom_center,g)
    return {'transparentSamples':len(z),'terrainMatchPct':round(zero_equal*100,2),'opaqueSamples':len(solid),'realPaintPct':round(painted*100,2),'safeBottom':g['safeBottom'],'paintedBounds':edge,'railSize':[W,H],'lastRowCenterPaintedPct':round(bottom_center*100,2)}
