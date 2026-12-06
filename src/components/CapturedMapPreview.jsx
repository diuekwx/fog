import React,{useEffect,useRef,useState} from 'react';
import capturedMapUrl from '../assets/captured-rift.webp';
import capturedMap from '../data/captured-map.json';
import {applyMapAction,champOf,moveDirection,seenBy,tick} from '../game/model.js';
import {createCapturedGame,createFogLayer,toCapture,toTerrain} from '../game/captured-vision.js';
import {createCaptureCamera,captureTransform,screenToCapture,captureToScreen,zoomCaptureCamera,panCaptureCamera,followCaptureCamera,resetCaptureCamera} from '../game/capture-camera.js';

const WIDTH=capturedMap.width,HEIGHT=capturedMap.height;
const COLORS={blue:'#76cafa',red:'#f6a28d'};
const name=team=>team==='blue'?'Blue':'Red';
const KEYS=['w','a','s','d','arrowup','arrowleft','arrowdown','arrowright'];

// Both viewports draw the same image and share a small alpha mask for picking.
const MASK_STEP=4;
let mapLoad;
function loadCapturedMap() {
  if(!mapLoad)mapLoad=new Promise((resolve,reject)=>{
    const image=new Image();
    image.onload=()=>{
      try {
        const mask=document.createElement('canvas');
        mask.width=Math.ceil(WIDTH/MASK_STEP);mask.height=Math.ceil(HEIGHT/MASK_STEP);
        const ctx=mask.getContext('2d',{willReadFrequently:true});
        ctx.drawImage(image,0,0,WIDTH/MASK_STEP,HEIGHT/MASK_STEP);
        const rgba=ctx.getImageData(0,0,mask.width,mask.height).data;
        const alpha=new Uint8Array(mask.width*mask.height);
        for(let i=0;i<alpha.length;i++)alpha[i]=rgba[i*4+3];
        resolve({image,alpha,stride:mask.width});
      } catch(error){reject(error);}
    };
    image.onerror=reject;
    image.src=capturedMapUrl;
  });
  return mapLoad;
}

function CapturedView({team,game,fog}) {
  const hostRef=useRef(null),canvasRef=useRef(null),cameraRef=useRef(createCaptureCamera(WIDTH,HEIGHT)),fogRef=useRef(fog);
  const [follow,setFollow]=useState(false),[zoom,setZoom]=useState(1),[status,setStatus]=useState('Loading captured map…');
  const [message,setMessage]=useState('');
  fogRef.current=fog;
  useEffect(()=>{
    const host=hostRef.current,canvas=canvasRef.current,ctx=canvas.getContext('2d');
    const fogLayer=createFogLayer(team);
    const camera=cameraRef.current,keys=new Set();
    let frame,disposed=false,pointer=null,hover=null,width=1,height=1,dpr=1,map=null,last=performance.now();
    const own=()=>champOf(game,team);
    const valid=p=>map&&p.x>=0&&p.y>=0&&p.x<WIDTH&&p.y<HEIGHT&&map.alpha[Math.floor(p.y/MASK_STEP)*map.stride+Math.floor(p.x/MASK_STEP)]>220;
    loadCapturedMap().then(result=>{if(!disposed){map=result;setStatus('');}})
      .catch(()=>{if(!disposed)setStatus('The captured map could not load. Reload the page to try again.');});
    const resize=()=>{
      width=Math.max(1,host.clientWidth);height=Math.max(1,host.clientHeight);dpr=Math.min(window.devicePixelRatio||1,2);
      canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
    };
    const observer=new ResizeObserver(resize);observer.observe(host);resize();
    const local=e=>{const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};};
    const updateUI=()=>{setFollow(camera.follow);setZoom(camera.zoom);};
    const down=e=>{
      if(e.button!==0&&e.button!==1&&e.button!==2)return;
      host.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);
      const p=local(e);pointer={id:e.pointerId,button:e.button,start:p,last:p,dragged:false};
    };
    const move=e=>{
      hover=e.pointerType==='mouse'?local(e):null;
      if(!pointer||pointer.id!==e.pointerId)return;
      const p=local(e);
      if(Math.hypot(p.x-pointer.start.x,p.y-pointer.start.y)>5)pointer.dragged=true;
      if(pointer.dragged){const t=captureTransform(camera,width,height);panCaptureCamera(camera,(pointer.last.x-p.x)/t.scale,(pointer.last.y-p.y)/t.scale);host.classList.add('panning');updateUI();}
      pointer.last=p;
    };
    const up=e=>{
      if(!pointer||pointer.id!==e.pointerId)return;
      const action=pointer;pointer=null;host.classList.remove('panning');
      if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
      if(action.dragged||action.button===1)return;
      const target=screenToCapture(camera,width,height,local(e));
      if(!valid(target))return;
      const {x,y}=toTerrain(target);
      const tool=action.button===2?'move':game.tool;
      const result=applyMapAction(game,team,tool,x,y);
      setMessage(result.message||'');
    };
    const cancel=()=>{pointer=null;host.classList.remove('panning');};
    const leave=()=>{hover=null;};
    const wheel=e=>{e.preventDefault();zoomCaptureCamera(camera,Math.exp(-e.deltaY*.001));updateUI();};
    const context=e=>e.preventDefault();
    const downKey=e=>{
      const key=e.key.toLowerCase();
      if(KEYS.includes(key)){keys.add(key);e.preventDefault();}
      if(e.code==='Space'){camera.center=toCapture(own());e.preventDefault();}
      if(key==='y'&&!e.repeat){followCaptureCamera(camera,!camera.follow,toCapture(own()));updateUI();e.preventDefault();}
    };
    const upKey=e=>keys.delete(e.key.toLowerCase());
    const blur=()=>{keys.clear();leave();};
    for(const [event,handler] of [['pointerdown',down],['pointermove',move],['pointerleave',leave],['pointerup',up],['pointercancel',cancel],['contextmenu',context]])canvas.addEventListener(event,handler);
    canvas.addEventListener('wheel',wheel,{passive:false});host.addEventListener('keydown',downKey);host.addEventListener('keyup',upKey);host.addEventListener('blur',blur);window.addEventListener('blur',blur);
    function marker(unit) {
      const side=unit.team,p=captureToScreen(camera,width,height,toCapture(unit));
      if(unit.kind!=='champ'){
        ctx.fillStyle=COLORS[side];ctx.strokeStyle='#16212b';ctx.lineWidth=2;
        ctx.beginPath();ctx.moveTo(p.x,p.y-6);ctx.lineTo(p.x+5,p.y);ctx.lineTo(p.x,p.y+6);ctx.lineTo(p.x-5,p.y);ctx.closePath();ctx.fill();ctx.stroke();
        return;
      }
      ctx.beginPath();ctx.ellipse(p.x,p.y+5,12,5,0,0,Math.PI*2);ctx.fillStyle='#07141b99';ctx.fill();
      ctx.beginPath();ctx.arc(p.x,p.y,9,0,Math.PI*2);ctx.fillStyle=side==='blue'?'#17455e':'#5b2e28';ctx.fill();ctx.lineWidth=2;ctx.strokeStyle=COLORS[side];ctx.stroke();
      ctx.font='600 10px Inter, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#f3f4e9';ctx.fillText(side==='blue'?'B':'R',p.x,p.y+.5);
      ctx.font='500 10px Inter, sans-serif';ctx.lineWidth=3;ctx.strokeStyle='#0b151c';ctx.strokeText(side===team?'You':name(side),p.x,p.y+20);ctx.fillStyle=COLORS[side];ctx.fillText(side===team?'You':name(side),p.x,p.y+20);
    }
    const draw=now=>{
      if(disposed)return;
      const dt=Math.min((now-last)/1000,.05);last=now;
      const champion=own();let dx=0,dy=0;
      for(const key of keys){if(key==='w'||key==='arrowup')dy--;if(key==='s'||key==='arrowdown')dy++;if(key==='a'||key==='arrowleft')dx--;if(key==='d'||key==='arrowright')dx++;}
      if(dx||dy)moveDirection(game,team,dx,dy,dt);
      if(camera.follow)camera.center=toCapture(champion);
      if(hover&&!pointer&&!camera.follow&&camera.zoom>1&&document.hasFocus()){
        const edge=24;
        const speed=(p,span)=>Math.max(0,1-(span-p)/edge)-Math.max(0,1-p/edge);
        const step=420*dt/captureTransform(camera,width,height).scale;
        panCaptureCamera(camera,speed(hover.x,width)*step,speed(hover.y,height)*step);
      }
      ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#102027';ctx.fillRect(0,0,width,height);
      if(map){const t=captureTransform(camera,width,height);ctx.save();ctx.translate(t.offsetX,t.offsetY);ctx.scale(t.scale,t.scale);ctx.drawImage(map.image,0,0);
        if(fogRef.current)ctx.drawImage(fogLayer(game),0,0,WIDTH,HEIGHT);
        ctx.restore();
        for(const unit of game.units){
          if(unit.kind!=='tower'&&(!fogRef.current||seenBy(game,team,unit)))marker(unit);
        }
        if(champion.target){const [x,y]=champion.target,p=captureToScreen(camera,width,height,toCapture({x,y}));ctx.beginPath();ctx.arc(p.x,p.y,5,0,Math.PI*2);ctx.strokeStyle=COLORS[team];ctx.lineWidth=1.5;ctx.stroke();}
      }
      frame=requestAnimationFrame(draw);
    };
    frame=requestAnimationFrame(draw);
    return ()=>{
      disposed=true;cancelAnimationFrame(frame);observer.disconnect();map=null;
      for(const [event,handler] of [['pointerdown',down],['pointermove',move],['pointerleave',leave],['pointerup',up],['pointercancel',cancel],['contextmenu',context],['wheel',wheel]])canvas.removeEventListener(event,handler);
      host.removeEventListener('keydown',downKey);host.removeEventListener('keyup',upKey);host.removeEventListener('blur',blur);window.removeEventListener('blur',blur);
    };
  },[team,game]);
  useEffect(()=>{resetCaptureCamera(cameraRef.current);setFollow(false);setZoom(1);setMessage('');},[game]);
  const focus=()=>hostRef.current?.focus({preventScroll:true});
  const changeZoom=factor=>{zoomCaptureCamera(cameraRef.current,factor);setZoom(cameraRef.current.zoom);focus();};
  const toggleFollow=()=>{const c=cameraRef.current;followCaptureCamera(c,!c.follow,toCapture(champOf(game,team)));setFollow(c.follow);focus();};
  return <section className={`team-panel ${team}`} aria-label={`${name(team)} captured map view`}>
    <div className="panel-heading"><div className="team-name"><span className="team-indicator"/><h2>{name(team)} perspective</h2></div><span className="sighting">Captured Rift</span></div>
    <div className="viewport-shell">
      <div className="game-viewport capture-viewport" ref={hostRef} tabIndex={0} role="application" aria-label={`${name(team)} captured Rift. Zoom in and move the mouse to an edge to pan, scroll to zoom, click to move your preview marker.`}><canvas ref={canvasRef}/></div>
      <div className="camera-state"><span className={`camera-dot ${follow?'locked':''}`}/>{follow?'Following marker':'Free camera'}</div>
      <div className="camera-tools">
        <button className={`follow-button ${follow?'active':''}`} aria-pressed={follow} onClick={toggleFollow}>Follow champion</button>
        <button onClick={()=>{resetCaptureCamera(cameraRef.current);setFollow(false);setZoom(1);focus();}} aria-label={`Fit captured map in ${team} view`}>Fit</button>
        <div className="zoom-tools"><button onClick={()=>changeZoom(1/1.2)} aria-label={`Zoom out ${team} captured view`}>−</button><span>{Math.round(zoom*100)}%</span><button onClick={()=>changeZoom(1.2)} aria-label={`Zoom in ${team} captured view`}>+</button></div>
      </div>
      {status&&<div className="capture-load-status" role="status">{status}</div>}
      <span className="capture-view-label">Screenshot preview · snowy Rift</span>
    </div>
    <div className="capture-readout" role="status"><span className="team-indicator"/>{message||`Right-click to move the ${team} champion.`}</div>
  </section>;
}

export default function CapturedMapPreview() {
  const [game,setGame]=useState(createCapturedGame),[fog,setFog]=useState(true),[tool,setTool]=useState('move');
  useEffect(()=>{
    let last=performance.now(),frame;
    const advance=now=>{tick(game,(now-last)/1000);last=now;frame=requestAnimationFrame(advance);};
    frame=requestAnimationFrame(advance);
    return ()=>cancelAnimationFrame(frame);
  },[game]);
  return <main className="app captured-app">
    <header className="page-header"><div><h1>Fog of War Lab <span className="header-slashes">//</span></h1><p>Explore the snowy Rift from both teams’ perspectives.</p></div><span className="scene-mode"><span/>Captured map preview</span></header>
    <div className="capture-controls control-deck">
      <label className="toggle-capture-fog"><input type="checkbox" checked={fog} onChange={e=>setFog(e.target.checked)}/>Team fog of war</label>
      <label>Click action <select value={tool} onChange={e=>{game.tool=e.target.value;setTool(game.tool);}}>
        <option value="move">Move champion</option><option value="teleport">Teleport champion</option><option value="ward">Place stealth ward</option><option value="control">Place control ward</option><option value="farsight">Place farsight ward</option><option value="remove">Remove allied ward</option>
      </select></label>
      <button className="reset-button" onClick={()=>{setGame(createCapturedGame());setTool('move');}}>Reset map</button>
    </div>
    <div className="play-instructions"><span><b>Click</b> to use the selected action</span><span><b>Mouse at edge</b> to pan when zoomed in</span><span><b>Scroll</b> to zoom</span><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> to walk</span><span><kbd>Space</kbd> to recenter · <kbd>Y</kbd> to follow</span></div>
    <div className="game-screens">{['blue','red'].map(team=><CapturedView key={team} team={team} game={game} fog={fog}/>)}</div>
    <p className="source-note capture-source-note">Vision comes from allied champions, turrets and wards. Walls block sight and brush conceals its occupants. Terrain boundaries are approximate on the replay image.</p>
  </main>;
}
