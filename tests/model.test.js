import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, loadScenario, seenBy, champOf, brushAt, walkable, placeWard, setTarget, tick, visibilityPolygon, canSeePoint } from '../src/game/model.js';

test('river brush conceals Blue while Blue can see out', () => {
  const g=createGame();
  assert(brushAt(champOf(g,'blue').x,champOf(g,'blue').y)>=0);
  assert.equal(seenBy(g,'red',champOf(g,'blue')),false);
  assert.equal(seenBy(g,'blue',champOf(g,'red')),true);
});
test('a ward in brush reveals its occupant', () => {
  const g=createGame(); loadScenario(g,'warded');
  assert.equal(seenBy(g,'red',champOf(g,'blue')),true);
});
test('the wall scenario blocks both champions', () => {
  const g=createGame(); loadScenario(g,'wall');
  assert.equal(seenBy(g,'red',champOf(g,'blue')),false);
  assert.equal(seenBy(g,'blue',champOf(g,'red')),false);
});
test('a control ward reveals enemy stealth wards', () => {
  const g=createGame(); loadScenario(g,'sweep');
  assert(seenBy(g,'red',g.units.find(u=>u.team==='blue'&&u.kind==='ward')));
});
test('ward limits evict oldest, invalid placement leaves state unchanged', () => {
  const g=createGame(); const ids=[];
  for(let i=0;i<4;i++) ids.push(placeWard(g,'blue','ward',50+i*.2,50).unit.id);
  assert.equal(g.units.filter(u=>u.kind==='ward'&&u.team==='blue').length,3);
  assert(!g.units.some(u=>u.id===ids[0]));
  const n=g.units.length; assert.equal(placeWard(g,'blue','ward',0,0).ok,false);
  assert.equal(placeWard(g,'blue','garbage',50,50).ok,false);
  assert.equal(g.units.length,n);
});
test('all scenarios contain two champions and valid spawns', () => {
  const g=createGame();
  for(const name of ['brush','warded','wall','sweep']) {
    loadScenario(g,name);
    assert.equal(g.units.filter(u=>u.kind==='champ').length,2);
    for(const u of g.units) assert(walkable(u.x,u.y),`${name} ${u.kind}`);
  }
});
test('click movement traverses open ground without teleporting', () => {
  const g=createGame(); const c=champOf(g,'red'), start={x:c.x,y:c.y};
  assert(setTarget(g,'red',32,35).ok);
  tick(g,.05);
  assert(Math.hypot(c.x-start.x,c.y-start.y)<=.2);
  for(let i=0;i<100;i++) tick(g,.05);
  assert(Math.hypot(c.x-32,c.y-35)<.15);
});
test('pathfinding routes around a wall and never enters it', () => {
  const g=createGame();loadScenario(g,'wall');const c=champOf(g,'blue');
  assert(setTarget(g,'blue',36,48).ok);
  for(let i=0;i<800;i++) {tick(g,.05);assert(walkable(c.x,c.y));}
  assert(Math.hypot(c.x-36,c.y-48)<.3);
});
test('invalid movement coordinates are rejected', () => {
  const g=createGame();
  for(const [x,y] of [[NaN,20],[Infinity,20],[-1,50],[101,50]]) assert.equal(setTarget(g,'blue',x,y).ok,false);
});
test('long routes around narrow corners arrive at different frame rates', () => {
  for(const fps of [30,60,120])for(const [x,y] of [[59,77],[62,39],[53,8],[90,30]]) {
    const g=createGame(),c=champOf(g,'blue');assert(setTarget(g,'blue',x,y).ok);
    for(let i=0;i<fps*100&&c.target;i++)tick(g,1/fps);
    assert(Math.hypot(c.x-x,c.y-y)<.1,`${x},${y} at ${fps} FPS stopped at ${c.x},${c.y}`);
  }
});
test('vision polygons are finite and range-limited', () => {
  const g=createGame(), c=champOf(g,'blue'), p=visibilityPolygon(c,9);
  assert(p.length>=120);
  for(const [x,y] of p) {assert(Number.isFinite(x)&&Number.isFinite(y));assert(Math.hypot(x-c.x,y-c.y)<=9.001);}
  assert(canSeePoint(g,'blue',c.x,c.y));
  assert.equal(canSeePoint(g,'red',c.x,c.y),false);
});
