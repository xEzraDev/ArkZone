// Renderer-only colors from the supplied Qi Bar VFX reference. Aspect changes
// never select a gameplay school, change a Qi balance, or initiate an effect.
export const DEFAULT_QI_ASPECT = 'jade';
const SHADER_KEYS = ['deep','mid','bright','highlight','accent'];
const freezeRecord = value => Object.freeze(Object.fromEntries(
  Object.entries(value).map(([k,v]) => [k,Array.isArray(v)?Object.freeze(v):v])
));
function makePalette(values, jade=false){
  const shader=freezeRecord(Object.fromEntries(SHADER_KEYS.map((key,i)=>[key,values[i]])));
  const color=(name,alpha=1)=>'rgba('+shader[name].map(v=>Math.round(v*255)).join(',')+','+alpha+')';
  const fluid=jade?['#123c37','#378b75','#a5e9b6','#5cae88','#143d35']:
    [color('deep'),color('mid'),color('bright'),color('mid'),color('deep')];
  const css=freezeRecord(jade?{
    fluid,veins:['#f7de92','#8ee4c4'],front:'#faffdb',glow:'#a6f8dc',
    surge:['#ffd78400','#e2fbe3b8','#fffbdf','#ffd78400'],
    smoke:['#f7de96','#c2ffe7'],spark:['#f4d599','#d3fff2'],core:'#fbffe8',
    arc:['#84eec6','#fffbe1'],dom:'linear-gradient(180deg,#b0dcc1,#74b18e 34%,#315c4c 95%)'
  }:{
    fluid,veins:[color('accent'),color('bright')],front:color('highlight'),glow:color('bright'),
    surge:[color('accent',0),color('bright',.72),color('highlight'),color('accent',0)],
    smoke:[color('accent'),color('bright')],spark:[color('accent'),color('bright')],core:color('highlight'),
    arc:[color('bright'),color('highlight')],
    dom:'linear-gradient(180deg,'+color('bright')+','+color('mid')+' 34%,'+color('deep')+' 95%)'
  });
  return Object.freeze({shader,css});
}
export const QI_ASPECTS = Object.freeze({
  jade:makePalette([[.02,.09,.08],[.14,.64,.50],[.68,.98,.86],[1,.96,.78],[.95,.82,.42]],true),
  gold:makePalette([[.11,.05,.01],[.80,.46,.07],[1,.84,.34],[1,.99,.88],[1,.66,.16]]),
  azure:makePalette([[.015,.05,.14],[.10,.48,.92],[.55,.90,1],[.94,.99,1],[.42,.78,1]]),
  crimson:makePalette([[.09,.012,.02],[.68,.09,.13],[1,.36,.20],[1,.88,.62],[1,.56,.15]]),
  void:makePalette([[.04,.015,.10],[.44,.16,.78],[.82,.56,1],[.98,.92,1],[.96,.48,.86]])
});
// The guide uses "amber" while the supplied demo calls its warm palette "gold".
export function resolveQiAspect(key){
  if(key==='amber')return 'gold';
  return typeof key==='string'&&Object.hasOwn(QI_ASPECTS,key)?key:null;
}
