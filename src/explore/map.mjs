/**
 * Ancient Bamboo Forest registered environment.
 *
 * Art measures 1536×1024 texels. Every point below is authored against the
 * inspected original painting (top left, +x right, +y down), then converted
 * once to 3072×2048 logical world pixels. Player/monster feet are the anchors.
 * Collision uses the full source-registered 1536×1024 binary ground mask.
 * All runtime collision queries use collisionMask; no parallel coarse floor.
 * River, cliff faces, shrine structures, large rocks and dense bamboo are excluded.
 * The bridge rail uses clipped regions of the SAME background, not a duplicate
 * shifted texture. Depth is expressed in world foot-Y coordinates.
 */
import { COLLISION_MASK } from './map-collision.mjs';

const SCALE = 2;
const point = ([x,y]) => Object.freeze({x:x*SCALE,y:y*SCALE});
const points = (p) => Object.freeze(p.map(point));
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
  collisionMask:COLLISION_MASK,
  walkable:Object.freeze([]),
  obstacles:Object.freeze([]),zones,
  // Navigation paths also provide reliable QA waypoints; they do not
  // auto-drive the player. Exploration uses manual input.
  routes:Object.freeze({
    entranceToMeadow:points([[143,968],[303.5,906.5],[399.5,828.5],[420,744]]),
    meadowToRiverbank:points([[420,744],[580.5,744.5],[740.5,666.5],
      [855.5,614.5],[847,515]]),
    riverbankToTerrace:points([[847,515],[1007.5,517.5],[1100.5,475.5],
      [1098.5,423.5],[1167.5,383.5],[1172.5,355.5],[1116.5,317.5],[1201,216]])
  })
});

export const EXPLORE_MAP=MAP_1;
export default MAP_1;
