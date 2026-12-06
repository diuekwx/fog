import capture from '../data/captured-map.json' with {type:'json'};
import {createGame,visibilityPolygon} from './model.js';

// Register the simulation terrain to the stitched ground plane using the
// fountains, objective pits and center of mid lane as landmarks.
const {origin:[ox,oy],pixelsPerUnit:[sx,sy]}=capture.terrainProjection;
export const toCapture=({x,y})=>({x:ox+x*sx,y:oy+y*sy});
export const toTerrain=({x,y})=>({x:(x-ox)/sx,y:(y-oy)/sy});

export function createCapturedGame(){
  const placements=[];
  for(const team of ['blue','red']){
    const spawn=toTerrain(capture.start[team]);
    placements.push([team,'champ',spawn.x,spawn.y]);
    for(const [x,y] of capture.turrets[team]){
      const point=toTerrain({x,y});
      placements.push([team,'tower',point.x,point.y]);
    }
  }
  return createGame(placements);
}

// Keep the mask in map coordinates so zooming or panning never moves vision.
export function createFogLayer(team){
  const canvas=document.createElement('canvas');
  canvas.width=1536;
  const scale=canvas.width/capture.width;
  canvas.height=Math.ceil(capture.height*scale);
  const ctx=canvas.getContext('2d');
  const paths=new WeakMap();
  let revision=-1;
  return game=>{
    if(revision===game.revision)return canvas;
    revision=game.revision;
    ctx.setTransform(1,0,0,1,0,0);
    ctx.globalCompositeOperation='source-over';
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle='rgba(4,9,20,.78)';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.globalCompositeOperation='destination-out';
    ctx.fillStyle='#000';
    ctx.setTransform(sx*scale,0,0,sy*scale,ox*scale,oy*scale);
    for(const unit of game.units){
      if(unit.team!==team)continue;
      let entry=paths.get(unit);
      if(!entry||entry.x!==unit.x||entry.y!==unit.y){
        const polygon=visibilityPolygon(unit);
        const path=new Path2D();
        path.moveTo(...polygon[0]);
        for(let i=1;i<polygon.length;i++)path.lineTo(...polygon[i]);
        path.closePath();
        entry={x:unit.x,y:unit.y,path};
        paths.set(unit,entry);
      }
      ctx.fill(entry.path);
    }
    return canvas;
  };
}
