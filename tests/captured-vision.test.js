import test from 'node:test';
import assert from 'node:assert/strict';
import map from '../src/data/captured-map.json' with {type:'json'};
import {createCapturedGame,toCapture,toTerrain} from '../src/game/captured-vision.js';
import {applyMapAction,canSeePoint,champOf,placeWard,removeWard,seenBy,setTarget,tick,walkable} from '../src/game/model.js';

test('both capture spawns and all photographed turret positions map to open terrain',()=>{
  const game=createCapturedGame();
  for(const team of ['blue','red']){
    const champion=champOf(game,team);
    const p=toCapture(champion),expected=map.start[team];
    assert(Math.hypot(p.x-expected.x,p.y-expected.y)<1e-8);
    const towers=game.units.filter(u=>u.team===team&&u.kind==='tower');
    assert.equal(towers.length,11);
    for(const unit of [champion,...towers])assert(walkable(unit.x,unit.y));
    assert(!seenBy(game,team,champOf(game,team==='blue'?'red':'blue')));
  }
});

test('placing and removing a captured-map ward changes only allied vision at mid',()=>{
  const game=createCapturedGame();
  const {x,y}=toTerrain(toCapture({x:50,y:50}));
  assert(!canSeePoint(game,'blue',x,y));
  assert(!canSeePoint(game,'red',x,y));
  assert(placeWard(game,'blue','ward',x,y).ok);
  assert(canSeePoint(game,'blue',x,y));
  assert(!canSeePoint(game,'red',x,y));
  assert(removeWard(game,'blue',x,y).ok);
  assert(!canSeePoint(game,'blue',x,y));
});

test('each champion can teleport independently, cancel a route and immediately grant sight',()=>{
  const game=createCapturedGame();
  for(const team of ['blue','red']){
    const champion=champOf(game,team);
    const other=champOf(game,team==='blue'?'red':'blue');
    const otherBefore={...other};
    assert(setTarget(game,team,50,50).ok);
    const path=champion.path;
    assert(!applyMapAction(game,team,'teleport',0,0).ok);
    assert.equal(champion.path,path);
    assert(!canSeePoint(game,team,51,50));
    const revision=game.revision;
    assert(applyMapAction(game,team,'teleport',51,50).ok);
    assert(game.revision>revision);
    assert(canSeePoint(game,team,51,50));
    tick(game,.05);
    assert.deepEqual([champion.x,champion.y,champion.path,champion.target],[51,50,[],null]);
    assert.deepEqual(other,otherBefore);
  }
});
