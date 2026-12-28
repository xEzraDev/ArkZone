/**
 * Ancient Bamboo Forest registered environment.
 *
 * Art measures 1536×1024 texels. Every point below is authored against the
 * inspected newly remade painting (top left, +x right, +y down), then converted
 * once to 3072×2048 logical world pixels. Player/monster feet are the anchors.
 * Collision uses the full source-registered 1536×1024 binary ground mask.
 * All runtime collision queries use collisionMask; no parallel coarse floor.
 * River, cliff faces, shrine structures, large rocks and dense bamboo are excluded.
 * The gate roof, entry fence and bridge rails use source-clipped regions of
 * the SAME background. Depth is expressed in world foot-Y coordinates.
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
// Re-traced source-clipped foreground woodwork in the smooth digital painting.
// Depth is derived from physical feet/base contact rather than raised silhouette.
// Connected rails are split into short registered pieces so y-sort remains local.
const occluders = Object.freeze([
  occluder('entry-gate-roof',945,[[49,820],[52,825],[64,829],[75,828],[86,822],
    [92,811],[94,800],[95,793],[98,792],[102,797],[104,803],[118,804],
    [132,801],[148,795],[162,788],[176,782],[179,777],[183,775],[186,780],
    [185,789],[194,797],[207,805],[219,810],[231,812],[234,809],[236,811],
    [238,816],[237,823],[230,831],[215,837],[200,842],[185,846],[168,851],
    [150,854],[137,853],[126,848],[116,843],[103,839],[90,835],[76,835],
    [63,834],[54,831],[49,826]]),
  occluder('entry-fence-post-1',980,[[230,947],[232,945],[236,945],[239,948],
    [239,977],[237,980],[231,978],[230,975]]),
  occluder('entry-fence-rail-1',969,[[239,954],[266,944],[266,950],[239,960]]),
  occluder('entry-fence-post-2',965,[[266,936],[268,933],[272,933],[275,936],
    [275,962],[273,965],[267,963]]),
  occluder('entry-fence-rail-2',954,[[275,942],[295,934],[295,940],[275,948]]),
  occluder('entry-fence-post-3',952,[[295,926],[297,923],[300,923],[303,926],
    [303,949],[301,952],[296,951]]),
  occluder('entry-fence-rail-3',943,[[303,932],[322,925],[322,931],[303,938]]),
  occluder('entry-fence-post-4',942,[[322,915],[324,912],[328,912],[330,915],
    [330,939],[328,942],[323,940]]),
  occluder('entry-fence-rail-4',934,[[330,924],[359,915],[359,921],[330,930]]),
  occluder('entry-fence-post-5',933,[[359,908],[361,905],[365,905],[368,908],
    [368,930],[366,933],[360,931]]),
  occluder('near-bridge-post-1',689,[[750,664],[752,662],[757,662],[760,664],
    [760,686],[758,689],[752,688],[750,685]]),
  occluder('near-bridge-beam-1a',682,[[760,662],[779,650],[779,654],[760,666]]),
  occluder('near-bridge-beam-1b',684,[[760,672],[779,659],[779,663],[760,676]]),
  occluder('near-bridge-post-2',675,[[779,639],[781,637],[787,637],[790,639],
    [790,671],[787,674],[781,674],[779,671]]),
  occluder('near-bridge-beam-2a',666,[[790,643],[812,633],[812,637],[790,647]]),
  occluder('near-bridge-beam-2b',669,[[790,651],[812,642],[812,646],[790,655]]),
  occluder('near-bridge-post-3',656,[[812,627],[814,625],[819,625],[822,628],
    [822,653],[819,656],[813,655],[812,652]]),
  occluder('near-bridge-beam-3a',650,[[822,629],[843,621],[843,625],[822,633]]),
  occluder('near-bridge-beam-3b',653,[[822,638],[843,629],[843,633],[822,642]]),
  occluder('near-bridge-post-4',645,[[843,617],[845,614],[849,614],[852,617],
    [852,640],[849,644],[844,643],[843,640]]),
  occluder('near-bridge-beam-4a',639,[[852,619],[874,611],[875,615],[852,623]]),
  occluder('near-bridge-beam-4b',641,[[852,627],[874,619],[875,623],[852,631]]),
  occluder('near-bridge-post-5',638,[[874,604],[877,602],[882,602],[885,604],
    [885,634],[882,637],[876,636],[874,633]])
]);

export const MAP_1 = Object.freeze({
  id:'ancient-bamboo-forest',name:'Ancient Bamboo Forest',
  width:3072,height:2048,entrance:point([143,968]),
  art:Object.freeze({
    background:'art/explore/bamboo-forest-smooth.webp',collisionMaskImage:'art/explore/bamboo-forest-smooth-walkable.png',textureWidth:1536,textureHeight:1024,
    width:3072,height:2048,occluders
  }),
  collisionMask:COLLISION_MASK,
  walkable:Object.freeze([]),
  obstacles:Object.freeze([]),zones,
  // Navigation paths also provide reliable QA waypoints; they do not
  // auto-drive the player. Exploration uses manual input.
  routes:Object.freeze({
    entranceToMeadow:points([[143,968],[304.5,908.5],[402.5,839.5],[420,744]]),
    meadowToRiverbank:points([[420,744],[590.5,744.5],[760.5,660.5],
      [863.5,615.5],[847,515]]),
    riverbankToTerrace:points([[847,515],[1017.5,527.5],[1106.5,480.5],
      [1092.5,433.5],[1181.5,375.5],[1156.5,345.5],[1120.5,323.5],[1174.5,223.5],[1201,216]])
  })
});

export const EXPLORE_MAP=MAP_1;
export default MAP_1;
