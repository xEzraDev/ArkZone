"""Compare the actual painted HUD alpha to the underlying production world."""
import io
from PIL import Image, ImageChops

TRANSPARENT = ['rgba(0, 0, 0, 0)', 'none']

def rail_geometry(pg):
    return pg.locator('.bottom-rail').evaluate("""e=>{
      let s=getComputedStyle(e),a=getComputedStyle(e,'::before'),r=e.getBoundingClientRect();
      let view=document.querySelector('#ark-app').dataset.view;
      let world=document.querySelector(view==='city'?'#landscape':'#interior-landscape').getBoundingClientRect();
      return {
        color:s.backgroundColor,image:s.backgroundImage,borders:[
          s.borderTopWidth,s.borderBottomWidth,s.borderLeftWidth,s.borderRightWidth
        ],shadow:s.boxShadow,pseudo:[a.backgroundColor,a.backgroundImage],
        paintBottom:parseFloat(a.bottom),cap:parseFloat(a.borderLeftWidth),
        rect:[r.x,r.y,r.width,r.height],world:[world.x,world.y,world.width,world.height],
        viewport:[innerWidth,innerHeight], art:a.borderImageSource,
        underlay:!!document.elementFromPoint(innerWidth/2,innerHeight-2)?.closest('.world-area')
      }
    }""")

def assert_rail_geometry(pg):
    g=rail_geometry(pg)
    assert [g['color'],g['image']]==TRANSPARENT and g['pseudo']==TRANSPARENT,g
    assert g['borders']==['0px']*4 and g['shadow']=='none',('extra HUD plate',g)
    x,y,w,h=g['rect'];wx,wy,ww,wh=g['world']
    assert y>=wy and abs(wh+wy-(y+h))<.65 and abs(wx-x)<.65 and abs(ww-w)<.65,('no actual world behind transparent dock',g)
    assert g['underlay'],('footer overlay intercepts input or exposes shell instead of world',g)
    return g

def image_from_png(b):
    return Image.open(io.BytesIO(b)).convert('RGB')

def rail_alpha_map(image_path,g,size):
    # Independently reproduce the source's real 400px end caps, stretched
    # middle, transparent outer alpha, and uncovered home-indicator rows.
    w,h=size;paint_h=max(1,h-round(g['paintBottom']))
    a=Image.open(image_path).convert('RGBA').getchannel('A')
    sw,sh=a.size
    cap=max(1,min((w-1)//2,round(g['cap'])))
    result=Image.new('L',(w,h),0)
    for s,d in [((0,0,400,sh),(0,cap)),((400,0,sw-400,sh),(cap,w-2*cap)),((sw-400,0,sw,sh),(w-cap,cap))]:
        x,dw=d
        result.paste(a.crop(s).resize((dw,paint_h),Image.Resampling.BOX),(x,0))
    return result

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
    dressed=shot('rail')
    hidden=pg.add_style_tag(content='.bottom-rail{visibility:hidden!important}')
    try:ground=shot('bare-world')
    finally:hidden.evaluate('e=>e.remove()')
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
    if g['paintBottom']>=1:
        safe=round(g['paintBottom']);box=(0,delta.height-safe,delta.width,delta.height)
        assert ImageChops.difference(dressed.crop(box),ground.crop(box)).getbbox() is None,('home-indicator backing is opaque',box)
    return {'transparentSamples':len(z),'terrainMatchPct':round(zero_equal*100,2),'opaqueSamples':len(solid),'realPaintPct':round(painted*100,2),'safeBottom':g['paintBottom']}
