import {DataTexture,RGBAFormat,RedFormat,LinearFilter,NearestFilter} from 'three/webgpu';
import {texture,vec2,vec3,float,mix} from 'three/tsl';
import {arcRadius,radius} from './tumbler.js';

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
  function collect(states,u,h,r,finger=false,initial=false,aspect=1,q=0){
    const previous=states[0].filmLedger??[];
    let pages=previous,changed=null,amount=0;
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
          if(!changed.has(pg)){pages[pg]=new Int32Array(pages[pg]??32);changed.add(pg);}
          pages[pg][word]|=bit;amount+=mass[index];
        }
      }
    }
    if(changed)states[0].filmLedger=pages;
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
  for(const l of layers)l.occupied=Uint8Array.from(l.mass,(_,i)=>l.data[4*i+3]);
  // Area-weighted coverage of the fine nuclei for the broad, forward-scattered
  // image of the lamp. Filtering over four cells suppresses grid shimmer on phones.
  const fine=layers[0],block=4,sw=Math.ceil(fine.nx/block),sh=Math.ceil(fine.ny/block);
  const areas=new Int32Array(sw*sh),coverage=new Uint8Array(sw*sh);
  const fineArea=i=>fine.data[4*i+2]**2;
  const areaCell=i=>Math.floor((i%fine.nx)/block)+sw*Math.floor(Math.floor(i/fine.nx)/block);
  const areaByte=value=>Math.max(0,Math.min(255,Math.round(value*Math.PI/(255*block*block))));
  for(let i=0;i<fine.n;i++)if(fine.occupied[i])areas[areaCell(i)]+=fineArea(i);
  for(let j=0;j<areas.length;j++)coverage[j]=areaByte(areas[j]);
  const scatter=new DataTexture(coverage,sw,sh,RedFormat);
  scatter.minFilter=scatter.magFilter=LinearFilter;scatter.needsUpdate=true;
  let uploaded=[],removed=0;
  const nucleusLayer=layers[1],precursors=[];
  function precursor(u,h,initialR,thresholdR){
    const l=nucleusLayer,x=Math.floor((u-u0)/l.pitch),y=Math.floor((h-h0)/l.pitch),i=y*l.nx+x;
    const centreU=u0+(x+l.data[4*i]/255)*l.pitch,centreH=h0+(y+l.data[4*i+1]/255)*l.pitch;
    // Active vapor-fed nuclei use a shader cap at this seat until handover.
    l.occupied[i]=0;l.data[4*i+3]=0;
    const seed={u:centreU,h:centreH,initialR,thresholdR};precursors.push(seed);return seed;
  }
  function sync(states){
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
        let bits=current^(b?.[word]??0);
        while(bits){
          const low=bits&-bits,bit=31-Math.clz32(low),id=pg*cellsPerPage+word*32+bit;
          const l=id<layers[1].base?layers[0]:layers[1],i=id-l.base;
          const sign=current&low?-1:1;
          removed-=sign;
          if(l===fine){
            const cell=areaCell(i);areas[cell]+=sign*fineArea(i);
            coverage[cell]=areaByte(areas[cell]);
          }
          l.data[4*i+3]=sign<0?0:l.occupied[i];dirty.add(l);bits^=low;
        }
      }
    }
    for(const layer of dirty)layer.tex.needsUpdate=true;
    if(dirty.has(fine))scatter.needsUpdate=true;
    uploaded=pages;
  }
  function shader(chart,base){
    const density=texture(scatter,chart.sub(vec2(u0,h0)).div(vec2(sw,sh).mul(block*fine.pitch))).r;
    const broad=chart.x.sub(.55).div(1.7).pow2().negate().exp();
    const warm=vec3(.248,.084,.018).mul(broad.mul(.58).add(.42));
    let colour=base.add(warm.mul(density));
    for(const l of layers){
      const xy=chart.sub(vec2(u0,h0)).div(l.pitch),cell=xy.floor();
      const m=texture(l.tex,cell.add(.5).div(vec2(l.nx,l.ny))).level(0);
      const q=xy.fract().sub(m.rg).div(m.b.max(.025));
      const rr=q.dot(q),aa=q.x.fwidth().add(q.y.fwidth()).mul(.6).clamp(.065,2.2);
      const covered=float(1).sub(rr.smoothstep(float(1).sub(aa),float(1).add(aa))).mul(m.a);
      const z=float(1).sub(rr.min(1)).sqrt();
      const gleam=q.sub(vec2(-.40,-.60)).length().mul(-4.8).exp().mul(1.75)
        .add(q.y.negate().max(0).mul(.62)).add(z.mul(.14));
      const lamp=chart.x.add(.20).mul(1.3).pow2().negate().exp();
      const micro=base.mul(.47).add(vec3(.38,.147,.024).mul(gleam).mul(lamp.mul(.65).add(.68)));
      colour=mix(colour,micro,covered.mul(l.level?.89:.72));
    }
    const tile=chart.sub(vec2(u0,h0)).div(residuePitch);
    const pearl=texture(residueTex,tile.floor().add(.5).div(vec2(cols,rows))).level(0);
    const f=tile.fract().sub(pearl.rg).div(pearl.b.max(.05)),dist=f.length();
    const aa=dist.fwidth().clamp(.05,.70);
    const footprint=float(1).sub(dist.smoothstep(float(1).sub(aa),float(1).add(aa))).mul(pearl.a);
    const glint=f.sub(vec2(-.26,.49)).length().div(.25).pow2().negate().exp();
    const lower=dist.sub(.78).div(.17).pow2().negate().exp().mul(f.y.negate().max(0));
    return mix(colour,base.mul(.48).add(vec3(.99,.63,.32).mul(glint.mul(.86).add(lower))),footprint);
  }
  function count(){
    return layers.reduce((a,l)=>a+l.occupied.reduce((v,x)=>v+(x?1:0),0),0);
  }
  return {collect,recedingFilm,sync,shader,precursor,count,removed:()=>removed};
}

