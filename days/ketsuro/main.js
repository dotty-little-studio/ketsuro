import {run} from '/shared/runtime.js';
import {createWater,waterPhysics,glass,filmResolve} from '/shared/water/index.js';
import {attribute,cameraProjectionMatrix,float,mix,screenUV,positionWorld,normalWorld,refract,renderOutput,texture,uniform,vec2,vec3,vec4} from 'three/tsl';
import {metres,pitch,c,chart,glassSite,sideGeometry,anchor,bottom,arcRadius,radius} from './tumbler.js';
import {condensate} from './condensate.js';
import {pinnedGlass} from './pinning.js';
import {wiping} from './wipe.js';
import {condensationLife} from './condensation-life.js';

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
// The contact layer sees finite lights. Mirrors on opposite sides of the
// tumbler see different portions of the shade and a narrow return at right.
function lobe(ray,p,centre,radii){
  const v=vec3(...centre).sub(p),t=ray.dot(v).max(0);
  const q=ray.mul(t).sub(v).div(vec3(...radii));
  return q.dot(q);
}
function roomLight(ray,p){
  // Soft diffuser across the room. Intersect in room coordinates rather
  // than stamping its picture in the tangent disk of every water cap.
  const z=ray.z.max(.06),q=p.xy.add(ray.xy.mul(float(6.8).sub(p.z).div(z)));
  const y=q.y.sub(1.76).sub(q.x.mul(.37));
  const shade=q.x.add(.14).add(y.mul(.83)).div(1.67).pow2().pow2().add(y.div(1.14).pow2());
  const diffuser=shade.smoothstep(.68,1.42).oneMinus().mul(y.mul(.55).sub(q.x.mul(.29)).add(.79).clamp(.12,1.5));
  const slat=q.x.add(.91).add(y.mul(.68)).div(.18).pow2().negate().exp();
  const side=lobe(ray,p,[4.1,1.57,3.43],[.87,.49,1.65]);
  const post=lobe(ray,p,[4.12,-.06,1.2],[.28,.82,.11]);
  const sill=lobe(ray,p,[-2.9,-1.55,2.67],[.35,.83,.18]);
  return vec3(1,.78,.59).mul(diffuser.mul(slat.mul(-.42).add(1)).mul(7.6).add(side.pow2().negate().exp().mul(5.2)))
    .add(vec3(1,.47,.106).mul(post.negate().exp().mul(7.1).add(sill.negate().exp().mul(8.2))));
}
function capLight(map,wake,{foot,F,reflectedRoom,host,room,shape}){
  const P=positionWorld,C=attribute('waterCenter','vec3');
  // Undo the glass's pitch. Distance of the cap centre above the tapered
  // wall is half its height. This works for the shutter instances too.
  const axial=C.y.mul(c).add(C.z.mul(pitch));
  const radial=vec2(C.x.add(.85),C.z.mul(c).sub(C.y.mul(pitch)));
  const height=radial.length().sub(axial.add(.8).mul(.079).add(1.68)).max(.0001);
  const size=height.smoothstep(.002,.016);
  const dir=radial.normalize();
  const W=vec3(dir.x,dir.y.mul(-pitch).sub(.079*c),dir.y.mul(c).sub(.079*pitch)).normalize();
  const I=vec3(0,0,-1),N=normalWorld.normalize();
  // Snell at the cap, then the locally parallel faces of the glass. The
  // projected room already includes the dry cylinder's own deflection.
  const inside=refract(I,N,1/1.333);
  const ray=refract(inside,W,1.333/1.34);
  const bare=refract(I,W,1/1.34);
  const slope=v=>v.xy.div(v.z.negate().max(.32));
  const offset=slope(ray).sub(slope(bare));
  const image=P.xy.add(offset.mul(dir.y.mul(.66).add(.48)));
  const lod=size.mul(-1.35).add(4.65).add(offset.length().mul(2));
  const scene=texture(map,image.div(4.2).add(.5)).level(lod).rgb;
  const r=foot.xy.length();
  // Integrate a short, inverted image of nearby moisture. Fade its
  // contribution before a ray would sample outside the current frame.
  const half=vec2(cameraProjectionMatrix.element(0).x,cameraProjectionMatrix.element(1).y);
  const border=screenUV.sub(.5).abs().mul(-2).add(1).div(half);
  const distance=border.x.min(border.y);
  const local=mix(host,room,distance.smoothstep(.37,.59).mul(.33));
  const core=mix(scene,local,distance.smoothstep(.12,.29).mul(.30))
    .mul(.70).mul(r.smoothstep(.82,1).mul(-.65).add(1));
  // Intersect the ray with the opposite tapered wall. On the entrance
  // surface one root is zero. At the far root, leave the tea for air.
  const axis=vec3(0,c,pitch),up=ray.dot(axis);
  const origin=vec3(dir.x,dir.y.mul(-pitch),dir.y.mul(c));
  const chord=ray.dot(origin).sub(up.mul(.079)).mul(-2).mul(radial.length())
    .div(up.pow2().mul(-1.006241).add(1).max(.01)).max(0);
  const far=P.add(ray.mul(chord));
  const across=origin.mul(radial.length()).add(ray.sub(axis.mul(up)).mul(chord));
  const back=across.normalize().sub(axis.mul(.079)).normalize();
  const outgoing=refract(ray,back.negate(),1.34);
  const pass=outgoing.dot(outgoing).clamp();
  // The shade has two bright vertical reveals. A finite background plane
  // makes these drift apart or slip out of the pupil as the glass curves.
  const lamp=far.xy.add(outgoing.xy.mul(far.z.add(3.9).max(.08).div(outgoing.z.negate().max(.28))));
  const strip=(x,w)=>lamp.x.sub(x).div(w).pow2().negate().exp();
  const bar=strip(-.48,.067).mul(1.45).add(strip(-1.66,.115).mul(1.94));
  const pool=lamp.y.sub(1.83).div(1.32).pow2().negate().exp();
  const edge=lamp.y.sub(1.29).add(lamp.x.mul(.22)).div(.12).pow2().negate().exp();
  const diffuse=lamp.x.add(1.1).div(1.26).pow2().add(lamp.y.sub(1.46).div(1.32).pow2()).negate().exp();
  const diff=ray.sub(bare);
  const a=diff.x.mul(dir.y).sub(diff.z.mul(dir.x));
  const b=diff.dot(axis);
  const v=b.add(a.mul(P.x.mul(.46).add(.081))).add(a.pow2().mul(1.67)).add(P.y.mul(.047));
  const rim=v.sub(.182).div(.074).pow2().negate().exp();
  const taper=v.sub(.219).div(.009).pow2().negate().exp();
  const gate=b.smoothstep(.016,.145);
  const beam=pool.mul(bar).add(edge.mul(.28)).add(diffuse.mul(.29)).mul(pass);
  // Brass catches the side of the lamp in the rear image. Its bright
  // core resolves only in the larger pupils.
  const glow=lamp.x.add(.84).sub(lamp.y.mul(.24)).div(size.mul(-.11).add(.18)).pow2()
    .add(lamp.y.sub(1.82).div(.39).pow2()).negate().exp().mul(pass);
  const focus=vec3(1,.402,.077).mul(beam).mul(gate.mul(.95).add(.05))
    .add(vec3(1,.65,.27).mul(glow).mul(gate).mul(1.66))
    .add(vec3(1,.369,.046).mul(rim).mul(foot.y.negate().max(0)).mul(.31))
    .add(vec3(1,.72,.40).mul(taper).mul(gate).mul(beam.add(.34)));
  // The liquid ends at H = -.578 in bake-room.py. A ray crossing this
  // transition sees the rolled glass foot long before the opposite tea wall.
  // Project the cap's differential Snell deflection onto that nearer image.
  const heel=axial.negate().smoothstep(.365,.587).mul(size);
  const footRay=refract(inside,W,1.333/1.52),dryFoot=refract(I,W,1/1.52);
  const bend=slope(footRay).sub(slope(dryFoot));
  const depth=dir.y.mul(.49).add(.27).mul(r.pow2().mul(.66).add(1));
  const sample=P.xy.add(bend.mul(depth).mul(vec2(1.68,1.13)));
  const source=texture(map,sample.div(4.2).add(.5)).level(r.mul(1.12).add(.45)).rgb;
  const peak=source.r.max(source.g).max(source.b);
  const glass=source.mul(float(.45).div(peak.oneMinus().max(.015)).max(1));
  // One internal return from the horizontal step. The curved edge
  // compresses the reflected light into a much smaller inverted band.
  const stepImage=vec2(P.x.add(bend.x.mul(2.48)),P.y.mul(-.38).sub(1.361).add(bend.y.mul(1.74)));
  const second=texture(map,stepImage.div(4.2).add(.5)).level(1.1).rgb;
  const returnLight=second.mul(second.r.mul(1.7).add(.12));
  const rimBand=r.sub(.927).div(.021).pow2().negate().exp();
  const grazing=foot.x.mul(-.68).add(.39).clamp().mul(foot.y.sub(.41).mul(3.4).pow2().negate().exp());
  const lip=vec3(1,.51,.14).mul(rimBand).mul(grazing).mul(.56);
  const roll=glass.mul(1.24).add(returnLight.mul(1.46)).mul(r.smoothstep(.87,1).mul(-.61).add(1)).add(lip);
  const body=mix(core.add(focus),roll.add(focus.mul(.55)),heel);
  const lens=body.mul(F.oneMinus()).add(reflectedRoom);

  // Continue the film over the uphill contact line of moving caps only.
  // Recover the chart at this pixel on the wall, behind the convex surface.
  const dx=P.x.add(.85);
  const h=P.y.add(dir.y.mul(1.68).mul(pitch)).div(c);
  const wallR=h.add(.8).mul(.079).add(1.68);
  const H=P.y.add(wallR.pow2().sub(dx.pow2()).max(.001).sqrt().mul(pitch)).div(c);
  const U=dx.div(H.add(.8).mul(.079).add(1.68)).clamp(-.999,.999).asin().mul(arcRadius);
  const track=wake.profile(vec2(U,H));
  const join=track.clear.mul(foot.y.smoothstep(.34,.93)).mul(shape.negate().smoothstep(.16,.205));
  const film=texture(map,P.xy.div(4.2).add(.5)).level(0).rgb.mul(track.hollow.oneMinus());
  return mix(lens,film,join).add(track.light.mul(foot.y.smoothstep(.24,.76)));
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
  const originalCount=drops.length;
  if(amount)for(let i=0;i<12;i++)drops.push({...glassSite(-2.6,2.2),id:drops.length,volume:0,dormant:true,mobility:.00078,trace:true});
  const life=condensationLife(physics,field,originalCount);
  const encoded=texture(map,positionWorld.xy.div(4.2).add(.5)).rgb;
  const peak=encoded.r.max(encoded.g).max(encoded.b);
  const base=encoded.mul(float(.45).div(peak.oneMinus().max(.015)).max(1));
  const plate=new T.MeshBasicNodeMaterial();plate.colorNode=base;
  const room=new T.Mesh(new T.PlaneGeometry(6,6),plate);room.position.z=-1.5;scene.add(room);
  const uv=attribute('surfaceChart','vec2'),wall=new T.MeshBasicNodeMaterial();
  let colour=amount?field.shader(uv,base,texture(map,positionWorld.xy.div(4.2).add(.5)).level(5).rgb):base;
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
  const pins=pinnedGlass(drops,physics,wetGlass);
  const light={pinnedCap:pins.pinnedCap,unobstructedWall:true,background:map,opening:float(1),toSun:new T.Vector3(-.42,.7,.4).normalize(),
    revealPoint:[-3,4,8],sunColor:[1,.66,.24],revealColor:[.16,.09,.04],highlightColor:[.32,.20,.09],
    irradiance:9,nearDistance:.24,farDistance:.51,flowCaps:true,roomRadiance:roomLight,contactOptics:optical=>capLight(map,field.wake,optical)};
  let measured={};
  const suppliedCaps=drops.reduce((v,d)=>v+(d.volume+(d.feedVolume??0))*1e9,0);
  const water=createWater(ctx,{physics,drops,camera,optics,light,anchor,collide:()=>null,lowest:()=>-1.65,end:Infinity,seedClearanceMetres:.0000005,staticSurface:true,shutterIntervals:4,checkpointWindow:4,
    joinSite(p,site){const {u,h}=chart(p.x,p.y);return {...site,...glassSite(u,h)};},
    surfaceStep(states,t,dt){
      if(t===0)for(const s of states){
        const d=s.seat;if(s.stage!=='nucleus')field.collect(states,d.u,d.h,physics.capRadius(s.main)*.96,false,true,1,0,t);
      }
      states[0].waterClock=t;life.step(states,t,dt);
      wipe.step(states,t,dt);
    },collectFilm(s,all,from,to){
      const d=s.contact??s.seat,r=physics.capRadius(s.main)/(s.flowStretch??1);
      const stretch=s.flowStretch??1,q=s.flowShape??0;
      const h=d.h+(bottom-d.h)*to,oldH=d.h+(bottom-d.h)*from;
      return field.collect(all,d.u,h,r,false,false,stretch*stretch,q,all[0].waterClock??0)
        +field.recedingFilm(all,d,h,oldH,r,stretch,q);
    },
    afterPose(states){
      pins.sync(states,ctx.clock);
      field.sync(states,wipe,ctx.clock);
      for(const [i,d] of nuclei.entries()){
        const s=states[d.id],site=s.contact??d;
        precursorNodes[i].value.set(site.u,site.h,s.stage==='nucleus'?physics.capRadius(s.main):0);
      }
      const haze=Math.max(0,(states[0].fingerPickup??0)-(states[0].budget?.hazeRetained??0)*1e9);
      const beads=states.reduce((v,s)=>v+(s.padLift??0)*1e9,0);
      const film=states.reduce((v,s)=>v+(s.wetPrints??[]).reduce((sum,p)=>sum+p.volume*1e9,0),0);
      const caps=states.reduce((v,s)=>v+s.main*1e9,0);
      const feed=states.reduce((v,s)=>v+s.feed*1e9,0);
      const swept=states.reduce((v,s)=>v+(s.filmVolume??0)*1e9,0);
      const budget=states[0].budget??{};
      const carried=Object.values(states[0].carried??{}).reduce((n,p)=>n+p.volume,0)*1e9;
      const displaced=(states[0].surfaceLiquid??[]).reduce((n,p)=>n+p.volume,0)*1e9;
      const error=caps+feed+beads+film+displaced+(budget.drained??0)*1e9-swept-suppliedCaps-(budget.condensed??0)*1e9-(budget.hazeRetained??0)*1e9;

      measured={fingerPickup:haze+beads,fingerHaze:haze,fingerBeads:beads,contactFilm:film,
        waterLedger:{unit:'microlitres',suppliedCaps,caps,feed,swept,finger:beads,retained:film+displaced,carried,drained:(budget.drained??0)*1e9,condensed:(budget.condensed??0)*1e9,hazeRetained:(budget.hazeRetained??0)*1e9,error},life:life.state(states),pointerSegments:wipe.count};
    }
  });
  if(water){pins.bake(water.mesh.geometry);scene.add(water.mesh);if(water.exposureMesh)scene.add(water.exposureMesh);wipe.attach(water);}
  const hazeCount=field.count();
  return {scene,camera,update(){ctx.renderer.setRenderTarget(optics.plate);water?.update(ctx.clock);wipe.compact(ctx.clock);},
    resize(w,h){
      const ratio=w/h;
      camera.top=Math.min(1.68,Math.max(1,1/ratio));camera.bottom=-camera.top;
      const half=camera.top*ratio,centre=.48*Math.max(0,1-half);
      camera.left=centre-half;camera.right=centre+half;camera.updateProjectionMatrix();
      optics.resize(ctx.canvas.width,ctx.canvas.height);ctx.renderer.setRenderTarget(optics.plate);
    },
    state(){
      const all=water?.state()??[],dew=all.filter(s=>s.id<originalCount||s.volume>0);
      dew.bodies=all.bodies;
      return {dew,hazeCount,hazeLive:amount?hazeCount-field.removed():0,...measured,strokes:wipe.count};}
  };
},{loop:10,seed:14120,fps:30,background:'#21160e'});

