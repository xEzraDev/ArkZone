/**
 * Ancient Bamboo Forest registered environment.
 *
 * Art measures 1536×1024 texels. Every point below is authored against the
 * inspected original painting (top left, +x right, +y down), then converted
 * once to 3072×2048 logical world pixels. Player/monster feet are the anchors.
 * Navigation is a union of contiguous conservative ground polygons: river,
 * cliff faces, shrine structures, large rocks and dense bamboo are excluded.
 * The bridge rail uses clipped regions of the SAME background, not a duplicate
 * shifted texture. Depth is expressed in world foot-Y coordinates.
 */
const SCALE = 2;
const point = ([x,y]) => Object.freeze({x:x*SCALE,y:y*SCALE});
const points = (p) => Object.freeze(p.map(point));
const polygon = (id,p) => Object.freeze({id,points:points(p)});

// Continuous variable-width corridor along the painted trail and stone steps.
// Offset line intersections preserve corner width without creating separate
// disjoint colliders; the roundish ends sit inside the adjacent arena polygons.
function corridor(id, nodes) {
  const n = nodes.length;
  const side = (sign) => nodes.map(([x,y,w],i) => {
    const a=nodes[Math.max(0,i-1)], b=nodes[Math.min(n-1,i+1)];
    const d1=i===0?[b[0]-x,b[1]-y]:[x-a[0],y-a[1]];
    const d2=i===n-1?d1:[b[0]-x,b[1]-y];
    const len1=Math.hypot(...d1),len2=Math.hypot(...d2);
    const n1=[-d1[1]/len1,d1[0]/len1], n2=[-d2[1]/len2,d2[0]/len2];
    const dot=Math.max(.65,1+n1[0]*n2[0]+n1[1]*n2[1]);
    return [x+sign*w*(n1[0]+n2[0])/dot,y+sign*w*(n1[1]+n2[1])/dot];
  });
  const left=side(1),right=side(-1);
  return polygon(id,[...left,...right.reverse()]);
}

const entryTrail = [[73,1007,18],[143,968,21],[210,942,18],[278,916,15],[336,881,16],
  [394,862,14],[452,840,16],[520,819,17]];
const meadow = [[185,739],[205,688],[270,668],[362,655],[440,665],[532,675],
  [612,686],[665,711],[682,744],[653,783],[572,813],[487,822],[420,844],
  [339,839],[281,821],[239,802],[197,785]];
const eastTrail = [[510,799,18],[603,805,17],[659,791,15],[708,773,15],
  [739,754,15],[737,738,14],[712,719,15],[698,700,16],[710,675,17]];
const bridgeTrail = [[704,682,17],[718,666,17],[744,653,15],[773,640,16],
  [821,621,15],[865,608,16],[919,598,16],[975,588,15],
  [1030,574,17],[1084,558,17],[1130,541,16],[1154,520,15],
  [1149,505,15],[1125,486,15],[1091,467,17]];
const riverbank = [[556,510],[620,478],[707,456],[788,444],[885,439],[960,447],
  [1038,463],[1090,484],[1125,509],[1110,536],[1071,557],[1009,581],
  [943,591],[846,592],[766,573],[690,551],[618,537],[558,531]];
const stairs = [[1091,473,17],[1084,455,15],[1079,437,15],[1082,427,15],
  [1098,416,16],[1128,406,17],[1165,390,16],[1190,371,14],
  [1179,353,14],[1145,342,15],[1115,320,15],
  [1134,300,16],[1147,285,15],[1159,257,18]];
const terrace = [[901,185],[969,170],[1045,174],[1128,164],[1247,173],
  [1337,177],[1438,193],[1443,220],[1398,245],[1318,257],[1243,261],
  [1170,267],[1134,263],[1061,239],[1002,220],[922,211]];

function zone(id,name,species,center,rx,ry,p,spawns) {
  const centerPoint=point(center), shape=points(p);
  return Object.freeze({id,name,species,...centerPoint,radius:Math.max(rx,ry)*SCALE,
    radiusX:rx*SCALE,radiusY:ry*SCALE,points:shape,polygon:shape,spawns:points(spawns)});
}
const zones=Object.freeze([
  zone('boar-meadow','Spirit Boar Meadow','boar',[420,744],222,80,
    [[216,726],[244,687],[354,674],[440,683],[536,688],[612,711],[650,742],
      [619,783],[526,806],[422,813],[326,810],[246,786],[215,761]],
    [[272,734],[355,700],[427,766],[511,715],[594,758]]),
  zone('wolf-riverbank','Wolf Riverbank','wolf',[847,515],250,62,
    [[596,507],[666,477],[752,461],[844,451],[945,458],[1025,476],
      [1085,504],[1085,529],[1034,551],[943,573],[850,577],[749,559],
      [660,535],[599,523]],
    [[670,507],[752,488],[837,540],[930,484],[1018,530]]),
  zone('tiger-terrace','Tiger Shrine Terrace','tiger',[1201,216],267,42,
    [[938,193],[990,183],[1058,180],[1147,177],[1238,182],[1321,190],
      [1409,201],[1418,220],[1371,238],[1295,246],[1189,252],
      [1109,235],[1034,222],[970,215]],
    [[1006,204],[1099,204],[1200,220],[1304,215],[1380,220]])
]);

const occluder = (id,depthY,p) => Object.freeze({id,depthY:depthY*SCALE,points:points(p)});
// Hand-registered front-rail silhouettes, at original art-texel coordinates.
// Subtle conservative edge clips leave AA fringe from the base painting alone.
const occluders = Object.freeze([
  occluder('near-bridge-post-1',679,[[759,662],[761,661],[763,662],[764,666],[764,679],[759,680],[757,678],[757,666]]),
  occluder('near-bridge-beam-1',669,[[763,665],[778,651],[779,654],[764,669]]),
  occluder('near-bridge-post-2',669,[[778,635],[780,634],[785,634],[787,636],[787,667],[785,669],[780,669],[778,667]]),
  occluder('near-bridge-beam-2a',658,[[787,641],[811,632],[811,635],[787,645]]),
  occluder('near-bridge-beam-2b',661,[[787,652],[811,642],[811,645],[787,655]]),
  occluder('near-bridge-post-3',653,[[811,627],[813,626],[816,627],[818,629],[818,651],[816,653],[812,653],[811,651]]),
  occluder('near-bridge-beam-3a',646,[[818,630],[840,622],[840,625],[818,633]]),
  occluder('near-bridge-beam-3b',648,[[818,641],[840,633],[840,636],[818,644]]),
  occluder('near-bridge-post-4',642,[[840,617],[842,616],[846,616],[848,618],[848,640],[846,642],[842,642],[840,640]]),
  occluder('near-bridge-beam-4a',635,[[848,620],[871,612],[871,615],[848,623]]),
  occluder('near-bridge-beam-4b',638,[[848,631],[871,623],[871,626],[848,634]]),
  occluder('near-bridge-post-5',636,[[871,604],[873,602],[878,602],[880,604],[880,634],[877,636],[873,635],[871,633]])
]);

export const MAP_1 = Object.freeze({
  id:'ancient-bamboo-forest',name:'Ancient Bamboo Forest',
  width:3072,height:2048,entrance:point([143,968]),
  art:Object.freeze({
    background:'art/explore/bamboo-forest.webp',textureWidth:1536,textureHeight:1024,
    width:3072,height:2048,occluders
  }),
  walkable:Object.freeze([
    corridor('entrance-trail',entryTrail),polygon('meadow',meadow),
    corridor('meadow-to-bridge',eastTrail),corridor('bridge-and-riverbank-trail',bridgeTrail),
    polygon('riverbank',riverbank),corridor('stone-stairway',stairs),
    polygon('terrace',terrace)
  ]),
  obstacles:Object.freeze([]),zones,
  // Navigation paths also provide reliable QA waypoints; they do not
  // auto-drive the player. Exploration uses manual input.
  routes:Object.freeze({
    entranceToMeadow:points(entryTrail.map(p=>p.slice(0,2)).slice(1,-1).concat([[452,806],[420,744]])),
    meadowToRiverbank:points([[420,744],[510,799],...eastTrail.slice(1).map(p=>p.slice(0,2)),
      ...bridgeTrail.slice(1,6).map(p=>p.slice(0,2)),[902,599],[900,566],[847,515]]),
    riverbankToTerrace:points([[847,515],[1000,531],...bridgeTrail.slice(9).map(p=>p.slice(0,2)),...stairs.slice(1).map(p=>p.slice(0,2)),[1201,216]])
  })
});

export const EXPLORE_MAP=MAP_1;
export default MAP_1;
