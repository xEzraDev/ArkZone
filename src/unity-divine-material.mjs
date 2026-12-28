// Gamma-space, straight-alpha material port of ArkZone's original Unity
// BreakthroughSpirit effect. The textures are intentionally *not* decoded to
// linear, and no tone mapping, framebuffer grabs or global bloom is used.
export const divineVert = /* glsl */ `
uniform vec4 figureBox;
uniform vec4 overlayBox;
attribute vec4 paint;
varying vec2 vF;
varying vec2 vUV;
varying vec4 vPaint;
varying float vRoomY;
void main(){
  vF=vec2(position.x/530.0,1.0-position.y/580.0);
  vec2 host=figureBox.xy+position.xy*figureBox.zw/vec2(530.0,580.0);
  vRoomY=host.y;
  vec2 unit=(host-overlayBox.xy)/overlayBox.zw;
  gl_Position=vec4(unit.x*2.0-1.0,1.0-unit.y*2.0,0.0,1.0);
  vUV=uv;vPaint=paint;
}
`;
const common = /* glsl */ `
uniform sampler2D atlasMap,guardMap;
uniform float clockTime,divinity,quality,floorY,ceilingY,dpr;
varying vec2 vF;
varying vec2 vUV;
varying vec4 vPaint;
varying float vRoomY;
float saturate(float f){return clamp(f,0.0,1.0);}
vec2 saturate(vec2 f){return clamp(f,0.0,1.0);}
vec3 saturate(vec3 f){return clamp(f,0.0,1.0);}
float guardSample(vec2 uv){
  if(any(lessThan(uv,vec2(0.0)))||any(greaterThan(uv,vec2(1.0))))return 0.0;
  return texture2D(guardMap,clamp(uv,0.0,1.0)).r;
}
`;
export const divineCoreFrag = common + /* glsl */ `
uniform sampler2D figureMap;
uniform float coreRadius;
float band(float r,float c,float w){float v=(r-c)/w;return exp(-v*v);}
float plasmaField(float angle,float radius)
{
    vec2 fieldSample=vec2(cos(angle),sin(angle))*radius;

    vec2 uv=(.5+.5*clamp(fieldSample,-.995,.995))/vec2(4.0,2.0);
    return texture2D(atlasMap,uv).r;
}
vec4 dantianSample(vec2 p,vec4 tint,vec2 coreDelta)
{
    float r=length(p);
    float theta=atan(p.y,p.x+.000001);
    float d=saturate(divinity);
    float q=saturate(0.0);
    float pulse=saturate(0.0);
    float wave=saturate(0.0);
    float t=clockTime;

    float z=sqrt(saturate(1.0-r*r));
    float light=saturate(-.42*p.x+.40*p.y+.815*z);
    float fresnel=pow(saturate(1.0-z),1.75);
    float angle=theta+r*(2.2+.72*d)-t*(.64+.25*q)
        +.18*sin(theta*3.0+r*8.0-t*2.2);
    float radial=max(0.0,r+.035*sin(theta*5.0+r*9.0-t*3.0));
    float noiseA=plasmaField(angle,radial);

    float noiseB=.5+.5*sin(theta*3.0-r*10.0+t*1.9);
    if(quality>.5)
    {
        float angle2=theta-r*(2.0+.5*d)+t*.43+.17*sin(theta*4.0-r*7.0+t*1.5);
        float radial2=max(0.0,r*.81+.035*sin(theta*3.0+t*2.0+r*8.0));
        noiseB=plasmaField(angle2,radial2);
    }
    float flow=saturate(.64*noiseA+.36*noiseB);

    float turbulence=.5+.5*sin(theta*3.0+r*11.0-t*3.1+
        .84*sin(theta*4.0-r*7.0+t*2.4));
    float stream=pow(saturate(turbulence),2.5)*smoothstep(.10,.24,r)
        *(1.0-smoothstep(.74,.92,r));
    float counter=pow(saturate(.5+.5*cos(theta*2.0-r*12.0-t*3.7+
        .68*sin(theta*5.0+r*7.0+t*1.7))),3.3)*smoothstep(.08,.22,r)
        *(1.0-smoothstep(.67,.88,r));
    float caustic=band(flow,.57+.085*sin(theta*3.0+t*1.6+r*4.0),.090)
        *smoothstep(.08,.24,r)*(1.0-smoothstep(.70,.91,r));
    float shellR=.80+.036*sin(theta*4.0-t*2.2)+.022*sin(theta*7.0+t*1.8);
    float shell=band(r,shellR,.084+.013*q)*(.54+.46*flow);
    float shadowR=band(r,.65+.024*sin(theta*3.0+t*1.7),.11);

    vec2 nucleusCenter=vec2(.055*cos(t*.91),.045*sin(t*.83));
    float nucleus=band(length(p-nucleusCenter),0.0,.155+.029*q);
    float halo=band(length(p-nucleusCenter),0.0,.305+.035*q);
    float sparkCount=4.0+floor(4.0*d+.5);
    float sparks=pow(saturate(.5+.5*cos(theta*sparkCount-t*2.15+r*6.0)),4.0)
        *band(r,.56+.065*sin(theta*3.0+t*1.25),.055);

    float shock=band(r,.16+.69*wave,.065+.020*pulse)*pulse;
    float flash=halo*pulse;

    float spectral=.5+.5*sin(theta*2.0+t*.43+r*3.0);
    float opal=smoothstep(.76,.98,d);
    float maha=smoothstep(.90,1.0,d);
    vec3 cold=mix(vec3(.105,.38,.67),vec3(.34,.14,.55),maha);
    vec3 warm=mix(vec3(.21,.67,.81),vec3(.10,.50,.48),maha);
    vec3 prismBody=mix(cold,warm,spectral);
    vec3 deep=tint.rgb*.25+.030;
    vec3 mid=saturate(tint.rgb*.94+.075);
    vec3 hot=saturate(tint.rgb*1.17+.27);
    deep=mix(deep,prismBody*.37,opal*.72);
    mid=mix(mid,prismBody,opal*.36);
    vec3 prismLit=mix(vec3(.58,.83,1.0),vec3(.66,.93,.96),maha);
    vec3 prismGold=mix(vec3(.81,.94,1.0),vec3(1.0,.81,.46),maha);
    vec3 spectralLight=mix(prismLit,prismGold,spectral);
    hot=mix(hot,spectralLight,opal*.70);
    float bodyMix=saturate(.22+.40*flow+.24*light+.12*z);
    vec3 color=mix(deep,mid,bodyMix);
    float shadowW=saturate((.21+.17*q)*shadowR*(1.0-stream));
    color=mix(color,deep,shadowW);
    float hotMix=saturate(.71*shell+.31*fresnel+.55*stream+
        .42*caustic+.54*counter+.62*sparks+.82*shock+.48*halo);
    color=mix(color,hot,hotMix);
    float pearlMix=saturate(.90*nucleus+.35*halo+.42*flash+.38*shock);
    color=mix(color,vec3(1.0,.99,.965),pearlMix);
    float density=.18*z*(.43+.57*flow)+.19*shadowR+.61*shell+
        .26*fresnel+.39*stream+.31*caustic+.25*counter+.48*halo+
        .78*nucleus+.23*sparks+.72*shock+.22*flash;

    float majorCharge=smoothstep(.72,.98,q);
    float realmCharge=smoothstep(.28,.63,d);
    float chargedFilaments=saturate(.45*stream+.46*counter+
        .58*shell+.40*caustic+.27*halo);
    vec3 majorLight=mix(saturate(tint.rgb*1.32+.25),
        spectralLight,opal*.73);
    float chargeMix=saturate(majorCharge*(.20+.40*realmCharge)*chargedFilaments);
    color=mix(color,majorLight,chargeMix);
    density+=majorCharge*(.15+.19*realmCharge)*chargedFilaments;

    float heaven=smoothstep(.31,.95,d)*(.54+.46*q);
    if(heaven>0.0)
    {
        float roseAngle=theta-t*.24+.19*sin(r*5.0+t*.68)
            +.05*sin(theta*3.0-t*2.0);
        float lobes=5.0+floor(d+.5);
        float roseRadius=.425+.165*cos(roseAngle*lobes);
        float petalEdge=band(r,roseRadius,.068+.006*(1.0-q))*smoothstep(.16,.29,r);
        float petalBody=band(r,roseRadius-.078,.087)*smoothstep(.15,.28,r);
        float innerPearl=band(r,.215,.046);
        float facets=saturate(.5+.5*cos(roseAngle*8.0+t*.35));
        float innerCollar=band(r,.651+.022*sin(roseAngle*8.0),.046);
        float gemBed=band(r,.755,.070)*(.38+.62*(1.0-facets));
        float gemLight=band(r,.745+.030*facets,.058)*facets*facets;
        float field=smoothstep(.12,.24,r)*(1.0-smoothstep(.82,.94,r));
        vec3 divineShade=mix(tint.rgb*.29+.025,prismBody*.66,opal);
        vec3 divineLit=mix(saturate(tint.rgb*.69+.27),spectralLight,opal);

        vec3 pearlFacets=mix(divineLit,vec3(1.0,.975,.90),
            opal*(.33+.17*majorCharge));
        float shadeMix=saturate(heaven*(petalBody*.90+innerCollar*.91+
            gemBed*.83+.10*field)*(1.0-.42*nucleus));
        color=mix(color,divineShade,shadeMix);
        float litMix=saturate(heaven*(petalEdge*1.16+innerPearl*.91+
            gemLight*1.18)*(.90+.10*flow));
        color=mix(color,pearlFacets,litMix);
        density=max(density,heaven*(.94*petalBody+1.05*petalEdge+
            .58*innerPearl+.88*innerCollar+.91*gemBed+1.11*gemLight+.29*field));
    }

    float rimSheen=opal*(shell+.34*fresnel)*(.43+.57*light);
    vec3 edgeLit=mix(spectralLight,vec3(1.0,.97,.89),opal*.24);
    float rimMix=saturate(rimSheen*(.52+.30*q));
    color=mix(color,edgeLit,rimMix);
    float hotNucleus=saturate(.87*nucleus+.22*halo+.35*flash+
        opal*(.21*nucleus+.18*halo));
    color=mix(color,vec3(1.0,.995,.975),hotNucleus);

    float lensWeight=(.12+.17*q)*z*(1.0-smoothstep(.72,.97,r))
        *(1.0-.78*nucleus)*(1.0-.38*opal*heaven);
    vec2 offset=(p*(.55+.9*flow)+.25*vec2(cos(theta*3.0-t*2.0),
        sin(theta*3.0-t*2.0)))*z*(.85+1.1*q);
    vec2 moved=coreDelta+vec2(offset.x,-offset.y);
    moved*=min(1.0,29.0/max(.001,length(moved)));
    vec2 sourceUV=vec2((265.0+moved.x)/530.0,
        1.0-(399.0+moved.y)/580.0);
    vec4 refractted=texture2D(figureMap,saturate(sourceUV));
    lensWeight*=step(.995,guardSample(sourceUV))*smoothstep(.60,.97,refractted.a);
    color=mix(color,refractted.rgb,lensWeight);
    float alpha=tint.a*saturate(density*(.83+.31*q))*
        (1.0-smoothstep(.86,1.0,r));
    return vec4(color,alpha);
}
void main(){
  if(vRoomY<ceilingY||vRoomY>floorY)discard;
  vec2 delta=vec2(vF.x*530.0,(1.0-vF.y)*580.0)-vec2(265.0,399.0);
  float r=length(delta);
  if(r>29.5||guardSample(vF)<.995)discard;
  vec4 c=dantianSample(vec2(delta.x,-delta.y)/max(1.0,coreRadius),vPaint,delta);
  c.a=min(.56,c.a*(1.0-smoothstep(27.0,29.5,r)));
  gl_FragColor=c;
}
`;
export const divineRearFrag = common + /* glsl */ `
uniform float majorPower;
uniform vec2 guardStep;
vec4 sceneSample(vec2 uv,vec4 tint)
{
    vec2 grid=uv*vec2(4.0,2.0);
    vec2 cell=floor(grid);
    float tile=cell.x+(1.0-cell.y)*4.0;
    vec2 p=fract(grid)*2.0-1.0;
    vec4 e=vec4(0.0,0.0,0.0,0.0);
    if(tile<1.5||(tile>2.5&&tile<3.5))
    {
        float t=clockTime*(1.0+.18*majorPower+.07*divinity);
        float r=length(p);
        float theta=atan(p.y,p.x+.000001);
        float turn=theta+.052*sin(theta*4.0+r*9.0-t*2.9)
            +.022*sin(theta*9.0+t*4.1);
        float drift=max(0.0,r+.023*sin(theta*6.0-r*8.0+t*3.4));
        vec2 warped=vec2(cos(turn),sin(turn))*drift;
        if(tile>2.5)
        {

            warped=p+vec2(.038*sin(p.y*8.0-t*3.1+p.x*1.7),
                .018*sin(p.x*7.0+p.y*5.0+t*2.0));
        }
        float inside=step(abs(warped.x),1.0)*step(abs(warped.y),1.0);
        vec2 atlasUV=(cell+.5+.5*clamp(warped,-.995,.995))/vec2(4.0,2.0);
        e=texture2D(atlasMap,atlasUV)*tint;
        float flowing=.5+.5*sin(theta*5.0+r*19.0-t*5.3+
            1.5*sin(theta*3.0+t*2.4));
        float gleam=smoothstep(.53,.97,flowing);
        e.rgb=mix(e.rgb,saturate(tint.rgb*1.12+.21),gleam*.33);
        e.a*=inside*(.88+.12*flowing);
    }
    else
    {
        e=texture2D(atlasMap,uv)*tint;
        if(tile>5.5)
        {
            float azimuth=atan(p.y,p.x+.000001);
            float star=smoothstep(.50,.98,.5+.5*sin(azimuth*8.0-
                clockTime*2.1+length(p)*8.0));
            e.rgb=mix(e.rgb,saturate(tint.rgb*1.09+.24),star*.30);
            e.a*=.86+.14*star;
        }
    }
    return e;
}
void main(){
  if(vRoomY<ceilingY||vRoomY>floorY)discard;
  float y=vF.y-.005, x=(vF.x-.5)*(530.0/580.0);
  if(y<=0.0||y>=1.12||abs(x)>=.94)discard;
  vec2 dx=vec2(guardStep.x,0.0),dy=vec2(0.0,guardStep.y);
  float g=guardSample(vF);
  g=max(g,max(guardSample(vF+dx),guardSample(vF-dx)));
  g=max(g,max(guardSample(vF+dy),guardSample(vF-dy)));
  g=max(g,max(guardSample(vF+dx+dy),guardSample(vF+dx-dy)));
  g=max(g,max(guardSample(vF-dx+dy),guardSample(vF-dx-dy)));
  if(g>=.995)discard;
  vec4 c=sceneSample(vUV,vPaint);
  c.a*=smoothstep(0.0,4.0/dpr,vRoomY-ceilingY)*(1.0-saturate(g/.995));
  c.a*=smoothstep(0.0,.035,y)*(1.0-smoothstep(1.075,1.12,y))*(1.0-smoothstep(.86,.94,abs(x)));
  gl_FragColor=c;
}
`;
