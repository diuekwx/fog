import { TERRAIN_ROWS, WALLS, BRUSH, TURRETS } from '../data/map-data.js';

export { WALLS, BRUSH };
export const GAME_UNITS=148.7;
export const SIGHT={champ:1350/GAME_UNITS,tower:1350/GAME_UNITS,ward:900/GAME_UNITS,control:900/GAME_UNITS,farsight:500/GAME_UNITS};
export const LIMIT={ward:3,control:1,farsight:Infinity};
export const OTHER={blue:'red',red:'blue'};
export const SPEED=345*1.6/GAME_UNITS;
export const SCENARIOS={
  brush:[['blue','champ',26,33],['red','champ',32,33]],
  warded:[['blue','champ',26,33],['red','champ',32,33],['red','ward',27,33.5]],
  wall:[['blue','champ',36,40],['red','champ',36,48]],
  sweep:[['blue','champ',30,37],['blue','ward',26,33],['red','control',27,33.5],['red','champ',35,38]],
};
export function inPoly(x,y,p) {
  let yes=false;
  for(let i=0,j=p.length-1;i<p.length;j=i++) {
    const [a,b]=p[i],[c,d]=p[j];
    if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a) yes=!yes;
  }
  return yes;
}
export const brushAt=(x,y)=>BRUSH.findIndex(p=>inPoly(x,y,p));
export function inWall(x,y) {
  if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>=100||y>=100) return true;
  const col=Math.floor(x*5.12);
  return TERRAIN_ROWS[Math.floor(y*5.12)].some(([a,b])=>col>=a&&col<b);
}
export function walkable(x,y) {
  const r=.34;
  return x>.8&&y>.8&&x<99.2&&y<99.2&& !inWall(x,y)&&!inWall(x+r,y)&&!inWall(x-r,y)&&!inWall(x,y+r)&&!inWall(x,y-r);
}
const edges=p=>p.map((a,i)=>[a,p[(i+1)%p.length]]);
const WALL_SEGS=WALLS.flatMap(edges), BRUSH_SEGS=BRUSH.map(edges);
function crosses(px,py,qx,qy,a,b) {
  const rx=qx-px,ry=qy-py,sx=b[0]-a[0],sy=b[1]-a[1], den=rx*sy-ry*sx;
  if(Math.abs(den)<1e-10)return false;
  const ax=a[0]-px,ay=a[1]-py,t=(ax*sy-ay*sx)/den,u=(ax*ry-ay*rx)/den;
  return t>=0&&t<=1&&u>=0&&u<=1;
}
export function blockedBy(sx,sy,x,y) {
  if(WALL_SEGS.some(([a,b])=>crosses(sx,sy,x,y,a,b)))return 'wall';
  const own=brushAt(sx,sy);
  for(let i=0;i<BRUSH.length;i++) {
    if(i===own)continue;
    if(inPoly(x,y,BRUSH[i])||BRUSH_SEGS[i].some(([a,b])=>crosses(sx,sy,x,y,a,b)))return 'brush';
  }
  return null;
}
export const champOf=(game,team)=>game.units.find(u=>u.team===team&&u.kind==='champ');
function makeUnit(game,team,kind,x,y) {return {id:game.nextId++,team,kind,x,y,path:[],target:null};}
export function createGame(placements) {
  const game={units:[],nextId:1,revision:0,scenario:placements?'capture':'brush',tool:'move',ranges:false,ghosts:false,paused:false};
  if(placements)game.units=placements.map(args=>makeUnit(game,...args));
  else loadScenario(game,'brush');
  return game;
}
export function loadScenario(game,name) {
  if(!SCENARIOS[name])return false;
  game.units=[];game.scenario=name;
  for(const [x,y] of TURRETS)game.units.push(makeUnit(game,'blue','tower',x,y),makeUnit(game,'red','tower',100-x,100-y));
  for(const [team,kind,x,y] of SCENARIOS[name])game.units.push(makeUnit(game,team,kind,x,y));
  game.revision++;return true;
}
export function spotters(game,team,x,y) {
  return game.units.filter(u=>u.team===team)
    .map(u=>({unit:u,distance:Math.hypot(u.x-x,u.y-y)}))
    .filter(o=>o.distance<=SIGHT[o.unit.kind]&&!blockedBy(o.unit.x,o.unit.y,x,y))
    .sort((a,b)=>a.distance-b.distance);
}
export const canSeePoint=(game,team,x,y)=>spotters(game,team,x,y).length>0;
export function seenBy(game,team,unit) {
  if(unit.team===team||unit.kind==='tower')return true;
  if(unit.kind==='ward')return game.units.some(c=>c.team===team&&c.kind==='control'&&Math.hypot(c.x-unit.x,c.y-unit.y)<=SIGHT.control&&!blockedBy(c.x,c.y,unit.x,unit.y));
  return canSeePoint(game,team,unit.x,unit.y);
}
export function placeWard(game,team,kind,x,y) {
  if(!(kind in LIMIT)||!OTHER[team]||!walkable(x,y))return {ok:false,message:'Choose open ground to place a ward.'};
  const own=game.units.filter(u=>u.team===team&&u.kind===kind);
  let message='Ward placed.';
  if(own.length>=LIMIT[kind]) {
    game.units=game.units.filter(u=>u.id!==own[0].id);message='Oldest ward replaced.';
  }
  const unit=makeUnit(game,team,kind,x,y);game.units.push(unit);game.revision++;
  return {ok:true,unit,message};
}
export function removeWard(game,team,x,y) {
  const near=game.units.filter(u=>u.team===team&&u.kind in LIMIT)
    .sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0];
  if(!near||Math.hypot(near.x-x,near.y-y)>1.5)return {ok:false,message:'Click one of your wards to remove it.'};
  game.units=game.units.filter(u=>u!==near);game.revision++;return {ok:true,message:'Ward removed.'};
}
const polygonCache=new Map();
export function visibilityPolygon(unit,radius=SIGHT[unit.kind]) {
  const {x:sx,y:sy}=unit,key=`${sx.toFixed(3)},${sy.toFixed(3)},${radius}`;
  if(polygonCache.has(key))return polygonCache.get(key);
  const own=brushAt(sx,sy),near=([a,b])=>Math.min(a[0],b[0])<=sx+radius&&Math.max(a[0],b[0])>=sx-radius&&Math.min(a[1],b[1])<=sy+radius&&Math.max(a[1],b[1])>=sy-radius;
  const segs=WALL_SEGS.filter(near);
  BRUSH_SEGS.forEach((s,i)=>{if(i!==own)segs.push(...s.filter(near));});
  const angles=Array.from({length:144},(_,i)=>i/144*Math.PI*2);
  for(const [a] of segs) {
    if(Math.hypot(a[0]-sx,a[1]-sy)>radius+.01)continue;
    const angle=Math.atan2(a[1]-sy,a[0]-sx);
    angles.push(angle-.0001,angle,angle+.0001);
  }
  const tau=Math.PI*2,p=angles.map(a=>(a+tau)%tau).sort((a,b)=>a-b).map(angle=>{
    const dx=Math.cos(angle),dy=Math.sin(angle);let distance=radius;
    for(const [a,b] of segs) {
      const ex=b[0]-a[0],ey=b[1]-a[1],den=dx*ey-dy*ex;
      if(Math.abs(den)<1e-12)continue;
      const wx=a[0]-sx,wy=a[1]-sy,t=(wx*ey-wy*ex)/den,u=(wx*dy-wy*dx)/den;
      if(t>0&&t<distance&&u>=0&&u<=1)distance=t;
    }
    return [sx+dx*distance,sy+dy*distance];
  });
  if(polygonCache.size>300)polygonCache.clear();polygonCache.set(key,p);return p;
}
function openCell(x,y) {
  return x>=0&&y>=0&&x<512&&y<512&&!TERRAIN_ROWS[y].some(([a,b])=>x>=a&&x<b);
}
// Supercover traversal visits every terrain pixel touched by a segment. Uniform
// distance samples can skip tiny blocked corners, depending on the frame rate.
function openSegment(ax,ay,bx,by) {
  ax*=5.12;ay*=5.12;bx*=5.12;by*=5.12;
  let x=Math.floor(ax),y=Math.floor(ay);const ex=Math.floor(bx),ey=Math.floor(by);
  const dx=bx-ax,dy=by-ay,sx=Math.sign(dx),sy=Math.sign(dy);
  const deltaX=dx?1/Math.abs(dx):Infinity,deltaY=dy?1/Math.abs(dy):Infinity;
  let tx=dx?(sx>0?x+1-ax:ax-x)/Math.abs(dx):Infinity;
  let ty=dy?(sy>0?y+1-ay:ay-y)/Math.abs(dy):Infinity;
  while(true) {
    if(!openCell(x,y))return false;if(x===ex&&y===ey)return true;
    if(Math.abs(tx-ty)<1e-10) {
      if(!openCell(x+sx,y)||!openCell(x,y+sy))return false;
      x+=sx;y+=sy;tx+=deltaX;ty+=deltaY;
    } else if(tx<ty){x+=sx;tx+=deltaX;}else{y+=sy;ty+=deltaY;}
  }
}
function clearRoute(ax,ay,bx,by) {
  if(!walkable(ax,ay)||!walkable(bx,by))return false;
  return [[0,0],[.34,0],[-.34,0],[0,.34],[0,-.34]].every(([x,y])=>openSegment(ax+x,ay+y,bx+x,by+y));
}
const GRID=200,CELL=.5;
let nav;
const checkedEdges=new Uint16Array(GRID*GRID),allowedEdges=new Uint16Array(GRID*GRID);
function navGrid() {
  if(!nav) {
    nav=new Uint8Array(GRID*GRID);
    for(let y=0;y<GRID;y++)for(let x=0;x<GRID;x++)nav[y*GRID+x]=walkable((x+.5)*CELL,(y+.5)*CELL)?1:0;
  }
  return nav;
}
// A* keeps click-to-move useful around jungle walls, with no corner cutting.
function route(start,end) {
  if(clearRoute(start.x,start.y,end.x,end.y))return [[end.x,end.y]];
  const grid=navGrid(),cellOf=(x,y)=>Math.floor(y/CELL)*GRID+Math.floor(x/CELL);
  const cellPoint=i=>[(i%GRID+.5)*CELL,(Math.floor(i/GRID)+.5)*CELL];
  const findCell=p=>{
    const base=cellOf(p.x,p.y),bx=base%GRID,by=Math.floor(base/GRID);let best=-1,d=Infinity;
    for(let y=Math.max(0,by-3);y<=Math.min(GRID-1,by+3);y++)for(let x=Math.max(0,bx-3);x<=Math.min(GRID-1,bx+3);x++) {
      const i=y*GRID+x,[px,py]=cellPoint(i),dist=Math.hypot(px-p.x,py-p.y);
      if(grid[i]&&dist<d&&clearRoute(p.x,p.y,px,py)){best=i;d=dist;}
    }
    return best;
  };
  const source=findCell(start),goal=findCell(end);if(source<0||goal<0)return null;
  const cost=new Float64Array(GRID*GRID).fill(Infinity),parent=new Int32Array(GRID*GRID).fill(-1),closed=new Uint8Array(GRID*GRID),heap=[];
  const heuristic=i=>Math.hypot(i%GRID-goal%GRID,Math.floor(i/GRID)-Math.floor(goal/GRID));
  const push=(id,score)=>{let k=heap.length;heap.push({id,score});while(k>0){const p=(k-1)>>1;if(heap[p].score<=score)break;heap[k]=heap[p];k=p;}heap[k]={id,score};};
  const pop=()=>{const first=heap[0],last=heap.pop();if(heap.length){let k=0;while(k*2+1<heap.length){let c=k*2+1;if(c+1<heap.length&&heap[c+1].score<heap[c].score)c++;if(heap[c].score>=last.score)break;heap[k]=heap[c];k=c;}heap[k]=last;}return first.id;};
  cost[source]=0;push(source,heuristic(source));
  while(heap.length) {
    const current=pop();if(closed[current])continue;if(current===goal)break;closed[current]=1;
    const x=current%GRID,y=Math.floor(current/GRID);
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++) {
      if((!dx&&!dy)||x+dx<0||x+dx>=GRID||y+dy<0||y+dy>=GRID)continue;
      const next=(y+dy)*GRID+x+dx;
      if(!grid[next]||closed[next]||(dx&&dy&&(!grid[y*GRID+x+dx]||!grid[(y+dy)*GRID+x])))continue;
      const edge=1<<((dy+1)*3+dx+1);
      if(!(checkedEdges[current]&edge)) {
        checkedEdges[current]|=edge;
        if(clearRoute(...cellPoint(current),...cellPoint(next)))allowedEdges[current]|=edge;
      }
      if(!(allowedEdges[current]&edge))continue;
      const ncost=cost[current]+Math.hypot(dx,dy);
      if(ncost<cost[next]){cost[next]=ncost;parent[next]=current;push(next,ncost+heuristic(next));}
    }
  }
  if(source!==goal&&parent[goal]<0)return null;
  const points=[];for(let n=goal;n!==source;n=parent[n])points.push(cellPoint(n));points.push(cellPoint(source));points.reverse();points.push([end.x,end.y]);
  const result=[];let last=[start.x,start.y];
  for(let i=0;i<points.length;) {
    let far=i;while(far+1<points.length&&clearRoute(last[0],last[1],...points[far+1]))far++;
    result.push(points[far]);last=points[far];i=far+1;
  }
  return result;
}
export function setTarget(game,team,x,y) {
  if(!OTHER[team]||!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>100||y>100)return {ok:false,message:'Choose a destination inside the map.'};
  if(!walkable(x,y))return {ok:false,message:'Terrain blocks that destination. Click open ground.'};
  const champion=champOf(game,team),path=route(champion,{x,y});
  if(!path)return {ok:false,message:'No walkable route to that destination.'};
  champion.path=path;champion.target=[x,y];game.revision++;return {ok:true};
}
export function applyMapAction(game,team,tool,x,y) {
  if(tool==='move')return setTarget(game,team,x,y);
  if(tool==='remove')return removeWard(game,team,x,y);
  if(tool!=='teleport')return placeWard(game,team,tool,x,y);

  const champion=champOf(game,team);
  if(!champion||!walkable(x,y))return {ok:false,message:'Choose open ground to teleport.'};
  champion.x=x;
  champion.y=y;
  champion.path=[];
  champion.target=null;
  game.revision++;
  return {ok:true,message:'Champion teleported.'};
}
export function moveDirection(game,team,dx,dy,dt) {
  const c=champOf(game,team),length=Math.hypot(dx,dy);if(!length)return;
  c.path=[];c.target=null;const distance=SPEED*Math.min(dt,.05);
  const nx=c.x+dx/length*distance,ny=c.y+dy/length*distance;
  if(clearRoute(c.x,c.y,nx,ny)){c.x=nx;c.y=ny;}
  else if(clearRoute(c.x,c.y,nx,c.y))c.x=nx;
  else if(clearRoute(c.x,c.y,c.x,ny))c.y=ny;
  game.revision++;
}
export function tick(game,dt) {
  if(game.paused)return false;let changed=false;
  for(const c of game.units.filter(u=>u.kind==='champ')) {
    let remaining=SPEED*Math.max(0,Math.min(dt,.05));
    while(c.path.length&&remaining>0) {
      const [x,y]=c.path[0],distance=Math.hypot(x-c.x,y-c.y);
      if(distance<.005){c.path.shift();continue;}
      const step=Math.min(remaining,distance),nx=c.x+(x-c.x)/distance*step,ny=c.y+(y-c.y)/distance*step;
      if(!walkable(nx,ny)){c.path=[];c.target=null;break;}
      c.x=nx;c.y=ny;remaining-=step;changed=true;
      if(step===distance)c.path.shift();
    }
    if(!c.path.length)c.target=null;
  }
  if(changed)game.revision++;return changed;
}
export function explain(game,team) {
  const c=champOf(game,team),foe=OTHER[team],sources=spotters(game,foe,c.x,c.y);
  if(sources.length) {
    const first=sources[0],name={champ:'champion',tower:'turret',ward:'stealth ward',control:'control ward',farsight:'farsight ward'}[first.unit.kind];
    return {visible:true,title:`Visible to ${foe==='blue'?'Blue':'Red'}`,detail:`Their ${name} spots you from ${Math.round(first.distance*GAME_UNITS).toLocaleString()} units away.`};
  }
  const near=game.units.filter(u=>u.team===foe&&Math.hypot(u.x-c.x,u.y-c.y)<=SIGHT[u.kind]);
  const reason=near.length?blockedBy(near[0].x,near[0].y,c.x,c.y):null;
  return {visible:false,title:`Hidden from ${foe==='blue'?'Blue':'Red'}`,detail:reason==='brush'?'Brush conceals you. The other team needs a champion or ward inside this patch.':reason==='wall'?'A jungle wall blocks the other team’s line of sight.':'You are outside the other team’s sight range.'};
}
