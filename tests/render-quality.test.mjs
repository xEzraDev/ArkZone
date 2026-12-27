import test from 'node:test';
import assert from 'node:assert/strict';
import {renderQuality,allowSoftwareRendering,preferHardwareContext,isSoftwareWebGL} from '../src/render-quality.mjs';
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
