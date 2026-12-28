import test from 'node:test';
import assert from 'node:assert/strict';
import {access,readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {EXPLORE_ART} from '../src/explore/art.mjs';
import {decodeImage,preloadArt,preparedArt,REQUIRED_ART,OPTIONAL_ART,RELEASE_ART} from '../src/asset-loading.mjs';

const tick=()=>new Promise(r=>setImmediate(r));
function deferred(){let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j});return {promise,resolve,reject};}
const base='https://example.invalid/ArkZone/';

test('required art exists and covers both scenes, transparent frame, actions, and no retired panel', async()=>{
  assert.equal(REQUIRED_ART.length,15);
  assert.equal(REQUIRED_ART.length,new Set(REQUIRED_ART).size,'duplicate asset');
  for(const key of ['art/abode/city.jpg','art/abode/cave-match.webp','art/abode/plaque-jade.webp','art/interior/cave-portrait.jpg','art/interior/cave.webp','art/interior/back.webp','art/interior/qi-frame-thin.webp','art/interior/qi-cavity-thin.webp','art/interior/cultivate-button-ink.webp','art/interior/breakthrough-button-ink.webp','art/hud/bottom-rail.webp','art/hud/circle.webp','art/hud/circle-empty.webp','art/hud/spirit-stones.webp'])assert.ok(REQUIRED_ART.includes(key),key);
  for(const retired of ['city-sky','city-distant','city-middle','city-near-west','city-near-east','city-deck','fore-match'])assert.ok(!RELEASE_ART.includes('art/abode/'+retired+'.webp'),retired);
  assert.ok(!REQUIRED_ART.includes('art/interior/panel.webp'));
  assert.ok(!REQUIRED_ART.includes('art/hud/bar.webp'));
  assert.ok(!REQUIRED_ART.includes('art/abode/plaque.webp'));
  assert.ok(!REQUIRED_ART.includes('art/abode/city-near.webp'),'old shared near texture retired');
  assert.ok(!REQUIRED_ART.includes('art/interior/qi-frame.webp'));
  assert.ok(!REQUIRED_ART.includes('art/interior/qi-frame-new.webp'));
  assert.ok(!REQUIRED_ART.includes('art/interior/qi-cavity-mask.webp'));
  assert.ok(!REQUIRED_ART.includes('art/interior/qi-frame-long.webp'));
  assert.ok(!REQUIRED_ART.includes('art/interior/qi-cavity-long.webp'));
  assert.ok(!REQUIRED_ART.includes('art/interior/breakthrough-button.webp'));
  assert.ok(!REQUIRED_ART.includes('art/interior/breakthrough-button-jade.webp'));
  assert.ok(!REQUIRED_ART.includes('art/interior/cultivate-button.webp'));
  await Promise.all(REQUIRED_ART.map(path=>access(new URL('../public/'+path,import.meta.url))));
});
test('the exact standing character is an optional lossless RGBA release asset, not city startup art',async()=>{
  assert.deepEqual(OPTIONAL_ART,['art/character/standing.webp']);
  assert.equal(REQUIRED_ART.length,15);assert.ok(!REQUIRED_ART.includes(OPTIONAL_ART[0]));
  assert.deepEqual(RELEASE_ART,[...REQUIRED_ART,...OPTIONAL_ART,'art/vfx/divine-atlas.png','art/vfx/meditator-guard.png',...EXPLORE_ART]);assert.equal(new Set(RELEASE_ART).size,18+EXPLORE_ART.length);
  assert.ok(EXPLORE_ART.length>1);assert.ok(EXPLORE_ART.every(p=>!REQUIRED_ART.includes(p)));
  const b=await readFile(new URL('../public/'+OPTIONAL_ART[0],import.meta.url));
  assert.equal(b.length,459890);assert.equal(createHash('sha256').update(b).digest('hex'),'9db34bd99fd9b62f6e29c06420707975563a37438a3bcdbc8c1195a1d4071010');
  assert.equal(b.toString('ascii',8,16),'WEBPVP8L');assert.equal(b[20],0x2f);const size=b.readUInt32LE(21);
  assert.equal((size&0x3fff)+1,480);assert.equal(((size>>>14)&0x3fff)+1,1152);assert.equal((size>>>28)&1,1);
});
test('original and extended Qi frame and masks match the approved lossless textures',async()=>{
  for(const [path,length,sha] of [
   ['qi-frame-new.webp',104354,'efdd90b147288dc2788f34f6f5a47e4cbc76bdc8f8a71ec207a52425081bc9a0'],
   ['qi-cavity-mask.webp',5834,'5e0db4383ba3154e88e426029aae6fa0ca07378bb6662472e9dce9035c4ff1b5'],
   ['qi-frame-long.webp',108058,'88955946a31e67e59d92b2b3f6316bf9d56160445b3636b5ea687a2ceb5bb664'],
   ['qi-cavity-long.webp',5978,'ed648f480ec3eb51950987d496086eb49647302005512132ce73af5041a223dd'],
   ['qi-frame-thin.webp',82658,'f36196e458e01a4129f193c4519e41f5a75fcfcca33b033907ce9d5571d13a65'],
   ['qi-cavity-thin.webp',8154,'1fc344d5cb5310b65ca8dcfbbb6c1f2d88c2b906df1921bf76cda61c972d29d9']
  ]){
   const bytes=await readFile(new URL('../public/art/interior/'+path,import.meta.url));
   assert.equal(bytes.length,length,path);assert.equal(createHash('sha256').update(bytes).digest('hex'),sha,path);
  }
});
test('both approved action plaques are exact 3:1 lossless transparent derivatives',async()=>{
  for(const [path,length,sha] of [
    ['cultivate-button-ink.webp',113358,'d0d3cddeaefdb3c72fc2c31b019927031bece80ba97681ff0fd1893e8ecc9a69'],
    ['breakthrough-button-ink.webp',123308,'e8a9edd61108bf636ef9ad6dac799c344bd097ba8c735e5b481aa9ad9642c8f5'],
  ]){
    const bytes=await readFile(new URL('../public/art/interior/'+path,import.meta.url));
    assert.equal(bytes.length,length,path);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),sha,path);
    assert.equal(bytes.toString('ascii',8,16),'WEBPVP8L',path);
    assert.equal(bytes[20],0x2f,path);
    const dimensions=bytes.readUInt32LE(21);
    assert.equal((dimensions&0x3fff)+1,768,path);
    assert.equal(((dimensions>>>14)&0x3fff)+1,256,path);
    assert.equal((dimensions>>>28)&1,1,'alpha-bearing lossless webp');
  }
});
test('owner HUD ring, trim and crystal are lossless mobile-sized alpha derivatives',async()=>{
  for(const [path,size,length,sha] of [
    ['circle.webp',512,190158,'a0f22a8a2ebe0d8bdbe40841a81e2b259f4e5d7cd39c61b3ab250b4e6d545ae4'],
    ['circle-empty.webp',384,56016,'d8d4b1a00a3c8661d81ffd5338920c24f5fabcb605ff5e8309da4fce75502a5b'],
    ['spirit-stones.webp',192,32950,'600160db1210ab406e6839bb4ca0c99f5ecb2264098287ee1e927d3727d8effa'],
  ]){
    const bytes=await readFile(new URL('../public/art/hud/'+path,import.meta.url));
    assert.equal(bytes.length,length,path);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),sha,path);
    assert.equal(bytes.toString('ascii',8,16),'WEBPVP8L',path);
    const dimensions=bytes.readUInt32LE(21);
    assert.equal((dimensions&0x3fff)+1,size,path);
    assert.equal(((dimensions>>>14)&0x3fff)+1,size,path);
    assert.equal((dimensions>>>28)&1,1,'alpha-bearing lossless webp');
  }
});
test('header WOFF2 is the supplied OFL face and personal-use body typeface stays local',async()=>{
  const folder=new URL('../public/fonts/',import.meta.url);
  assert.deepEqual((await readdir(folder)).sort(),['ma-shan-zheng-OFL.txt','ma-shan-zheng-latin.woff2'].sort());
  const bytes=await readFile(new URL('ma-shan-zheng-latin.woff2',folder));
  assert.equal(bytes.length,12488);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),'23578f412c173b6ca8e5b6aa9de31b67a0f821599d38c3050748051ed9832b5e');
  const ofl=await readFile(new URL('ma-shan-zheng-OFL.txt',folder),'utf8');
  assert.ok(ofl.includes('SIL OPEN FONT LICENSE Version 1.1'));
  const css=await readFile(new URL('../src/ui.css',import.meta.url),'utf8');
  assert.ok(css.includes("src:local('ComicNeueSansID')"));
  assert.ok(!/url\([^)]*ComicNeueSansID/i.test(css),'personal-use font must never be fetched or released');
});
test('bounded requests, monotone count of actually ready art, GitHub Pages path and no duplicate fetch', async()=>{
  const releases=[], requested=[], events=[], cache=new Map();
  const load=url=>{requested.push(url);const gate=deferred();releases.push(gate);return gate.promise};
  const pending=preloadArt(base,{paths:['art/a','art/b','art/a','art/c'],cache,load,limit:2,onProgress:x=>events.push(x)});
  assert.deepEqual(requested,[base+'art/a',base+'art/b']);
  assert.deepEqual(events,[{done:0,total:3}]);
  releases[1].resolve('b');await tick();assert.equal(requested.at(-1),base+'art/c');assert.equal(events.at(-1).done,1);
  releases[0].resolve('a');releases[2].resolve('c');
  assert.deepEqual(await pending,{done:3,total:3});
  assert.deepEqual(events.map(x=>x.done),[0,1,2,3]);assert.equal(cache.get(base+'art/b'),'b');
});
test('an unavailable required image blocks completion; retry reuses every success and can fill missing assets', async()=>{
  const pre='https://retry.invalid/ArkZone/', a='a.png',b='b.png';const requested=[], progress=[];
  const firstImage={id:1}, secondImage={id:2};
  await assert.rejects(preloadArt(pre,{paths:[a,b],load:async x=>{requested.push(x);if(x.endsWith(b))throw Error('network');return firstImage},onProgress:x=>progress.push(x.done)}),error=>error.assets.length===1&&error.assets[0]===b);
  assert.equal(preparedArt(pre+a),firstImage);assert.equal(preparedArt(pre+b),undefined);assert.deepEqual(progress,[0,1]);
  progress.length=0;
  await preloadArt(pre,{paths:[a,b],load:async x=>{requested.push(x);return secondImage},onProgress:x=>progress.push(x.done)});
  assert.deepEqual(requested,[pre+a,pre+b,pre+b]);assert.deepEqual(progress,[1,2]);assert.equal(preparedArt(pre+b),secondImage);
});
test('image load event alone is insufficient: decode and both dimensions must succeed',async()=>{
  const gate=deferred();let decoded=false;
  const img={naturalWidth:3,naturalHeight:4,set src(x){queueMicrotask(()=>this.onload())},decode(){return gate.promise}};
  const p=decodeImage('art',{makeImage:()=>img,timeout:2000}).then(x=>{decoded=true;return x});
  await tick();assert.equal(decoded,false);gate.resolve();assert.equal(await p,img);assert.equal(img.onload,null);assert.equal(img.onerror,null);
  const zero={naturalWidth:1,naturalHeight:0,set src(x){queueMicrotask(()=>this.onload())}};await assert.rejects(decodeImage('bad',{makeImage:()=>zero,timeout:100}),/decoded/);
  const corrupt={...zero,set src(x){queueMicrotask(()=>this.onload())},decode(){return Promise.reject(Error('corrupt'))}};
  await assert.rejects(decodeImage('corrupt',{makeImage:()=>corrupt,timeout:100}),/decoded/);
});
test('a stalled or broken request returns a retryable error rather than blocking forever',async()=>{
  const broken={set src(x){queueMicrotask(()=>this.onerror())}};
  await assert.rejects(decodeImage('bad',{makeImage:()=>broken,timeout:200}),/unavailable/);
  const stalled={};await assert.rejects(decodeImage('slow',{makeImage:()=>stalled,timeout:4}),/timed out/);assert.equal(stalled.onload,null);assert.equal(stalled.onerror,null);
});
