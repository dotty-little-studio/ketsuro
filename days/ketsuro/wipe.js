import {chart,glassSite,bottom,top,radius,arcRadius} from './tumbler.js';

import {leaveCap} from './condensation-life.js';

const pad=.172, liftFraction=.84, uptakeTime=.029, minimumContact=.070;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const ease=x=>{x=clamp(x,0,1);return x*x*(3-2*x);};

// Independent chronological logs. A stationary contact keeps exchanging liquid
// until lift. Only the movement between samples supplies tangential traction.
export function wiping(ctx,camera,field,physics){
  const canvas=ctx.canvas,script=[],live=[];
  let active=null,previous,openContact,sequence=0,water,downAt=0;
  function segment(list,a,b,end=b.t){
    const item={a,b,end};list.push(item);return item;
  }
  if(Number(ctx.set.demo)===1){
    let prev;
    for(let i=0;i<=54;i++){
      const f=i/54,e=f*f*(3-2*f);
      const pt={...chart(-.85+1.31*e,.44-.37*e+.13*Math.sin(Math.PI*e)),t:12.5+2.15*f,stroke:0};
      if(prev){const seg=segment(script,prev,pt);if(i===54)seg.lift=true;}
      prev=pt;
    }
  }
  function read(e){
    const r=canvas.getBoundingClientRect(),x=camera.left+(e.clientX-r.left)/r.width*(camera.right-camera.left),
      y=camera.top-(e.clientY-r.top)/r.height*(camera.top-camera.bottom);
    const pt={...chart(x,y),pressure:e.pressure||.5};
    return Math.abs(x+.85)<radius(pt.h)-.002 && pt.h>bottom+.035 && pt.h<top?pt:null;
  }
  function clock(){return Math.max(0,ctx.clock??0)+1e-6;}
  function record(point,span=1/120){
    // A new sample starts at the current clock. Invalidate future snapshots
    // after a manual rewind, without replaying any elapsed part of this frame.
    const t=Math.max(clock(),openContact?.b.t??0);
    if(openContact){
      openContact.end=point?t:Math.max(t,downAt+minimumContact);
      if(!point)openContact.lift=true;
    }
    if(point){
      const start=previous??point;
      const a={...start,t,stroke:sequence};
      const b={...point,t:t+(previous?span:.001),stroke:sequence};
      openContact=segment(live,a,b,Infinity);
    }else openContact=null;
    previous=point;water?.changedAt(t);
  }
  canvas.addEventListener('pointerdown',e=>{
    if(active!==null || e.button!==0)return;
    active=e.pointerId;sequence++;downAt=clock();canvas.setPointerCapture(active);record(read(e));
  });
  canvas.addEventListener('pointermove',e=>{
    if(e.pointerId!==active)return;
    const samples=e.getCoalescedEvents?.()??[];
    // Preserve the measured path inside a coalesced packet, with one bounded
    // presentation interval for the entire packet. No historical replay.
    const points=samples.length?samples:[e];
    for(const sample of points){
      const point=read(sample);
      if(point || previous)record(point,1/(120*points.length));
    }
  });
  const lift=e=>{if(e.pointerId===active){record(null);active=null;}};
  for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,lift);

  function retain(root,stroke,u,h,volume,t,du,dh,kind='film'){
    if(!(volume>0))return;
    const speed=Math.hypot(du,dh),nx=speed?-dh/speed:0,ny=speed?du/speed:1;
    const list=root.surfaceLiquid??[];
    let index=-1;
    for(let i=list.length-1;i>=Math.max(0,list.length-64);i--){
      const p=list[i];
      if(p.stroke===stroke && p.kind===kind && Math.hypot(p.u-u,p.h-h)<.045){index=i;break;}
    }
    const old=index>=0?list[index]:null;
    const v=(old?.volume??0)+volume;
    const item={stroke,kind,u:old?(old.u*old.volume+u*volume)/v:u,h:old?(old.h*old.volume+h*volume)/v:h,
      volume:v,t,dx:speed?du/speed:1,dy:speed?dh/speed:0,seed:old?.seed??stroke*3.17+list.length*.71,
      drain:kind==='film' && v> .018e-9 ? Math.min(.095,.012+v*1e9*.13):0};
    root.surfaceLiquid=list.slice();if(index>=0)root.surfaceLiquid[index]=item;else root.surfaceLiquid.push(item);
    if(root.surfaceLiquid.length>512){
      const discarded=root.surfaceLiquid.slice(0,-512);
      root.budget={...root.budget,drained:(root.budget?.drained??0)+discarded.reduce((n,p)=>n+p.volume,0)};
      root.surfaceLiquid=root.surfaceLiquid.slice(-512);
    }
  }
  function gather(states,volume,u,h,du,dh,t,stroke,fromHaze=false){
    if(!volume)return;
    const root=states[0],previous=root.carried?.[stroke]??{volume:0,beads:0,haze:0};
    root.carried={...root.carried,[stroke]:{...previous,volume:previous.volume+volume*liftFraction,
      [fromHaze?'haze':'beads']:previous[fromHaze?'haze':'beads']+volume*liftFraction}};
    if(fromHaze)root.budget={...root.budget,hazeRetained:(root.budget?.hazeRetained??0)+volume*(1-liftFraction)};
    const speed=Math.hypot(du,dh),nx=speed?-dh/speed:0,ny=speed?du/speed:1;
    // Collected water follows the moving contact. Uneven allocation and the
    // physical residence time thicken slow turns, instead of stamping a rim.
    retain(root,stroke,u-du*.7,h-dh*.7,volume*.10,t,du,dh);
    for(const side of [-1,1]){
      const jitter=.84+.10*Math.sin(31*u+19*h+side);
      retain(root,stroke,u+side*pad*nx*jitter,h+side*pad*ny*jitter,
        volume*.03,t,du,dh,'edge');
    }
  }
  function touch(states,t,dt,u,h,du,dh,stroke){
    const root=states[0],scale=radius(h)/arcRadius;
    // The swept haze is sampled only after the contact travels a fraction
    // of its width. Bead exchange still uses every 240 Hz solver tick.
    const key=stroke===0?'demoPad':'livePad',last=root[key];
    if(!last || last.stroke!==stroke || Math.hypot((last.u-u)*scale,last.h-h)>pad*.075){
      const collected=field.collect(states,u,h,pad,true,false,1,0,t);
      gather(states,collected,u,h,du,dh,t,stroke,true);root[key]={stroke,u,h};
    }
    if(du||dh){
      root.surfaceLiquid=(root.surfaceLiquid??[]).map(p=>{
        if(p.stroke===stroke)return p;
        const y=p.h-(p.drain??0)*Math.max(0,t-p.t-1);
        const w=ease((pad-Math.hypot((p.u-u)*scale,y-h))/(pad*.7));
        return w?{...p,u:p.u+du*w,h:y+dh*w,t,dx:du/Math.hypot(du,dh),dy:dh/Math.hypot(du,dh),drain:0}:p;
      });
    }
    for(const s of states){
      if(s.stage!=='pinned' && s.stage!=='slide' && s.stage!=='nucleus')continue;
      const site=s.contact??s.seat,head=s.edge?site.h+(bottom-site.h)*s.slide:site.h;
      const r=physics.capRadius(s.main),distance=Math.hypot((site.u-u)*scale,head-h);
      const overlap=ease((pad+r-distance)/(2*Math.max(.001,r)));
      if(!overlap)continue;
      const pressure=ease((pad+.2*r-distance)/(pad*.62));
      // A cap at the leading rim must pass under the pad. Matching all of
      // the pad's displacement let it surf ahead without being picked up.
      const traction=.45*overlap*(1-.8*pressure);
      const dx=du*traction,dy=dh*traction;
      if(!s.pushed)s.events=[...s.events,{t,type:'push',receiver:'glass',volume:s.main*1e9}];
      s.pushed=true;
      if(s.edge||dx||dy||!s.contact){
        const next=glassSite(clamp(site.u+dx,-2.70,2.70),clamp(head+dy,bottom+.003,top-.005));
        s.contact={...site,...next};s.edge=null;s.slide=0;s.primed=0;s.acc.set(0,0,0);
        if(s.stage==='slide'){s.stage='pinned';s.flowShape=0;s.flowStretch=1;s.join=null;}
      }
      s.gripThrough=t;
      if(dx||dy){
        const speed=Math.hypot(dx*scale,dy)/dt;
        s.gripX=dx*scale/(speed*dt);s.gripY=dy/(speed*dt);
        s.gripStretch=.27*ease(speed/1.1);s.gripTime=t;
      }
      if(pressure<=0)continue;
      // Time accounts for a stationary contact. Travel accounts for fresh
      // finger surface sweeping through the cap. Integrate both along the
      // path, so sparse events cannot transport an almost intact old cap.
      const travel=Math.hypot((du-dx)*scale,dh-dy);
      const exchange=pressure*(dt/uptakeTime+travel/(.45*Math.max(r,.001)));
      let amount=s.main*(-Math.expm1(-exchange));
      if(s.main-amount<.000018e-9){amount=s.main;s.stage='absorbed';}
      s.main-=amount;
      s.padLift=(s.padLift??0)+amount*liftFraction;
      gather(states,amount,u,h,du,dh,t,stroke);

    }
  }
  function step(states,t,dt){
    if(dt<=0)return;
    for(const stream of [script,live]){
      // Binary search matters during a long scrub, including backwards seeks.
      let lo=0,hi=stream.length;
      while(lo<hi){const mid=(lo+hi)>>>1;if(stream[mid].end<=t-dt)lo=mid+1;else hi=mid;}
      for(let i=lo;i<stream.length;i++){
        const {a,b,end,lift}=stream[i];if(a.t>=t)break;
        const duration=b.t-a.t,start=Math.max(a.t,t-dt),stop=Math.min(t,end);
        if(stop<=start)continue;
        const f0=clamp((start-a.t)/duration,0,1),f1=clamp((stop-a.t)/duration,0,1);
        const du=(b.u-a.u)*(f1-f0),dh=(b.h-a.h)*(f1-f0);
        const n=Math.max(1,Math.ceil(Math.hypot(du,dh)/(pad*.10)));
        for(let j=1;j<=n;j++){
          const f=f0+(f1-f0)*j/n;
          touch(states,t,(stop-start)/n,a.u+(b.u-a.u)*f,a.h+(b.h-a.h)*f,du/n,dh/n,a.stroke);
        }
        if(lift && end>t-dt && end<=t){
          const root=states[0],carried=root.carried?.[a.stroke];
          if(carried?.volume){
            const portion=.38,volume=carried.volume*portion;
            if(leaveCap(states,b.u,b.h,volume,t)){
              const beadReturn=carried.beads*portion;
              let held=states.reduce((n,s)=>n+(s.padLift??0),0);
              for(const s of states)if(s.padLift)s.padLift*=Math.max(0,1-beadReturn/Math.max(held,1e-20));
              // Haze returning from the hand enters the cap-side ledger here.
              root.budget={...root.budget,hazeRetained:(root.budget?.hazeRetained??0)+carried.haze*portion};
            }
            const next={...root.carried};delete next[a.stroke];root.carried=next;
          }
        }
      }
    }
  }
  function compact(time){
    let cut=0;while(cut<live.length && live[cut].end<time-90)cut++;
    if(cut){live.splice(0,cut);live.offset=(live.offset??0)+cut;}
  }
  return {step,compact,pad,streams:[script,live],get count(){return script.length+live.length;},attach(w){water=w;}};
}

