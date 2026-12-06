import React, {useEffect, useRef, useState} from 'react';
import {createScene} from '../game/scene.js';
import {BRUSH, OTHER, applyMapAction, champOf, explain, seenBy, setTarget, moveDirection, brushAt} from '../game/model.js';
import minimapImage from '../data/minimap.js';
import {cameraBounds} from '../game/camera.js';

const title=team=>team==='blue'?'Blue':'Red';
const MOVEMENT=['w','a','s','d','arrowup','arrowleft','arrowdown','arrowright'];

function Icon({name,...props}) {
  const paths={center:<><circle cx="12" cy="12" r="5"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/></>,plus:<path d="M12 5v14M5 12h14"/>,minus:<path d="M5 12h14"/>,lock:<><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>,move:<><path d="M12 2v20M2 12h20m-8-17-2-2-2 2m4 14-2 2-2-2M5 10l-2 2 2 2m14-4 2 2-2 2"/></>};
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name]}</svg>;
}

export default function GameView({team,game,registerView,version,scenarioRevision}) {
  const hostRef=useRef(null),viewRef=useRef(null),keys=useRef(new Set()),miniRef=useRef(null),imageRef=useRef(null),lastFogRef=useRef(-1);
  const [follow,setFollow]=useState(false),[zoom,setZoom]=useState(46),[message,setMessage]=useState(''),[error,setError]=useState('');
  const noticeTimer=useRef(null),scenarioRef=useRef(scenarioRevision);
  const notify=text=>{setMessage(text||'');clearTimeout(noticeTimer.current);noticeTimer.current=setTimeout(()=>setMessage(''),3000);};
  useEffect(()=>{
    const host=hostRef.current;let view;
    try { view=createScene(host,game,team);viewRef.current=view; }
    catch(e) {host.replaceChildren();setError('This view needs WebGL. Enable hardware acceleration in your browser, then reload.');console.error(e);return;}
    const updateCameraUI=()=>{setFollow(view.cameraState.follow);setZoom(Math.round(view.cameraState.span));};
    let pointer=null;
    const down=e=>{
      if(e.button!==0&&e.button!==2&&e.button!==1)return;
      host.focus({preventScroll:true});view.canvas.setPointerCapture(e.pointerId);
      pointer={id:e.pointerId,button:e.button,x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,dragged:false};
    };
    const move=e=>{
      if(!pointer||pointer.id!==e.pointerId)return;
      if(Math.hypot(e.clientX-pointer.x,e.clientY-pointer.y)>5)pointer.dragged=true;
      if(pointer.dragged) {
        const before=view.pick(pointer.lastX,pointer.lastY),after=view.pick(e.clientX,e.clientY);
        if(before&&after)view.pan(before.x-after.x,before.y-after.y);
        pointer.lastX=e.clientX;pointer.lastY=e.clientY;host.classList.add('panning');updateCameraUI();
      }
    };
    const up=e=>{
      if(!pointer||pointer.id!==e.pointerId)return;
      const action=pointer;pointer=null;host.classList.remove('panning');
      if(view.canvas.hasPointerCapture(e.pointerId))view.canvas.releasePointerCapture(e.pointerId);
      if(action.dragged||action.button===1)return;
      const point=view.pick(e.clientX,e.clientY);if(!point)return;
      const result=applyMapAction(game,team,action.button===2?'move':game.tool,point.x,point.y);
      if(!result.ok||result.message)notify(result.message);
    };
    const cancel=()=>{pointer=null;host.classList.remove('panning');};
    const wheel=e=>{e.preventDefault();view.zoom(Math.exp(e.deltaY*.001));updateCameraUI();};
    const context=e=>e.preventDefault();
    const keydown=e=>{
      const key=e.key.toLowerCase();
      if(MOVEMENT.includes(key)){keys.current.add(key);e.preventDefault();}
      if(e.code==='Space'){view.recenter();e.preventDefault();}
      if(key==='y'&&!e.repeat){view.follow(!view.cameraState.follow);updateCameraUI();e.preventDefault();}
    };
    const keyup=e=>keys.current.delete(e.key.toLowerCase());
    const blur=()=>keys.current.clear();
    const canvas=view.canvas;
    canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointermove',move);canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',cancel);
    canvas.addEventListener('wheel',wheel,{passive:false});canvas.addEventListener('contextmenu',context);
    host.addEventListener('keydown',keydown);host.addEventListener('keyup',keyup);host.addEventListener('blur',blur);
    window.addEventListener('blur',blur);
    const unregister=registerView(team,{
      render:time=>view.render(time),
      beforeTick:dt=>{
        let dx=0,dy=0;
        for(const key of keys.current){if(key==='w'||key==='arrowup')dy--;if(key==='s'||key==='arrowdown')dy++;if(key==='a'||key==='arrowleft')dx--;if(key==='d'||key==='arrowright')dx++;}
        if(dx||dy)moveDirection(game,team,dx,dy,dt);
      },
    });
    return ()=>{
      unregister();clearTimeout(noticeTimer.current);window.removeEventListener('blur',blur);keys.current.clear();
      canvas.removeEventListener('pointerdown',down);canvas.removeEventListener('pointermove',move);canvas.removeEventListener('pointerup',up);canvas.removeEventListener('pointercancel',cancel);
      canvas.removeEventListener('wheel',wheel);canvas.removeEventListener('contextmenu',context);
      host.removeEventListener('keydown',keydown);host.removeEventListener('keyup',keyup);host.removeEventListener('blur',blur);
      view.dispose();viewRef.current=null;
    };
  },[game,team,registerView]);
  useEffect(()=>{
    if(scenarioRef.current!==scenarioRevision) {
      scenarioRef.current=scenarioRevision;viewRef.current?.recenter();keys.current.clear();
      lastFogRef.current=-1;
    }
  },[scenarioRevision]);
  useEffect(()=>{
    const image=new Image();image.onload=()=>{imageRef.current=image;lastFogRef.current=-1;};image.src=minimapImage;
    return ()=>{image.onload=null;};
  },[]);
  useEffect(()=>{
    const canvas=miniRef.current,view=viewRef.current;if(!canvas||!view)return;
    const ctx=canvas.getContext('2d'),size=144;
    ctx.fillStyle='#314036';ctx.fillRect(0,0,size,size);
    if(imageRef.current)ctx.drawImage(imageRef.current,0,0,size,size);
    // Match the main view's team fog; never show hidden enemies in the overview.
    ctx.save();ctx.globalCompositeOperation='multiply';ctx.drawImage(view.fogCanvas,0,0,size,size);ctx.restore();
    for(const p of BRUSH) {
      ctx.beginPath();p.forEach(([x,y],i)=>i?ctx.lineTo(x/100*size,y/100*size):ctx.moveTo(x/100*size,y/100*size));ctx.closePath();ctx.fillStyle='#3d713b';ctx.fill();
    }
    for(const u of game.units) {
      if(!seenBy(game,team,u))continue;
      ctx.fillStyle=u.team==='blue'?'#64bdf2':'#f17d69';ctx.strokeStyle='#112122';ctx.lineWidth=1;
      ctx.beginPath();ctx.arc(u.x/100*size,u.y/100*size,u.kind==='champ'?3.7:u.kind==='tower'?1.7:2.4,0,Math.PI*2);ctx.fill();ctx.stroke();
    }
    const {center,span,aspect}=view.viewport(),{width:horizontal,height:vertical}=cameraBounds({span},aspect);
    ctx.strokeStyle='#f0e9c6';ctx.lineWidth=1;ctx.setLineDash([3,2]);
    ctx.strokeRect((center.x-horizontal/2)/100*size,(center.y-vertical*.63)/100*size,horizontal/100*size,vertical*1.26/100*size);
  },[version,follow,zoom,game,team]);
  const myChampion=champOf(game,team),opponent=champOf(game,OTHER[team]),verdict=explain(game,team),seesEnemy=seenBy(game,team,opponent);
  const wardCount=kind=>game.units.filter(u=>u.team===team&&u.kind===kind).length;
  const zoomBy=factor=>{viewRef.current?.zoom(factor);setZoom(Math.round(viewRef.current?.cameraState.span||46));hostRef.current?.focus({preventScroll:true});};
  const toggleFollow=()=>{const view=viewRef.current;if(!view)return;view.follow(!view.cameraState.follow);setFollow(view.cameraState.follow);hostRef.current?.focus({preventScroll:true});};
  return <section className={`team-panel ${team}`} aria-label={`${title(team)} team view`}>
    <div className="panel-heading">
      <div className="team-name"><span className="team-indicator"/><h2>{title(team)} perspective</h2></div>
      <span className={`sighting ${seesEnemy?'seen':''}`}><span/>{title(OTHER[team])} {seesEnemy?'visible':'in fog'}</span>
    </div>
    <div className="viewport-shell">
      <div ref={hostRef} className="game-viewport" tabIndex={0} role="application" aria-label={`${title(team)} game view. Click to move, drag to pan, scroll to zoom. WASD moves the champion. Y toggles follow.`}/>
      {error&&<div className="view-error" role="alert"><b>3D view unavailable</b><p>{error}</p><button onClick={()=>window.location.reload()}>Reload view</button></div>}
      <div className="camera-state"><span className={`camera-dot ${follow?'locked':''}`}/>{follow?'Following champion':'Free camera'}</div>
      <div className="camera-tools" aria-label={`${title(team)} camera controls`}>
        <button className={`follow-button ${follow?'active':''}`} aria-pressed={follow} onClick={toggleFollow} title="Recenter and follow champion (Y)"><Icon name={follow?'lock':'center'}/><span>Follow champion</span></button>
        <div className="zoom-tools"><button onClick={()=>zoomBy(1.2)} aria-label={`Zoom out ${team} view`} title="Zoom out"><Icon name="minus"/></button><span>{Math.round(46/zoom*100)}%</span><button onClick={()=>zoomBy(1/1.2)} aria-label={`Zoom in ${team} view`} title="Zoom in"><Icon name="plus"/></button></div>
      </div>
      <div className="champion-hud"><span className={`champion-portrait ${team}`}>{team==='blue'?'B':'R'}</span><div><b>{title(team)} champion</b><span>{brushAt(myChampion.x,myChampion.y)>=0?'Inside brush':'Open terrain'}</span><div className="health-track"><i/></div></div></div>
      <div className="minimap-wrap" title="Click the minimap to pan. Shift-click to move.">
        <canvas ref={miniRef} width="144" height="144" aria-label={`${title(team)} navigation minimap`} onClick={e=>{
          const r=e.currentTarget.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*100,y=(e.clientY-r.top)/r.height*100;
          if(e.shiftKey){const result=setTarget(game,team,x,y);if(!result.ok)notify(result.message);}
          else {const view=viewRef.current;if(view){view.pan(x-view.cameraState.center.x,y-view.cameraState.center.y);setFollow(false);}}
          hostRef.current?.focus({preventScroll:true});
        }}/>
      </div>
      <div className="viewport-note" role="status">{message}</div>
    </div>
    <div className="vision-readout">
      <div className={`verdict ${verdict.visible?'exposed':'hidden'}`}><span/>{verdict.title}</div>
      <p>{verdict.detail}</p>
      <div className="ward-counts"><span>Stealth <b>{wardCount('ward')}/3</b></span><span>Control <b>{wardCount('control')}/1</b></span><span>Farsight <b>{wardCount('farsight')}</b></span></div>
    </div>
  </section>;
}
