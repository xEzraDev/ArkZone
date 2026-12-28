import {MAP_1} from './map.mjs';
import {EXPLORE_SPRITES} from './sprites.mjs';
// Publish exactly the scene's optional runtime images. Never add them to the
// city startup gate; they are decoded when an expedition starts.
const paths=new Set([MAP_1.art.background]);
for(const actor of Object.values(EXPLORE_SPRITES.actors??EXPLORE_SPRITES))
  for(const animation of Object.values(actor.animations??{}))
    for(const clip of Object.values(animation.directions??{})){
      if(clip.image)paths.add(clip.image);
      for(const frame of clip.frames??[]){if(frame.image)paths.add(frame.image);if(frame.shadow?.image)paths.add(frame.shadow.image);}
    }
export const EXPLORE_ART=Object.freeze([...paths].sort());
