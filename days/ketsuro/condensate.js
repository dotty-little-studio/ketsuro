import {DataTexture,RGBAFormat,RedFormat,LinearFilter,NearestFilter} from 'three/webgpu';
import {texture,vec2,vec3,float,mix,positionWorld} from 'three/tsl';
import {contactPrints} from './contact-print.js';
import {opticalWake} from './wake.js';
import {breathTile,fingerFilm,frost} from './breath.js';
import {arcRadius,radius,pitch,c} from './tumbler.js';

// Each texel describes a real microcap in the unrolled wall. The fragment
// shader resolves its normal and contact boundary. Only wet tiles are touched on pickup.
const u0=-1.75,h0=-.80;
const definitions=[[560,402,.008,0],[176,128,.0245,1]];
export function condensate(random,physics){
  const layers=[],cellsPerPage=1024;
  let total=0;
  for(const [nx,ny,pitch,level] of definitions){
    const n=nx*ny,data=new Uint8Array(4*n),mass=new Float32Array(n);
    const tex=new DataTexture(data,nx,ny,RGBAFormat);tex.minFilter=tex.magFilter=NearestFilter;tex.needsUpdate=true;
    const shoulder=new Float32Array(n);
    const l={nx,ny,pitch,level,n,base:total,data,tex,mass,shoulder};
    total+=n;layers.push(l);
    for(let i=0;i<n;i++){
      const a=4*i,j=i%nx,k=(i-j)/nx;
      const cloud=.5+.24*Math.sin(j*pitch*7+Math.sin(k*pitch*6))+.18*Math.sin(k*pitch*13+j*pitch*3);
      const r=level ? .068+.384*random()**3.05 : .105+.34*random()**1.35;
      data[a+2]=Math.round(r*255);
      const rr=data[a+2]/255;
      data[a]=Math.round(255*(rr+(1-2*rr)*random()));data[a+1]=Math.round(255*(rr+(1-2*rr)*random()));
      data[a+3]=random()<(level?.37+.29*cloud:.82+.14*cloud)?255:0;
      const sx=(j+data[a]/255)*pitch,sy=(k+data[a+1]/255)*pitch;
      shoulder[i]=.875+.112*Math.sin(sy*48+sx*36)+.074*Math.sin(sy*103-sx*81);
      mass[i]=physics.capVolume(rr*pitch)*1e9;
    }
  }
  // Sparse pinning sites catch a little swept film as the trailing contact
  // line recedes. Volumes are debited from the runner once per site/pass.
  // A later finger or runner picks them up again. No vapour is added here.
  const residuePitch=.067,cols=67,rows=48;
  const residual=new Uint8Array(cols*rows*4),liquid=new Float64Array(cols*rows);
  const residueTex=new DataTexture(residual,cols,rows,RGBAFormat);
  residueTex.minFilter=residueTex.magFilter=NearestFilter;residueTex.needsUpdate=true;
  let residueUpload;
  function noise(i,salt){
    let v=Math.imul(i+salt,0x45d9f3b);v=Math.imul(v^(v>>>16),0x45d9f3b);
    return ((v^(v>>>16))>>>0)/4294967296;
  }
  for(let i=0;i<liquid.length;i++){
    const r=(.09+.23*noise(i,777)**2)/(18*residuePitch);
    residual[i*4]=Math.round(255*(r+(1-2*r)*noise(i,12)));
    residual[i*4+1]=Math.round(255*(r+(1-2*r)*noise(i,182)));
    residual[i*4+2]=Math.round(r*255);
    liquid[i]=physics.capVolume(residual[i*4+2]/255*residuePitch);
  }
  function recedingFilm(states,site,h,oldH,r,stretch,q){
    const halfLength=r*stretch*stretch,scale=arcRadius/radius(h);
    const marks=states[0].filmBeads??new Map();
    let updated=marks,net=0;
    const bounds=(a,b,offset,n)=>[Math.max(0,Math.floor((a-offset)/residuePitch)),Math.min(n-1,Math.floor((b-offset)/residuePitch))];
    const [x0,x1]=bounds(site.u-r*1.3*scale,site.u+r*1.3*scale,u0,cols);
    const [y0,y1]=bounds(h-halfLength*1.1,oldH+halfLength*1.2,h0,rows);
    for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
      const id=j*cols+i,x=u0+(i+residual[4*id]/255)*residuePitch;
      const y=h0+(j+residual[4*id+1]/255)*residuePitch;
      const lateral=Math.abs(x-site.u)/(r*scale);
      if(lateral>=.98)continue;
      const side=noise(id,466);
      if(side>(.047+.42*lateral**3))continue;
      // Approximate the local rear arc of the measured smooth oval.
      const arc=halfLength*Math.sqrt(Math.max(0,1-(lateral/(1-.7*q))**2));
      const was=marks.has(id);
      const drains=was && y>=h-arc && y<=h+arc;
      const leavesFilm=!was && y>=h+arc && y<oldH+arc;
      if(!drains&&!leavesFilm)continue;
      if(updated===marks)updated=new Map(marks);
      if(drains){net+=liquid[id];updated.delete(id);}
      else{net-=liquid[id];updated.set(id,true);}
    }
    if(updated!==marks)states[0].filmBeads=updated;
    return net;
  }
  // The depletion state is checkpointed with the liquid. Copy just intersected
  // bit pages. Reverse seeking never relies on what was uploaded last frame.
  function collect(states,u,h,r,finger=false,initial=false,aspect=1,q=0,time=0){
    const previous=states[0].filmLedger??[];
    let pages=previous,changed=null,amount=0;
    const oldDates=states[0].filmDates??[];let dates=oldDates;
    const scale=arcRadius/radius(h);
    for(const l of layers){
      const {nx,ny,pitch,data,base,mass}=l;
      const col=(u-u0)/pitch,row=(h-h0)/pitch;
      const reach=r/pitch;
      for(let j=Math.max(0,Math.floor(row-reach*aspect-1));j<=Math.min(ny-1,Math.floor(row+reach*aspect+1));j++){
        for(let i=Math.max(0,Math.floor(col-reach*scale*1.22-1));i<=Math.min(nx-1,Math.floor(col+reach*scale*1.22+1));i++){
          const index=j*nx+i,offset=index*4;
          if(!l.occupied[index])continue;
          const dx=(i+data[offset]/255-col)/scale,dy=j+data[offset+1]/255-row;
          const z=dy/(reach*aspect),edge=1-q*z;
          const lateral=dx/(edge*reach);
          const reachOfNucleus=finger||initial?0:data[offset+2]/(255*reach);
          if(lateral*lateral+z*z>(1+reachOfNucleus)**2)continue;
          // The shoulder breaks around clusters on more retentive glass.
          // Use a correlated substrate field so whole islands survive. The
          // same occupancy controls haze radiance and transferred volume.
          if(!finger&&!initial){
            if(Math.abs(lateral)>l.shoulder[index] && ((index*7919)%997)/997>.13)continue;
          }
          const id=base+index,pg=id>>>10,word=(id>>>5)&31,bit=1<<(id&31);
          if(pages[pg]?.[word]&bit)continue;
          if(pages===previous){pages=previous.slice();changed=new Set();}
          if(!changed.has(pg)){
            // Second half tags liquid lifted by this finger. The stroke
            // may leave a streak there, but never refogs an old runner.
            const copy=new Int32Array(64);
            if(pages[pg])copy.set(pages[pg]);
            pages[pg]=copy;changed.add(pg);
            if(dates===oldDates)dates=oldDates.slice();
            dates[pg]=oldDates[pg]?new Float32Array(oldDates[pg]):new Float32Array(1024).fill(-1);

          }
          if(finger)pages[pg][32+word]|=bit;
          pages[pg][word]|=bit;amount+=mass[index];dates[pg][id&1023]=time;
        }
      }
    }
    if(changed){states[0].filmLedger=pages;states[0].filmDates=dates;}
    if(finger && states[0].filmBeads?.size){
      const old=states[0].filmBeads;let next=old;
      for(const id of old.keys()){
        const x=u0+(id%cols+residual[4*id]/255)*residuePitch;
        const y=h0+(Math.floor(id/cols)+residual[id*4+1]/255)*residuePitch;
        if(((x-u)/scale)**2+(y-h)**2>r*r)continue;
        if(next===old)next=new Map(old);next.delete(id);amount+=liquid[id]*1e9;
      }
      states[0].filmBeads=next;
    }
    if(finger)states[0].fingerPickup=(states[0].fingerPickup??0)+amount;
    return amount*1e-9;
  }

  function recover(states,time){
    if(time<=20)return;
    const root=states[0],old=root.filmLedger??[],dates=root.filmDates??[];
    let pages=old,water=0;
    for(let pg=0;pg<old.length;pg++){
      const marks=dates[pg];if(!marks)continue;
      let changed=false,copy;
      for(let j=0;j<32;j++){
        let bits=old[pg]?.[j]??0;
        while(bits){
          const low=bits&-bits,bit=31-Math.clz32(low),local=j*32+bit,id=pg*1024+local;
          const stamp=marks[local];
          // Finer nuclei return first. Residual liquid and edge defects lower
          // the nucleation barrier. Full distribution refills over 28--58 s.
          const wait=28+30*noise(id,881);
          if(stamp>=0 && time-stamp>=wait){
            if(!changed){copy=new Int32Array(old[pg]);changed=true;}
            copy[j]&=~low;copy[32+j]&=~low;
            const l=id<layers[1].base?layers[0]:layers[1];
            water+=l.mass[id-l.base];
          }
          bits^=low;
        }
      }
      if(changed){if(pages===old)pages=old.slice();pages[pg]=copy;}
    }
    root.filmLedger=pages;
    root.hazeCondensed=(root.hazeCondensed??0)+water;
  }
  for(const l of layers)l.occupied=Uint8Array.from(l.mass,(_,i)=>l.data[4*i+3]);
  // Area-weighted coverage of the fine nuclei for the broad, forward-scattered
  // image of the lamp. Filtering over three cells suppresses grid shimmer on phones.
  const fine=layers[0],block=3,sw=Math.ceil(fine.nx/block),sh=Math.ceil(fine.ny/block);
  const areas=new Int32Array(sw*sh),coverage=new Uint8Array(sw*sh);
  const fineArea=i=>fine.data[4*i+2]**2;
  const areaCell=i=>Math.floor((i%fine.nx)/block)+sw*Math.floor(Math.floor(i/fine.nx)/block);
  const areaByte=value=>Math.max(0,Math.min(255,Math.round(value*Math.PI/(255*block*block))));
  for(let i=0;i<fine.n;i++)if(fine.occupied[i])areas[areaCell(i)]+=fineArea(i);
  for(let j=0;j<areas.length;j++)coverage[j]=areaByte(areas[j]);
  const scatter=new DataTexture(coverage,sw,sh,RedFormat);
  scatter.minFilter=scatter.magFilter=LinearFilter;scatter.needsUpdate=true;
  const prints=contactPrints(),wake=opticalWake(),atlas=breathTile(),finger=fingerFilm(fine.nx,fine.ny,u0,h0,fine.pitch);
  let uploaded=[],removed=0;
  const nucleusLayer=layers[1],precursors=[];
  function precursor(u,h,initialR,thresholdR){
    const l=nucleusLayer,x=Math.floor((u-u0)/l.pitch),y=Math.floor((h-h0)/l.pitch),i=y*l.nx+x;
    const centreU=u0+(x+l.data[4*i]/255)*l.pitch,centreH=h0+(y+l.data[4*i+1]/255)*l.pitch;
    // Active vapor-fed nuclei use a shader cap at this seat until handover.
    l.occupied[i]=0;l.data[4*i+3]=0;
    const seed={u:centreU,h:centreH,initialR,thresholdR};precursors.push(seed);return seed;
  }
  function sync(states,wipe,time){
    finger.sync(wipe,time);
    wake.sync(states,time);prints.sync(states,time);
    const pages=states[0]?.filmLedger??[];
    const beads=states[0]?.filmBeads;
    if(beads!==residueUpload){
      for(const id of residueUpload?.keys()??[])if(!beads?.has(id))residual[4*id+3]=0;
      for(const id of beads?.keys()??[])residual[4*id+3]=255;
      residueTex.needsUpdate=true;residueUpload=beads;
    }
    const dirty=new Set();
    for(let pg=0;pg<Math.max(pages.length,uploaded.length);pg++){
      const a=pages[pg],b=uploaded[pg];if(a===b)continue;
      for(let word=0;word<32;word++){
        const current=a?.[word]??0;
        const before=b?.[word]??0;
        const clear=current&~(a?.[32+word]??0),oldClear=before&~(b?.[32+word]??0);
        let bits=(current^before)|(clear^oldClear);
        while(bits){
          const low=bits&-bits,bit=31-Math.clz32(low),id=pg*cellsPerPage+word*32+bit;
          const l=id<layers[1].base?layers[0]:layers[1],i=id-l.base;
          const sign=current&low?-1:1;
          if((current^before)&low)removed-=sign;
          if(l===fine && ((clear^oldClear)&low)){
            const cell=areaCell(i);areas[cell]+=(clear&low?-1:1)*fineArea(i);
            coverage[cell]=areaByte(areas[cell]);
          }
          l.data[4*i+3]=sign<0?0:l.occupied[i];dirty.add(l);bits^=low;
        }
      }
    }
    if(dirty.has(nucleusLayer))nucleusLayer.tex.needsUpdate=true;
    if(dirty.has(fine))scatter.needsUpdate=true;
    uploaded=pages;
  }
  function shader(chart,base,blur){
    const path=wake.profile(chart);
    const density=texture(scatter,chart.sub(vec2(u0,h0)).div(vec2(sw,sh).mul(block*fine.pitch))).r;
    const field=chart.sub(vec2(u0,h0)).div(vec2(fine.nx,fine.ny).mul(fine.pitch));
    // Project the diffuser's half-vector into this meridian's tangent
    // plane for sub-millimetre caps. Leave the breath atlas untouched.
    const az=chart.x.div(arcRadius),si=az.sin(),co=az.cos();
    const tangent=vec3(co,si.mul(pitch),si.mul(-c));
    const up=vec3(si.mul(.079),co.mul(-pitch*.079).add(c),co.mul(c*.079).add(pitch));
    const half=vec3(.27,1.60,6.8).sub(positionWorld).normalize().add(vec3(0,0,1)).normalize();
    const source=vec2(tangent.dot(half),up.dot(half)).div(Math.sin(38*Math.PI/180));
    const beam=vec2(si.mul(.83).sub(.29),float(-1).add(chart.y.mul(.13))).normalize();
    const warm=chart.x.add(.20).mul(1.3).pow2().negate().exp();
    function smallLens(q,r,w){
      const glint=q.sub(source).length().div(w).pow2().negate().exp();
      const bottom=q.dot(beam).clamp(0,1);
      const band=r.sub(.82).div(.14).pow2().negate().exp().mul(bottom.pow2());
      return base.mul(.56).add(vec3(.92,.72,.48).mul(glint.mul(.52)))
        .add(vec3(1,.38,.055).mul(band.mul(warm.mul(.61).add(.37)).add(bottom.mul(.096))));
    }
    let colour;
    {
      const l=nucleusLayer;
      const xy=chart.sub(vec2(u0,h0)).div(l.pitch),cell=xy.floor();
      const m=texture(l.tex,cell.add(.5).div(vec2(l.nx,l.ny))).level(0);
      const q=xy.fract().sub(m.rg).div(m.b.max(.025));
      const rr=q.dot(q),aa=q.x.fwidth().add(q.y.fwidth()).mul(.6).clamp(.065,2.2);
      const covered=float(1).sub(rr.smoothstep(float(1).sub(aa),float(1).add(aa))).mul(m.a);
      const dif=xy.fract().sub(m.rg),dist=dif.length();
      const bend=m.b.sub(dist).abs().mul(-11).exp().mul(m.a).mul(.004);
      const border=xy.fract().sub(.5).abs();
      const warp=dif.div(dist.max(.001)).mul(bend).mul(border.x.max(border.y).smoothstep(.37,.5).oneMinus());
      // The painted wake preserves the optical grain on its shoulders.
      // The finger still clears those shoulders through its own pressure mask.
      const veil=mix(density,density.max(.195),path.restore);
      colour=frost(chart,base,blur,atlas.tex,finger.tex,field,veil,warp,finger.strandMap);
      const micro=smallLens(q,dist.div(m.b.max(.025)),float(.13).add(aa.mul(.16)));
      colour=mix(colour,micro,covered.mul(.87));
    }
    const tile=chart.sub(vec2(u0,h0)).div(residuePitch);
    const pearl=texture(residueTex,tile.floor().add(.5).div(vec2(cols,rows))).level(0);
    const f=tile.fract().sub(pearl.rg).div(pearl.b.max(.05)),dist=f.length();
    const aa=dist.fwidth().clamp(.05,.70);
    const footprint=float(1).sub(dist.smoothstep(float(1).sub(aa),float(1).add(aa))).mul(pearl.a);
    colour=mix(colour,smallLens(f,dist,.18),footprint.mul(path.restore.oneMinus()));
    // Resolve the scarce pinning islands as a few small central pearls.
    // These are visual details of receding film, never independent charges.
    const n=path.z.div(.214),index=n.floor();
    const offset=index.mul(3.81).sin().mul(.053).add(.038);
    const pearlXY=vec2(path.x.add(offset),n.fract().sub(.52).mul(.214).div(path.R));
    const q=pearlXY.div(index.mul(1.82).cos().mul(.007).add(.083));
    const rad=q.length(),filter=rad.fwidth().clamp(.08,.85);
    const retained=rad.smoothstep(float(1).sub(filter),float(1).add(filter)).oneMinus()
      .mul(path.y.smoothstep(1.18,1.62)).mul(n.smoothstep(.1,.46))
      .mul(texture(finger.tex,field).r.smoothstep(.03,.21).oneMinus());
    const clear=mix(base.mul(path.hollow.oneMinus()),smallLens(q,rad,.18),retained);
    return prints.shade(mix(colour,clear,path.clear).add(path.light),chart);
  }
  function count(){
    return layers.reduce((a,l)=>a+l.occupied.reduce((v,x)=>v+(x?1:0),0),0);
  }
  return {recover,wake,collect,recedingFilm,sync,shader,precursor,count,removed:()=>removed};
}

