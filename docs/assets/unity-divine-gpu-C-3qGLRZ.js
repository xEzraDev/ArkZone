const nt=2*Math.PI,ot=t=>Math.max(0,Math.min(1,t)),C=(t,r,e)=>t+(r-t)*e,B=(t,r,e)=>{const i=ot((e-t)/(r-t));return i*i*(3-2*i)},T=(t,r,e,i,u)=>B(r,e,t)*(1-B(i,u,t)),tt=t=>1-(1-ot(t))**3,Z=t=>Math.min(8,Math.max(0,Math.trunc(t)||0)),ft=t=>Math.round(ot(t)*255)/255,rt=(t,r,e)=>t.map((i,u)=>ft(C(i,r[u],e))),V=(...t)=>Object.freeze(Array.from({length:5},(r,e)=>Object.freeze(t.slice(e*3,e*3+3).map(i=>i/255)))),Q=[V(100,91,72,195,187,161,255,249,225,219,211,188,245,236,208),V(22,89,65,36,220,143,221,255,229,113,248,185,225,255,231),V(24,75,128,29,161,250,211,245,255,105,211,255,178,237,255),V(142,79,22,255,170,39,255,251,214,255,222,114,255,237,152),V(94,43,150,180,93,255,248,223,255,217,149,255,241,199,255),V(32,39,125,85,99,243,203,223,255,66,214,220,153,246,239),V(133,33,59,244,67,106,255,222,232,255,148,164,255,190,203),V(53,86,160,165,213,255,247,253,255,198,229,255,92,167,255),V(171,121,85,255,242,193,255,255,248,208,195,255,165,247,233)],mt=V(91,97,106,174,179,183,244,247,249,205,214,224,231,238,246);function X(t,r){let e=Math.imul(t+1,2654435769)+Math.imul(r,2246822507)|0;return e=Math.imul(e^e>>>16,2146121005),e=Math.imul(e^e>>>15,2221713035),((e^e>>>16)&65535)/65536}function et(t,r){const e=t/8,i=.5+.5*Math.sin(r*3.2+.3);return{x:265,y:399,r:21.2+3.8*e+i*.8,cell:4,clock:r,divinity:e,color:t===0?mt[1]:rt(Q[t][1],Q[t][2],.12),alpha:(t===0?.45:.53+.16*e)*(.94+.06*i)}}function st(t,r,e){return{...r,r:C(t.r,r.r,e),alpha:C(t.alpha,r.alpha,e),divinity:C(t.divinity,r.divinity,e),color:rt(t.color,r.color,e)}}function ht({realmTier:t=0,idleTime:r=0,tier:e="balanced",reduced:i=!1,burst:u=null}={}){const M=e==="low",Y=[],N=u&&(u.kind==="minor"||u.kind==="major"),a=!!N&&u.kind==="major",w=a?i?1.15:4.5:i?.85:2.4,x=N?Math.max(0,Number(u.elapsed)||0):0,y=N&&x<w,H=.73+(i?0:Math.max(0,r)*.44);if(!y)return{rear:Y,core:et(Z(t),H),major:!1,time:0,divinity:Z(t)/8};const c=i?a?2.35:1.35:x,R=Z(u.fromTier),v=Z(u.toTier),s=v/8,W=a?1.62:.96,j=a?3.26:1.84,p=!a||i?1:B(.95*.83,1.62*.9,c),f=C(R/8,s,p),L=(u.coreClockAtPlay??.73+(i?0:Math.max(0,r-x)*.44))+c*.6,q=et(R,L),J=et(v,L),K=u.coreFrom?st(u.coreFrom,q,i?1:B(0,.2,c)):q,D=st(K,J,a||i?p:B(0,.2,c));if(!a&&!i){const n=B(.06,.23,c)*(1-B(.42,.8,c));D.r+=n*.35,D.alpha=Math.min(.77,D.alpha+n*.035)}const P=i?1:1-B(j,(a?4.5:2.4)-.035,c);function g(n,o,l,d,h,F,m,S){if(S<=.004||d<=0||h<=0||Y.length>=(M?25:40))return;const k=Math.cos(F),U=Math.sin(F),A=Math.abs(k*d)+Math.abs(U*h),z=Math.abs(U*d)+Math.abs(k*h);o+A<-.94||o-A>.94||l+z<-.008||l-z>1.12||Y.push({x:530/2+580*o,y:577.1-580*l,w:2*580*d,h:2*580*h,rotation:-F,cell:n,color:m,alpha:ft(S)})}function E(n,o){const l=B(.025,.8454999999999999,c),d=C(.82,.52,l),h=C(.57,.46,l),F=.48+.03*Math.sin(c*3.2);g(3,0,F,d,h,.045*Math.sin(c*2.1),n[1],o*.87),g(0,0,F,d*.93,h*.92,-c*.1,n[3],o*.49),g(6,0,.13,C(.73,.53,l),.16,0,n[1],o*.66),M||g(1,0,.13,.62,.15,.03,n[2],o*.36);for(let m=0;m<(M?6:11);m++){const S=X(m,31),k=X(m,32),U=X(m,33),A=(c-.02-S*.24)/(.55+.24*k);if(A<=0||A>=1)continue;const z=m%2===0?-1:1,I=A*A,G=C(z*(.65+.14*U),z*.23,I)+z*.045*Math.sin(A*nt+m),O=C(.18+.69*k,.17+S*.17,I)+.035*Math.sin(A*Math.PI),it=T(A,0,.13,.68,1)*o,_=(.018+.009*U)*(1-.3*I);g(2,G,O,_,_,0,n[1],it*.95),!M&&m%3===0&&g(5,G,O,_*.44,_*1.65,z*.96,n[2],it*.62)}}function ut(n){for(let o=0;o<(M?1:2);o++){const l=(c-.8265-o*.19)/(1.12-o*.12);if(l<=0||l>=1)continue;const d=C(.27,.9-o*.06,tt(l)),h=T(l,0,.1,.48,1)*P*(o===0?.8:.47);g(1,0,.39,d,.8*d,.05*o,o===0?n[1]:n[2],h)}}function $(n,o,l,d){if(o<=.004)return;const h=d?0:c*.18,F=d?0:.5+.5*Math.sin(c*(a?3.4:4.4)),m=C(a?.32:.37,a?.69+.13*s:.53+.08*s,l)*(1+.018*F),S=C(a?.34:.37,a?.57+.045*s:.48+.035*s,l),k=a?.48:.43;if(!d&&!M&&g(0,0,k,m*1.035,S*1.025,0,n[0],o*(a?.28:.18)),g(0,0,k,m,S,0,n[1],o*(a?.91:.69)),g(3,0,k,m*.92,S*.99,.035*Math.sin(h*3.4),n[3],o*(a?.76:.55)),g(6,0,.14,C(.38,a?.68+.1*s:.53+.06*s,l),a?.185:.145,0,n[1],o*(a?.79:.63)),a){const U=(.25+.14*s)*(.58+.42*l);g(6,0,.7,U,U,h,n[2],o*(.42+.35*s)),v>=5&&g(7,0,.55,(.5+.1*s)*l,(.41+.035*s)*l,-h*.8,n[4],o*(.53+.16*s)),v>=7&&g(6,0,.84,(.18+.045*s)*l,(.18+.035*s)*l,-h*1.45,n[4],o*(.71+.14*s))}else!d&&v>=4&&g(6,0,.67,(.21+.08*s)*l,(.21+.05*s)*l,-h,n[2],o*(.39+.14*s))}function lt(n,o,l){if(o<=.004||l<.14)return;const d=a?M?6+Math.floor(v/4):9+Math.floor(v/2):M?3:5+Math.floor(v/3),h=a?.65+.1*s:.49+.08*s,F=B(.16,.7,l);for(let m=0;m<d;m++){const S=X(m,81),k=X(m,82),U=nt*m/d+c*(a?.53:.69)+(S-.5)*.21,A=Math.sin(U)*h*(.9+.12*k),z=(a?.48:.43)+Math.cos(U)*(a?.49:.4)*(.94+.07*k),I=.64+.36*Math.sin(c*(3.1+S)+m*1.64),G=(a?.023:.018)*(1+.3*s+.19*k),O=o*F*(.61+.3*I);g(2,A,z,G,G,0,m%3===0?n[4]:n[2],O),!M&&a&&m%4===0&&g(5,A,z,G*.46,G*1.7,-U,n[1],O*.55)}}if(P>.004){const n=R===0?mt:Q[R],o=Q[v];if(i)$(o,1,1,!0);else if(a){const l=T(c,.015,.3,.741,1.4418000000000002)*(1-p*.85)*P;l>.004&&E(n,l);const d=B(.95*.86,W,c),h=B(.95*.86,W*.94,c)*P;if(h>.004){const F=p===1?o:n.map((m,S)=>rt(m,o[S],p));ut(F),$(F,h,tt(d),!1),lt(F,h,d)}}else{const l=B(.018,.24,c)*P,d=tt(B(.1,W,c));$(o,l,d,!1),lt(o,l,d)}}return{rear:Y,core:D,major:a,time:c,divinity:f}}const vt=`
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
`,dt=`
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
`,pt=dt+`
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
`,gt=dt+`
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
`;function at(t,r){const e=new t.Texture(r);return e.wrapS=e.wrapT=t.ClampToEdgeWrapping,e.magFilter=e.minFilter=t.LinearFilter,e.generateMipmaps=!1,e.flipY=!0,e.premultiplyAlpha=!1,e.colorSpace=t.NoColorSpace,e.needsUpdate=!0,e}function ct(t,r){const e=new t.BufferGeometry,i=new Uint16Array(r*6),u=new t.BufferAttribute(new Float32Array(r*12),3).setUsage(t.DynamicDrawUsage),M=new t.BufferAttribute(new Float32Array(r*8),2).setUsage(t.DynamicDrawUsage),Y=new t.BufferAttribute(new Float32Array(r*16),4).setUsage(t.DynamicDrawUsage);for(let a=0;a<r;a++){const w=a*4;i.set([w,w+1,w+2,w,w+2,w+3],a*6)}e.setIndex(new t.BufferAttribute(i,1)),e.setAttribute("position",u),e.setAttribute("paint",Y),e.setAttribute("uv",M),e.setDrawRange(0,0);const N=[[-1,-1],[-1,1],[1,1],[1,-1]];return{geometry:e,update(a){const w=Math.min(a.length,r);for(let x=0;x<w;x++){const y=a[x],H=y.cell,c=H%4,R=H>>2,v=Math.cos(y.rotation),s=Math.sin(y.rotation),W=x*4;for(let j=0;j<4;j++){const[p,f]=N[j],b=p*y.w*.5,L=f*y.h*.5,q=W+j;u.setXYZ(q,y.x+v*b-s*L,y.y+s*b+v*L,0),M.setXY(q,(c*256+(p===-1?.5:255.5))/1024,1-(R*256+(f===-1?.5:255.5))/512),Y.setXYZW(q,y.color[0],y.color[1],y.color[2],y.alpha)}}if(e.setDrawRange(0,w*6),w>0)for(const x of[u,M,Y])x.clearUpdateRanges(),x.addUpdateRange(0,w*4*x.itemSize),x.needsUpdate=!0}}}function xt(t,r,{figure:e,atlas:i,guard:u}){if(!e||!i||!u)throw new Error("Divine VFX needs decoded character, atlas and guard");const M=at(t,e),Y=at(t,i),N=at(t,u),a=new t.Scene,w=new t.Camera,x=ct(t,40),y=ct(t,1),H=[{x:265,y:399,cell:4,rotation:0,w:0,h:0,alpha:0,color:[1,1,1]}];function c(p){const f=b=>({value:b});return new t.ShaderMaterial({vertexShader:vt,fragmentShader:p,uniforms:{figureBox:f(new t.Vector4),overlayBox:f(new t.Vector4),guardStep:f(new t.Vector2),floorY:f(1),ceilingY:f(0),dpr:f(1),figureMap:f(M),atlasMap:f(Y),guardMap:f(N),coreRadius:f(21.2),clockTime:f(.73),quality:f(1),majorPower:f(0),divinity:f(0)},transparent:!0,depthWrite:!1,depthTest:!1,toneMapped:!1,blending:t.NormalBlending,premultipliedAlpha:!1})}const R=c(gt),v=c(pt),s=new t.Mesh(x.geometry,R),W=new t.Mesh(y.geometry,v);s.frustumCulled=W.frustumCulled=!1,s.renderOrder=0,W.renderOrder=1,a.add(s,W);let j=!1;return{render(p){if(j)return null;const f=ht(p),b=p.figureRect,L=p.overlay,q=Math.max(.01,p.dpr||1),J=Math.min(b.y+b.h*.995,Number.isFinite(p.hudTop)?p.hudTop:1/0),K=(p.roomTop||0)+2/q;for(const g of[R,v]){const E=g.uniforms;E.figureBox.value.set(b.x,b.y,b.w,b.h),E.overlayBox.value.set(L.x,L.y,L.w,L.h),E.guardStep.value.set(2/(Math.max(1,b.w)*q),2/(Math.max(1,b.h)*q)),E.dpr.value=q,E.floorY.value=J,E.ceilingY.value=K,E.quality.value=p.tier==="low"?0:1}const{core:D}=f;R.uniforms.majorPower.value=f.major?1:0,R.uniforms.clockTime.value=f.time,R.uniforms.divinity.value=f.divinity,v.uniforms.clockTime.value=D.clock,v.uniforms.divinity.value=D.divinity,v.uniforms.coreRadius.value=D.r;const P=H[0];return P.color=D.color,P.w=P.h=D.r*2,P.alpha=Math.round(D.alpha*255)/255,x.update(f.rear),y.update(H),s.visible=f.rear.length!==0,r.render(a,w),f},dispose(){j||(j=!0,a.clear(),x.geometry.dispose(),y.geometry.dispose(),R.dispose(),v.dispose(),M.dispose(),Y.dispose(),N.dispose())}}}export{xt as createUnityDivineGPU,ht as sampleUnityDivineFrame};
