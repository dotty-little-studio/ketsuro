import {chart,glassSite,bottom,top,radius,arcRadius} from './tumbler.js';

const fingerRadius=.172;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function wiping(ctx,camera,field,physics){
  const segments=[],canvas=ctx.canvas;
  let last=null,active=null,water;
  const demo=Number(ctx.set.demo)===1;
  function append(a,b,notify=true){
    segments.push({a,b});
    if(notify)water?.changedAt(a.t);
  }
  if(demo){
    let previous;
    for(let i=0;i<=54;i++){
      const f=i/54,e=f*f*(3-2*f);
      const point={...chart(-.85+1.31*e,.44-.37*e+.13*Math.sin(Math.PI*e)),t:12.5+2.15*f};
      if(previous)append(previous,point,false);
      previous=point;
    }
  }
  function read(e){
    const r=canvas.getBoundingClientRect(),x=camera.left+(e.clientX-r.left)/r.width*(camera.right-camera.left),
      y=camera.top-(e.clientY-r.top)/r.height*(camera.top-camera.bottom);
    if(x>-.85+radius(y+.25)-.01)return null;
    const pt=chart(x,y);
    return pt.h>bottom+.035 && pt.h<top?{...pt,t:Math.max(0,ctx.clock??0)}:null;
  }
  canvas.addEventListener('pointerdown',e=>{
    if(active!==null)return;
    last=read(e);if(!last)return;active=e.pointerId;canvas.setPointerCapture(e.pointerId);
    append({...last,t:Math.max(0,last.t-.005)},last);
  });
  canvas.addEventListener('pointermove',e=>{
    if(e.pointerId!==active)return;
    const next=read(e);
    if(next && last){next.t=Math.max(next.t,last.t+.001);append(last,next);}
    last=next;
  });
  const up=e=>{if(e.pointerId===active){last=null;active=null;}};
  canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',up);
  function step(states,t,dt){
    if(!segments.length||dt<=0)return;
    for(const {a,b} of segments){
      if(a.t>=t || b.t<t-dt-1e-9)continue;
      const duration=Math.max(.0001,b.t-a.t);
      const lo=clamp((t-dt-a.t)/duration,0,1),hi=clamp((t-a.t)/duration,0,1);
      const distance=(hi-lo)*Math.hypot(b.u-a.u,b.h-a.h);
      const samples=Math.max(1,Math.ceil(distance/(fingerRadius*.30)));
      for(let i=1;i<=samples;i++){
        const phase=lo+(hi-lo)*i/samples;
        displace(states,t,a,b,a.u+(b.u-a.u)*phase,a.h+(b.h-a.h)*phase);
      }
    }
  }
  function displace(states,t,a,b,u,h){
      field.collect(states,u,h,fingerRadius,true);
      for(const s of states){
        if(!['pinned','slide','nucleus'].includes(s.stage))continue;
        const d=s.contact??s.seat,fh=s.edge?d.h+(bottom-d.h)*s.slide:d.h;
        const dx=(d.u-u)*radius(h)/arcRadius,dy=fh-h;
        const dist=Math.hypot(dx,dy),reach=fingerRadius+physics.capRadius(s.main)*.88;
        if(dist>=reach)continue;
        let nx=dx,ny=dy;
        if(dist<1e-6){nx=b.u-a.u;ny=b.h-a.h;if(!nx&&!ny)ny=-1;}
        const norm=Math.hypot(nx,ny);
        const contact=glassSite(clamp(u+nx/norm*reach*arcRadius/radius(h),-2.50,2.52),clamp(h+ny/norm*reach,bottom+.015,top-.04));
        s.contact={...d,...contact};s.edge=null;s.slide=0;s.acc.set(0,0,0);s.primed=0;s.flowShape=0;
        if(s.stage==='slide')s.stage='pinned';
        if(!s.pushed){s.pushed=true;s.events=[...s.events,{t,type:'push',receiver:'glass',volume:s.main*1e9}];}
      }
  }
  return {step,pad:fingerRadius,attach(w){water=w;},segments};
}

