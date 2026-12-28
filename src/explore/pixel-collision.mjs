/**
 * Pixel-registered source-mask queries. A set texel represents its complete
 * half-open source-pixel square, at the map's uniform logical scale.
 * Row RLE is decoded once, then all queries visit only the affected rows.
 */
const cache=new WeakMap();
const TOL=1e-8;
export function decodeCollisionMask(mask){
  if(!mask||typeof mask!=='object')throw new TypeError('Missing Explore collision mask');
  if(cache.has(mask))return cache.get(mask);
  const {width,height,scale,rows}=mask;
  if(!Number.isInteger(width)||width<1||width>65535||!Number.isInteger(height)||height<1||height>65535||!Number.isFinite(scale)||scale<=0||typeof rows!=='string')
    throw new TypeError('Invalid Explore collision mask registration');
  const raw=atob(rows);
  if(raw.length%2)throw new RangeError('Truncated Explore collision mask word');
  const data=new Uint16Array(raw.length/2);
  for(let i=0;i<data.length;i++)data[i]=raw.charCodeAt(i*2)|(raw.charCodeAt(i*2+1)<<8);
  const offsets=new Uint32Array(height+1);
  let j=0;
  for(let y=0;y<height;y++){
    if(j>=data.length)throw new RangeError('Missing Explore mask row '+y);
    const count=data[j++],limit=j+count*2;
    offsets[y]=j;
    if(limit>data.length)throw new RangeError('Truncated Explore mask row '+y);
    let last=-1;
    while(j<limit){
      const start=data[j++],end=data[j++];
      if(start<=last||end<=start||end>width)throw new RangeError('Invalid Explore mask run in row '+y);
      last=end;
    }
  }
  if(j!==data.length)throw new RangeError('Trailing bytes in Explore mask');
  offsets[height]=j+1; // each prior row ends just before the next row count.
  const result={width,height,scale,data,offsets};
  cache.set(mask,result);return result;
}

/** Closed extent coverage within a single row. A zero-width extent is a
 * point and follows half-open pixel ownership, including at integer edges. */
function runCovers(grid,row,left,right){
  if(row<0||row>=grid.height)return false;
  const {data,offsets,scale}=grid,a=offsets[row],b=offsets[row+1]-1;
  const x0=left/scale,x1=right/scale;
  let lo=0,hi=(b-a)/2;
  while(lo<hi){
    const m=(lo+hi)>>>1;
    if(data[a+2*m]<=x0+TOL)lo=m+1;else hi=m;
  }
  const i=a+2*(lo-1);
  if(i<a)return false;
  const start=data[i],end=data[i+1];
  if(x0<start-TOL)return false;
  return x1-x0<TOL?x0<end:x1<=end+TOL;
}
function pointCovers(grid,x,y){
  return x>=0&&y>=0&&x<grid.width*grid.scale&&y<grid.height*grid.scale&&runCovers(grid,Math.floor(y/grid.scale),x,x);
}
function gap(y,l,h){return Math.max(0,l-y,y-h);}
export function maskContainsPoint(mask,x,y,r=0){
  if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(r)||r<0)return false;
  const a=decodeCollisionMask(mask),s=a.scale;
  if(r===0)return pointCovers(a,x,y);
  if(x-r<0||y-r<0||x+r>a.width*s||y+r>a.height*s)return false;
  const rr=r*r,first=Math.max(0,Math.floor((y-r)/s)),last=Math.min(a.height-1,Math.floor((y+r)/s));
  for(let row=first;row<=last;row++){
    const d=gap(y,row*s,(row+1)*s);
    if(d>=r)continue; // tangency does not overlap the row interior
    const dx=Math.sqrt(Math.max(0,rr-d*d));
    if(!runCovers(a,row,x-dx,x+dx))return false;
  }
  return true;
}

/**
 * Exact continuous capsule test, not endpoint sampling.
 *
 * For each horizontal pixel strip, the capsule intersected with that strip
 * is convex. Its projection onto X is a single interval. Compute its min
 * and max analytically at clipped t endpoints, strip crossings and circle-
 * arc extrema, then require that interval to lie inside one walkable run.
 * Cost = only the intersected rows and a binary search per row. No GPU read,
 * no per-RAF image scan, no skipped one-texel gaps or diagonal corner leaks.
 */
export function maskContainsSegment(mask,x0,y0,x1,y1,r=0){
  if(![x0,y0,x1,y1,r].every(Number.isFinite)||r<0)return false;
  if(x0===x1&&y0===y1)return maskContainsPoint(mask,x0,y0,r);
  const a=decodeCollisionMask(mask),s=a.scale,dx=x1-x0,dy=y1-y0;
  if(Math.min(x0,x1)-r<0||Math.min(y0,y1)-r<0||Math.max(x0,x1)+r>a.width*s||Math.max(y0,y1)+r>a.height*s)return false;
  if(r===0&&(!pointCovers(a,x0,y0)||!pointCovers(a,x1,y1)))return false;
  const yMin=Math.min(y0,y1),yMax=Math.max(y0,y1),rr=r*r;
  const first=Math.max(0,Math.floor((yMin-r)/s)),last=Math.min(a.height-1,Math.floor((yMax+r)/s));
  if(Math.abs(dy)<1e-12){
    for(let row=first;row<=last;row++){
      const d=gap(y0,row*s,(row+1)*s);
      if(r>0&&d>=r)continue;
      if(r===0&&row!==Math.floor(y0/s))continue;
      const h=Math.sqrt(Math.max(0,rr-d*d));
      if(!runCovers(a,row,Math.min(x0,x1)-h,Math.max(x0,x1)+h))return false;
    }
    return true;
  }
  const critical=r*dx/Math.hypot(dx,dy)*(dy>0?1:-1);
  for(let row=first;row<=last;row++){
    const low=row*s,high=low+s;
    // Ignore strips that only touch the outermost circle tangent.
    if(r>0&&(high<=yMin-r||low>=yMax+r))continue;
    const tA=(low-r-y0)/dy,tB=(high+r-y0)/dy;
    const start=Math.max(0,Math.min(tA,tB)),end=Math.min(1,Math.max(tA,tB));
    if(start>end+TOL)continue;
    let left=Infinity,right=-Infinity;
    const ev=t=>{
      if(t<start-TOL||t>end+TOL)return;
      t=Math.max(start,Math.min(end,t));
      const xx=x0+dx*t,yy=y0+dy*t,d=gap(yy,low,high);
      const h=Math.sqrt(Math.max(0,rr-d*d));
      left=Math.min(left,xx-h);right=Math.max(right,xx+h);
    };
    ev(start);ev(end);
    ev((low-y0)/dy);ev((high-y0)/dy);
    ev((low+critical-y0)/dy);ev((low-critical-y0)/dy);
    ev((high+critical-y0)/dy);ev((high-critical-y0)/dy);
    if(left!==Infinity&&!runCovers(a,row,left,right))return false;
  }
  return true;
}

export function validateCollisionRegistration(map){
  if(!map.collisionMask)return;
  const data=decodeCollisionMask(map.collisionMask);
  if(data.width*data.scale!==map.width||data.height*data.scale!==map.height)
    throw new RangeError('Explore collision mask must exactly align with map dimensions');
}
