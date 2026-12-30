import test from 'node:test';
import assert from 'node:assert/strict';
import {planInkMarks,screenBodyRect,inkNumberPosition} from '../src/explore/readability.mjs';
const make=(id,x=160,y=140,player=false,hp=70,maxHp=100)=>({entity:{id,hp,maxHp,dead:false},isPlayer:player,body:{x:x-15,y:y-10,w:30,h:55},anchorX:x,anchorY:y,footX:x,footY:y+52,name:player?'You':'Spirit Tiger',nameWidth:54});
const intersection=(a,b)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
test('crowded five-beast encounter keeps player and actual target names, all exact individual health, no full-label overlap',()=>{
 const items=[make('player',160,140,true,85,100),...Array.from({length:5},(_,i)=>make('tiger-'+i,160,140,false,20+i*8,84))];
 const p=planInkMarks(items,{width:390,height:664,targetId:'tiger-2',top:90,bottom:20});
 assert.equal(p.visibleActors,6);assert.equal(p.fullNames,2);assert.equal(p.microHealth,4);assert.equal(p.targetId,'tiger-2');
 assert.equal(p.marks.length,6);assert.equal(p.marks[0].kind,'player');assert.equal(p.marks[1].kind,'target');
 assert.ok(p.marks.every(m=>m.health===items.find(x=>x.entity.id===m.id).entity.hp/items.find(x=>x.entity.id===m.id).entity.maxHp));
 for(let i=0;i<p.marks.length;i++)for(let j=i+1;j<p.marks.length;j++)assert.equal(intersection(p.marks[i].rect,p.marks[j].rect),0,[p.marks[i],p.marks[j]]);
 assert.deepEqual(p,planInkMarks(items,{width:390,height:664,targetId:'tiger-2',top:90,bottom:20}));
});
test('offscreen and dead actors do not clutter the viewport; passive nearest focus cannot falsely become attack target',()=>{
 const items=[make('player',100,140,true),make('wolf',132,140),make('far',-1000,500),{...make('dead',100,140),entity:{id:'dead',hp:0,maxHp:84,dead:true}}];
 const p=planInkMarks(items,{width:390,height:664,targetId:'far',top:70,bottom:15});
 assert.equal(p.targetId,null);assert.equal(p.focusId,'wolf');assert.deepEqual(p.marks.map(m=>m.id),['player','wolf']);assert.equal(p.marks[1].kind,'focus');
});
test('true projected source crop and flip use the exact root, never the collision circle or guessed silhouette',()=>{
 const sprite={drawX:200,drawY:240},variant={frame:{w:80,h:120,pivotX:26,pivotY:102},scale:1.2},c={x:100,y:150,scale:.82};
 const a=screenBodyRect(sprite,variant,false,c),b=screenBodyRect(sprite,variant,true,c);
 assert.equal(a.w,b.w);assert.equal(a.h,b.h);assert.equal(a.y,b.y);
 assert.ok(Math.abs(a.x+26*1.2*.82-(200-100)*.82)<1e-8);assert.ok(Math.abs(b.x+(80-26)*1.2*.82-(200-100)*.82)<1e-8);
});
test('compact damage positions are deterministic, bounded and tied to the actual mark rather than covering chest center',()=>{
 const p=planInkMarks([make('player',100,220,true),make('tiger-0',120,220)],{width:390,height:664,targetId:'tiger-0',top:70});
 const mark=p.marks[1],e={kind:'damage',entityId:'tiger-0'};
 const a=inkNumberPosition(e,100,mark,[120,200],390,664,70),b=inkNumberPosition(e,600,mark,[120,200],390,664,70);
 assert.ok(a[1]<mark.rect.y&&b[1]<a[1]&&a[0]!==mark.rect.x+mark.rect.w/2);assert.deepEqual(a,inkNumberPosition(e,100,mark,[120,200],390,664,70));
});

test('a target plaque at chest height yields to a visible adjacent lane instead of covering the hero',()=>{
 const h=make('player',150,145,true),e=make('wolf',147,168);h.body={x:136,y:151,w:43,h:88};
 const p=planInkMarks([h,e],{width:390,height:664,targetId:'wolf',top:90,bottom:20});
 assert.equal(intersection(p.marks.find(x=>x.id==='wolf').rect,h.body),0);
 assert.equal(intersection(p.marks[0].rect,p.marks[1].rect),0);
});
