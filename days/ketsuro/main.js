import {run} from '/shared/runtime.js';
import {createWater,waterPhysics,glass,filmResolve} from '/shared/water/index.js';
import {attribute,float,mix,positionWorld,renderOutput,texture,uniform,vec2,vec3,vec4} from 'three/tsl';
import {metres,pitch,c,chart,glassSite,sideGeometry,anchor,bottom,arcRadius,radius} from './tumbler.js';
import {condensate} from './condensate.js';
import {wiping} from './wipe.js';

const wetGlass={...glass,flowCaps:true,contactLineSpeed:12e-6,pickupVolumeRatio:3.7/21,segments:40};
const physics=waterPhysics({metres,gravityDirection:[0,-c,-pitch],material:wetGlass});
function seats(field,random,amount){
  const drops=[];
  function seat(u,h,r,other={}){
    const site=glassSite(u,h);
    if(drops.some(d=>d.at.distanceTo(site.at)<(physics.capRadius(d.volume)+r/18)*(other.closePair?1:1.02)+(other.closePair?0:.001)))return null;
    const d={...site,id:drops.length,volume:physics.capVolume(r/18),mobility:.00078,trace:true,...other};
    drops.push(d);return d;
  }
  function visible(x,y,r,opts){const {u,h}=chart(x,y);return seat(u,h,r,opts);}
  const hero=visible(-.02,.82,1.52,{flow:.0019e-9,feedVolume:.038e-9});
  seat(hero.u,hero.h+(1.52+1.36+.0028)/(18*Math.hypot(1,.079)),1.36,{closePair:true,flow:.00175e-9,feedVolume:.035e-9});
  for(const [i,y] of [.53,.21,-.08,-.40,-.64,-.90].entries()){
    const {h}=chart(-.02,y);seat(hero.u+(i%2-.5)*.019,h,.50+.10*(i%3));
  }
  for(const [x,y,r] of [[-.62,.47,1.43],[.48,.63,1.48],[-.59,-.08,1.47],[.43,-.15,1.04],[-.23,-.52,.86],
    [.17,.71,.64],[.31,.38,.76],[-.40,.66,.58],[-.65,-.56,.75],[-.33,.10,.66],[.35,.132,1.42],[-.15,-.51,.57],[-.65,.06,.58],[.58,.18,1.00],[.65,-.52,.44],[.61,-.31,.65],[.56,.80,.70],[.61,.032,1.50],[-.32,.86,.55],[.24,.80,.39]]){
    const bead=visible(x,y,r);
    if(bead && x===-.59){
      bead.flow=.0019e-9;bead.feedVolume=.038e-9;
      // Two diffusion-fed caps on a colder meridian. Their initial
      // separation determines the contact time; the solver tests the load.
      const donor=1.43,gap=.016;
      seat(bead.u,bead.h+(r+donor+gap)/(18*Math.hypot(1,.079)),donor,
        {closePair:true,flow:.00175e-9,feedVolume:.035e-9});
      seat(bead.u+.013,bead.h-.54,.68);
    }
  }
  const n=Math.round(64*amount);
  for(let i=0;i<2200&&drops.length<n;i++){
    const x=-1.29+random()*2.15,y=-.98+random()*2.33;
    if(x>-.85+radius(y+.16)-.021||Math.abs(x+.02)<.128)continue;
    const c=chart(x,y);if(c.h<bottom+.11)continue;
    seat(c.u,c.h,.18+random()**1.55*.52);
  }
  const nuclei=[];
  for(const [x,y,seconds] of [[-.28,.36,3.8],[.24,-.38,10.5],[-.84,-.24,16.2]]){
    const p=chart(x,y),seed=field.precursor(p.u,p.h,.24-.002*seconds,.24);
    const init=physics.capVolume(seed.initialR/18),limit=physics.capVolume(seed.thresholdR/18);
    const d=seat(seed.u,seed.h,seed.initialR,{promoteVolume:limit,feedVolume:1.3*(limit-init),flow:(limit-init)/seconds});
    if(d)nuclei.push(d);
  }
  return {drops,nuclei};
}
// The foot images the dark interior of the room. Rays grazing the wet rim
// see the amber base of the lamp; a rectangular diffuser appears on its top.
// Integrate the extended shade over the entrance and exit pupils of the cap.
function contactOptics({light,through,room,foot,shape,reflectedRoom,transmittedRoom}){
  const xy=foot.xy,r=xy.length(),edge=r.smoothstep(.55,.95);
  const heel=positionWorld.y.negate().smoothstep(.59,.88);
  const inner=mix(through,room,heel.mul(.76)).mul(.42).mul(float(1).sub(r.smoothstep(.77,.96).mul(.42)));
  const lowAngle=positionWorld.x.mul(.26).add(.28);
  const deflection=xy.y.add(xy.x.mul(lowAngle));
  const bottom=deflection.negate().smoothstep(.20,.95);
  const arc=r.sub(.868).div(.155).pow2().negate().exp().mul(bottom.pow(2));
  const filament=r.sub(.937).div(.031).pow2().negate().exp().mul(bottom.pow(3));
  const shoulder=xy.x.add(positionWorld.x.mul(.16)).add(.44).abs().sub(.39).abs().div(.19).pow2().negate().exp();
  const rim=vec3(1,.38,.051).mul(arc.mul(.39).add(filament.mul(.70)).mul(float(.58).add(shoulder.mul(1.75))))
    .add(vec3(1,.75,.42).mul(shoulder.mul(filament).mul(2.15)));
  const pane=vec2(xy.x.add(xy.y.mul(.56)).add(.10).add(positionWorld.x.mul(.35)),xy.y.sub(xy.x.mul(.14)).sub(.73).sub(positionWorld.x.mul(.064)));
  const rect=pane.x.abs().div(.33).max(pane.y.abs().div(.10));
  const panel=float(1).sub(rect.smoothstep(.62,1.30)).mul(r.smoothstep(.35,.79));
  const cap=inner.add(rim).add(transmittedRoom.mul(.17)).add(reflectedRoom.mul(.38)).add(vec3(.38,.28,.19).mul(panel.mul(.23)))
    .add(vec3(.16,.057,.013).mul(edge.mul(.24)));
  return mix(cap,light,shape.smoothstep(.08,.85));
}
function roomLight(ray,p){
  // Finite lamp and shade, sampled by the refracted ray on the far side of
  // the tea and by the mirror ray on the camera side of the wall.
  const beam=ray.xy.sub(vec2(-.085,.38)).add(p.xy.mul(.033));
  const bulb=beam.div(vec2(.145,.079)).length().pow(2).negate().exp();
  const sash=beam.sub(vec2(.10,.045)).div(vec2(.045,.12)).length().pow(2).negate().exp();
  const shade=ray.xy.sub(vec2(-.32,.50)).div(vec2(.40,.23)).length();
  const panel=float(1).sub(shade.smoothstep(.78,1.07));
  return ray.z.lessThan(0).select(vec3(1,.50,.105).mul(bulb.mul(1.62).add(sash.mul(.52))),
    vec3(.72,.57,.43).mul(panel.mul(2.8)));
}
run(async ctx=>{
  const {THREE:T}=ctx,scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.01,20);
  camera.position.z=6;scene.background=new T.Color('#221408');
  const map=await new T.TextureLoader().loadAsync(new URL('./room.webp',import.meta.url).href);
  map.colorSpace=T.SRGBColorSpace;
  // The radiance bake stores the warm room through the glass. Set the black
  // point for tea and let the narrow caustics use the rest of the display.
  const display=(rgb,alpha,space)=>renderOutput(vec4(rgb.max(0).pow(1.26).mul(1.06),1),T.NoToneMapping,space);
  const optics=filmResolve(ctx,scene,display),field=condensate(ctx.random,physics);
  const amount=Math.max(0,Math.min(2,Number(ctx.set.dew??1)));
  const {drops,nuclei}=amount?seats(field,ctx.random,amount):{drops:[],nuclei:[]};
  const encoded=texture(map,positionWorld.xy.div(4.2).add(.5)).rgb;
  const peak=encoded.r.max(encoded.g).max(encoded.b);
  const base=encoded.mul(float(.45).div(peak.oneMinus().max(.015)).max(1));
  const plate=new T.MeshBasicNodeMaterial();plate.colorNode=base;
  const room=new T.Mesh(new T.PlaneGeometry(6,6),plate);room.position.z=-1.5;scene.add(room);
  const uv=attribute('surfaceChart','vec2'),wall=new T.MeshBasicNodeMaterial();
  let colour=amount?field.shader(uv,base):base;
  const precursorNodes=nuclei.map(d=>{
    const node=uniform(new T.Vector3(d.u,d.h,0));
    const q=uv.sub(node.xy).div(node.z.max(.00001)),rr=q.length();
    const covered=float(1).sub(rr.smoothstep(.91,1)).mul(node.z.greaterThan(0));
    colour=mix(colour,base.mul(.54).add(vec3(.25,.12,.035).mul(q.y.negate().max(0))),covered);
    return node;
  });
  wall.colorNode=colour;
  scene.add(new T.Mesh(sideGeometry(),wall));
  const wipe=wiping(ctx,camera,field,physics);
  const light={background:map,opening:float(1),toSun:new T.Vector3(-.42,.7,.4).normalize(),
    revealPoint:[-3,4,8],sunColor:[1,.66,.24],revealColor:[.16,.09,.04],highlightColor:[.32,.20,.09],
    irradiance:9,nearDistance:.056,farDistance:1.85,flowCaps:true,roomRadiance:roomLight,contactOptics};
  let measured={};
  const water=createWater(ctx,{physics,drops,camera,optics,light,anchor,collide:()=>null,lowest:()=>-1.65,end:Infinity,seedClearanceMetres:.0000005,staticSurface:true,shutterIntervals:4,
    joinSite(p,site){const {u,h}=chart(p.x,p.y);return {...site,...glassSite(u,h)};},
    surfaceStep(states,t,dt){
      if(t===0)for(const s of states){
        const d=s.seat;if(s.stage!=='nucleus')field.collect(states,d.u,d.h,physics.capRadius(s.main)*.96,false,true);
      }
      wipe.step(states,t,dt);
    },collectFilm(s,all,from,to){
      const d=s.contact??s.seat,r=physics.capRadius(s.main)/(s.flowStretch??1);
      const stretch=s.flowStretch??1,q=s.flowShape??0;
      const h=d.h+(bottom-d.h)*to,oldH=d.h+(bottom-d.h)*from;
      return field.collect(all,d.u,h,r,false,false,stretch*stretch,q)
        +field.recedingFilm(all,d,h,oldH,r,stretch,q);
    },
    afterPose(states){
      field.sync(states);
      for(const [i,d] of nuclei.entries()){
        const s=states[d.id],site=s.contact??d;
        precursorNodes[i].value.set(site.u,site.h,s.stage==='nucleus'?physics.capRadius(s.main):0);
      }
      measured={fingerPickup:states[0].fingerPickup??0};
    }
  });
  if(water){scene.add(water.mesh);if(water.exposureMesh)scene.add(water.exposureMesh);wipe.attach(water);}
  const hazeCount=field.count();
  return {scene,camera,update(){ctx.renderer.setRenderTarget(optics.plate);water?.update(ctx.clock);},
    resize(w,h){
      const ratio=w/h;
      camera.top=Math.min(1.68,Math.max(1,1/ratio));camera.bottom=-camera.top;
      const half=camera.top*ratio,centre=.48*Math.max(0,1-half);
      camera.left=centre-half;camera.right=centre+half;camera.updateProjectionMatrix();
      optics.resize(ctx.canvas.width,ctx.canvas.height);ctx.renderer.setRenderTarget(optics.plate);
    },
    state(){return {dew:water?.state()??[],hazeCount,hazeLive:amount?hazeCount-field.removed():0,...measured,strokes:wipe.segments.length};}
  };
},{loop:10,seed:14120,fps:30,background:'#21160e'});

