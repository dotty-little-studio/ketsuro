import {glassSite,bottom} from './tumbler.js';

// Open, continuously cooled surface. The initial reservoir and its first
// twenty seconds are untouched. Thereafter vapour supplies the catchments.
// Rates are a fitted allocation of the diffusion budget in WATER-PHYSICS.md.
export function condensationLife(physics,field,count){
  const empty=new Set(['gone','merged','absorbed','wicked']);
  function step(states,time,dt){
    if(!dt)return;
    const root=states[0];
    if(Math.floor((time-dt)+1e-6)!==Math.floor(time+1e-6)){
      field.recover(states,time);
      for(const s of states){
        if(s.events.length>48)s.events=s.events.slice(-48);
        if(s.trails?.length>96)s.trails=s.trails.slice(-96);
      }
      const retained=root.surfaceLiquid??[];
      const keep=retained.filter(p=>time-p.t<75 && p.h-(p.drain??0)*Math.max(0,time-p.t-1)>bottom);
      if(keep.length!==retained.length){
        const lost=retained.reduce((n,p)=>n+p.volume,0)-keep.reduce((n,p)=>n+p.volume,0);
        root.surfaceLiquid=keep;
        root.budget={...root.budget,drained:(root.budget?.drained??0)+lost};
      }
    }
    if(time<=20)return;
    let added=0,drained=0;
    for(let i=0;i<states.length;i++){
      const s=states[i],d=s.seat;
      if(s.stage==='pendant' && s.edge && s.slide>=1){
        s.gripThrough=time;
        // At the rolled heel the remaining film drains into the unseen
        // underside. Explicit sink, rather than an ever-growing pinned pool.
        const loss=s.main*(-Math.expm1(-dt/2));
        s.main-=loss;drained+=loss;
        if(s.main<1e-15){drained+=s.main;s.main=0;s.stage='gone';}
      }
      if(i>=count)continue; // Finger deposits drain, but do not nucleate.
      if(empty.has(s.stage)){
        s.vacantSince??=time;
        if(time-s.vacantSince<5+(i*17%9))continue;
        // An occupied contact does not nucleate a second cap inside it.
        s.vacantSince=time;
        if(states.some(other=>{
          if(other===s || empty.has(other.stage))return false;
          const site=other.contact??other.seat;
          const h=other.edge?site.h+(bottom-site.h)*other.slide:site.h;
          return Math.hypot(site.u-d.u,h-d.h)<1.15*physics.capRadius(other.main);
        }))continue;
        drained+=s.main+s.feed;
        s.main=1e-16;s.feed=0;s.contact=null;s.hit=null;s.sent=null;
        s.stage='pinned';s.slide=0;s.edge=null;s.join=null;s.flowShape=0;s.flowStretch=1;
        s.primed=0;s.age=0;s.acc.set(0,0,0);s.vel.set(0,0,0);
        s.events=[...s.events,{t:time,type:'nucleation',receiver:'glass',volume:s.main*1e9}];
        added+=s.main;
      }else s.vacantSince=undefined;
      if(s.stage!=='pinned' && s.stage!=='nucleus')continue;
      // Larger catchments drain towards the already established macro sites.
      const target=d.volume*1.055;
      const rate=Math.max(0,target-s.main)/(11+(i*7%9));
      const growth=rate*dt*Math.min(1,(time-20)/8);
      s.main+=growth;added+=growth;
    }
    root.budget={...root.budget,condensed:(root.budget?.condensed??0)+added,
      drained:(root.budget?.drained??0)+drained};
  }
  return {step,state(states){
    return {bodies:states.length,live:states.filter(s=>!empty.has(s.stage)).length,
      residuals:states[0].surfaceLiquid?.length??0,
      checkpointsSeconds:4,condensedMicrolitres:(states[0].budget?.condensed??0)*1e9};
  }};
}

// Liquid returned at lift is drawn and evolved by the existing cap solver.
// Empty slots never alter the initial population or the initial events.
export function leaveCap(states,u,h,volume,time){
  if(volume<1e-15)return false;
  const s=states.find(s=>s.seat.dormant && ['gone','merged','absorbed'].includes(s.stage));
  if(!s)return false;
  const root=states[0];
  if(s.main>0)root.budget={...root.budget,drained:(root.budget?.drained??0)+s.main};
  s.main=volume;s.feed=0;s.stage='pinned';s.contact=glassSite(u,Math.max(bottom+.008,h));
  s.edge=null;s.slide=0;s.join=null;s.hit=null;s.sent=null;s.primed=0;
  s.flowShape=0;s.flowStretch=1;s.age=0;s.acc.set(0,0,0);
  s.events=[...s.events,{t:time,type:'finger-deposit',receiver:'glass',volume:volume*1e9}];
  return true;
}

