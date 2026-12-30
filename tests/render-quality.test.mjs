import {observeExploreRetinaHeadroom} from '../src/render-quality.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {renderQuality,exploreRenderQuality,allowSoftwareRendering,preferHardwareContext,isSoftwareWebGL} from '../src/render-quality.mjs';
test('weak and constrained devices bound real pixels and pace interaction; missing hints are conservative',()=>{
  const weak=renderQuality({width:390,height:844,dpr:3,deviceMemory:2,hardwareConcurrency:8});
  assert.equal(weak.tier,'low');assert.equal(weak.dpr,1);assert.equal(weak.interactiveHz,30);assert.equal(weak.idleHz,10);
  const desktop=renderQuality({width:1366,height:768,dpr:2,deviceMemory:8,hardwareConcurrency:12});assert.equal(desktop.tier,'high');assert.ok(desktop.dpr<=1.75);assert.equal(desktop.interactiveHz,120);
  const unknown=renderQuality({width:390,height:844,dpr:3});assert.equal(unknown.tier,'balanced');assert.equal(unknown.dpr,1.5);assert.equal(unknown.interactiveHz,60);
  assert.equal(renderQuality({width:390,height:844,dpr:3,hardwareConcurrency:4}).tier,'low');
  assert.equal(renderQuality({width:390,height:844,dpr:3,deviceMemory:16,hardwareConcurrency:16,slow:true}).tier,'low');
  for(const hint of [{deviceMemory:2},{},{deviceMemory:16,hardwareConcurrency:16}])for(const [width,height] of [[320,568],[844,390],[1919,970],[3840,2160]]){
    const result=renderQuality({width,height,dpr:3,...hint});assert.ok(Math.round(width*result.dpr)*Math.round(height*result.dpr)<=result.pixelBudget+Math.max(width,height),'backing pixel budget');
    assert.ok(result.idleHz<result.interactiveHz);
  }
  assert.ok(renderQuality({width:5000,height:1000,dpr:2,deviceMemory:16,hardwareConcurrency:16,maxTextureSize:2048}).dpr*5000<=2048);
});
test('production prefers hardware without forcing a software implementation; explicit QA can render SwiftShader',()=>{
  const p=s=>new URLSearchParams(s);assert.equal(allowSoftwareRendering(p('')),false);assert.equal(allowSoftwareRendering(p('sceneRenderer=paint')),false);assert.equal(allowSoftwareRendering(p('gpuQA=1')),true);assert.equal(allowSoftwareRendering(p('sceneRenderer=three')),true);assert.equal(allowSoftwareRendering(p('qiRenderer=webgl')),true);
  assert.equal(preferHardwareContext(p('')).failIfMajorPerformanceCaveat,true);assert.equal(preferHardwareContext(p('gpuQA=1')).failIfMajorPerformanceCaveat,false);
  const gl=name=>({RENDERER:2,getExtension:()=>({UNMASKED_RENDERER_WEBGL:1}),getParameter:()=>name});
  for(const name of ['ANGLE (Google, Vulkan SwiftShader Device)','llvmpipe','Microsoft Basic Render Driver','Software Renderer'])assert.equal(isSoftwareWebGL(gl(name)),true);
  for(const name of ['ANGLE (Intel UHD Graphics)','Apple M1','Mesa Radeon RX','WebKit WebGL'])assert.equal(isSoftwareWebGL(gl(name)),false);
  assert.equal(isSoftwareWebGL({getExtension(){throw Error('private')}}),false);
});
test('compact touch Explore spends the existing pixel budget on native Retina detail, not bigger logical art',()=>{
  const low11=exploreRenderQuality({width:414,height:644,dpr:2,touch:true,deviceMemory:8,hardwareConcurrency:4});
  const low13=exploreRenderQuality({width:390,height:596,dpr:3,touch:true,deviceMemory:8,hardwareConcurrency:4});
  assert.equal(low11.dpr,2);assert.equal(low13.dpr,2.25);assert.equal(low13.tier,'low');assert.equal(low13.interactiveHz,30);
  const balanced13=exploreRenderQuality({width:390,height:596,dpr:3,touch:true,hardwareConcurrency:6});
  assert.equal(balanced13.dpr,3);assert.equal(balanced13.interactiveHz,60);
  for(const profile of [{deviceMemory:2},{},{deviceMemory:16,hardwareConcurrency:16}])
    for(const [width,height] of [[320,568],[390,596],[430,840],[844,390],[568,320]]){
      const q=exploreRenderQuality({width,height,dpr:3,touch:true,...profile});
      assert.ok(q.dpr<=3);assert.ok(Math.ceil(width*q.dpr)*Math.ceil(height*q.dpr)<=q.pixelBudget);
    }
  const desktop={width:1366,height:768,dpr:1.5,deviceMemory:4,hardwareConcurrency:4,touch:false};
  assert.deepEqual(exploreRenderQuality(desktop),renderQuality(desktop));
  const largeTouch={...desktop,width:1024,height:768,touch:true,dpr:2};
  assert.deepEqual(exploreRenderQuality(largeTouch),renderQuality(largeTouch));
  const limited=exploreRenderQuality({width:430,height:840,touch:true,dpr:3,maxTextureSize:1024});
  assert.ok(limited.dpr*840<=1024);
});


test('compact Retina backs off only after sustained real headroom misses and never changes gameplay/target cadence',()=>{
 const max={retinaCompact:true,dpr:2.25,interactiveHz:30};let state=null,cap=null;
 for(let t=0;t<800;t+=54){let x=observeExploreRetinaHeadroom(state,t,max);state=x.state;assert.equal(x.cap,null);}
 // A long suspended/hidden frame clears accumulated misses.
 let x=observeExploreRetinaHeadroom(state,2000,max);state=x.state;assert.equal(x.cap,null);
 for(let t=2039;t<5000;t+=39){x=observeExploreRetinaHeadroom(state,t,max);state=x.state;if(x.cap!==null){cap=x.cap;break;}}
 assert.ok(cap>=1.5&&cap<2.25);
 const adjusted={...max,dpr:cap};for(let t=5200;t<8500;t+=33.333){x=observeExploreRetinaHeadroom(state,t,adjusted);state=x.state;assert.equal(x.cap,null);}
 assert.equal(adjusted.interactiveHz,30);
 assert.equal(observeExploreRetinaHeadroom(null,10,{...max,retinaCompact:false}).cap,null);
 assert.equal(observeExploreRetinaHeadroom(state,9000,{...max,dpr:1.5}).cap,null);
});
