import React, {useCallback, useEffect, useRef, useState} from 'react';
import GameView from './components/GameView.jsx';
import {createGame,loadScenario,tick} from './game/model.js';
import CapturedMapPreview from './components/CapturedMapPreview.jsx';

const TOOLS=[['move','Move'],['teleport','Teleport'],['ward','Stealth ward'],['control','Control ward'],['farsight','Farsight ward'],['remove','Remove ward']];
const SETUPS=[['brush','River brush'],['warded','Warded brush'],['wall','Behind a wall'],['sweep','Control ward sweep']];

function Simulation() {
  const gameRef=useRef(null);if(!gameRef.current)gameRef.current=createGame();const game=gameRef.current;
  const views=useRef(new Map());
  const [version,setVersion]=useState(0),[tool,setTool]=useState('move'),[scenario,setScenario]=useState('brush'),[scenarioRevision,setScenarioRevision]=useState(0),[ranges,setRanges]=useState(false);
  const registerView=useCallback((team,view)=>{views.current.set(team,view);return ()=>views.current.delete(team);},[]);
  useEffect(()=>{
    let last=performance.now(),lastUI=0,frame;
    const draw=now=>{
      const dt=Math.min((now-last)/1000,.05);last=now;
      for(const v of views.current.values())v.beforeTick(dt);
      tick(game,dt);
      for(const v of views.current.values())v.render(now/1000);
      if(now-lastUI>100){lastUI=now;setVersion(v=>v+1);}
      frame=requestAnimationFrame(draw);
    };
    frame=requestAnimationFrame(draw);return ()=>cancelAnimationFrame(frame);
  },[game]);
  return <main className="app">
    <header className="page-header">
      <div><h1>Fog of War Lab <span className="header-slashes">//</span></h1><p>One Rift. Two perspectives. See what the other side can’t.</p></div>
      <span className="scene-mode"><span/>3D game view</span>
    </header>
    <section className="control-deck" aria-label="Simulation controls">
      <div className="control-row">
        <span className="control-label">Tools</span>
        <div className="button-group">{TOOLS.map(([id,label])=><button key={id} aria-pressed={tool===id} onClick={()=>{setTool(id);game.tool=id;}}><span className={`tool-symbol ${id}`}/>{label}</button>)}</div>
        <label className="range-toggle"><input type="checkbox" checked={ranges} onChange={e=>{setRanges(e.target.checked);game.ranges=e.target.checked;game.revision++;}}/><span>Show sight radius</span></label>
      </div>
      <div className="control-row scenarios">
        <span className="control-label">Setups</span>
        <div className="button-group">{SETUPS.map(([id,label])=><button key={id} aria-pressed={scenario===id} onClick={()=>{loadScenario(game,id);setScenario(id);setScenarioRevision(v=>v+1);setVersion(v=>v+1);}}>{label}</button>)}</div>
        <button className="reset-button" onClick={()=>{loadScenario(game,scenario);setScenarioRevision(v=>v+1);}}>Reset setup</button>
      </div>
    </section>
    <div className="play-instructions"><span><b>Click</b> to move or place a ward</span><span><b>Drag</b> to pan</span><span><b>Scroll</b> to zoom</span><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> to walk</span><span><kbd>Space</kbd> to recenter · <kbd>Y</kbd> to follow</span></div>
    <div className="game-screens">{['blue','red'].map(team=><GameView key={team} team={team} game={game} registerView={registerView} version={version} scenarioRevision={scenarioRevision}/>)}</div>
    <section className="explanation" aria-label="Vision rules">
      <h2>What changes what you see?</h2>
      <div className="rule-columns">
        <div><h3>Terrain breaks sight</h3><p>Vision stops at jungle walls. You can be close enough to an enemy and still be safely out of view.</p></div>
        <div><h3>Brush hides its occupants</h3><p>A champion or ward inside a brush can see out. An enemy outside needs vision from inside that same patch to see in.</p></div>
        <div><h3>Wards share team vision</h3><p>Stealth wards see 900 units; control wards reveal enemy stealth wards they can see. Farsight wards see 500 units.</p></div>
      </div>
      <p className="source-note">A stylized 3D recreation for learning vision, using Summoner’s Rift minimap terrain. Scenery, brush and turret placements are approximate; this is not the League game client. No minions, combat reveals, camouflage or sweepers. Terrain source: <a href="https://raw.communitydragon.org/15.23/game/levels/map11/info/2dlevelminimap.png" target="_blank" rel="noreferrer">Riot Games / CommunityDragon 15.23</a>.</p>
    </section>
    <footer>Fog of War Lab <span>React + Three.js · two cameras, one shared world</span></footer>
  </main>;
}

export default function App() {
  const [mode,setMode]=useState('capture');
  return <>
    <nav className="map-view-switch" aria-label="Map view">
      <button aria-pressed={mode==='capture'} onClick={()=>setMode('capture')}>Captured Rift</button>
      <button aria-pressed={mode==='simulation'} onClick={()=>setMode('simulation')}>3D simulation</button>
    </nav>
    {mode==='capture'?<CapturedMapPreview/>:<Simulation/>}
  </>;
}
