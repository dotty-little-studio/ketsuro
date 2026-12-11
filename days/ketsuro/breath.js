import {DataTexture,RGBAFormat,RedFormat,LinearFilter,LinearMipmapLinearFilter,RepeatWrapping} from 'three/webgpu';
import {float,mix,texture,vec2,vec3} from 'three/tsl';
import {arcRadius,radius} from './tumbler.js';

// Optical footprints for the precondensed wall, independent of mobile mass.
// Stricker et al. Fig. 3 has two cutoffs and a large-size bump. The power
// law applies only to the intermediate sizes. Fit the resolved bump to
// Volkov's preview and let smaller ages occupy the interstices.
export function breathTile(){
  const n=1024,mask=n-1,pixels=new Uint8Array(n*n*4);
  let seed=214521;
  function random(){
    seed=Math.imul(seed,1664525)+1013904223|0;
    return (seed>>>0)/4294967296;
  }
  // Periodic hard discs. The same list is used for exclusion and shading.
  // Index the occupied bounds rather than testing a fixed set of neighbours.
  const grid=128,step=n/grid,heads=new Int32Array(grid*grid).fill(-1);
  const discs=[],next=[],ids=[],bins=[];
  function pack(x,y,r){
    const left=Math.floor((x-r)/step),right=Math.floor((x+r)/step);
    const bot=Math.floor((y-r)/step),top=Math.floor((y+r)/step);
    for(let j=bot;j<=top;j++)for(let i=left;i<=right;i++){
      for(let link=heads[(i&127)+(j&127)*grid];link>=0;link=next[link]){
        const d=discs[ids[link]];
        let a=Math.abs(d.x-x),b=Math.abs(d.y-y);
        a=Math.min(a,n-a);b=Math.min(b,n-b);
        if(a*a+b*b<(r+d.r)**2)return false;
      }
    }
    for(let j=bot;j<=top;j++)for(let i=left;i<=right;i++){
      const cell=(i&127)+(j&127)*grid;
      next.push(heads[cell]);heads[cell]=ids.length;ids.push(discs.length);
    }
    discs.push({x,y,r});return true;
  }
  // Radii in 9 µm texels. Continuous within each interval, with a shoulder
  // at ~50 µm. Only the fine interval uses dN/d log(r) proportional to r^-1.75.
  for(const [lo,hi,trials] of [[8.2,14,340],[5.2,8.2,6500],[3.6,5.2,31000],[2.5,3.6,42000],[1.25,2.5,56000],[.61,1.25,52000]]){
    const before=discs.length;
    for(let k=0;k<trials;k++){
      const t=random(),r=hi<=2.5?(lo**-1.75*(1-t)+hi**-1.75*t)**(-1/1.75):lo+t*(hi-lo);
      pack(random()*n,random()*n,r);
    }
    bins.push([lo,hi,discs.length-before]);
  }
  for(const {x,y,r} of discs){
    const slope=random()*.36-.18,polish=.66+.34*random(),twist=random()*6.28;
    const a=.035*Math.cos(twist),b=.035*Math.sin(twist);
    for(let j=Math.floor(y-r);j<=y+r;j++)for(let i=Math.floor(x-r);i<=x+r;i++){
      const u=(i+.5-x)/r,v=(j+.5-y)/r;
      const d=u*u+v*v;
      if(d>1)continue;
      const z=Math.min(1,d*(1.04+a*(u*u-v*v)+b*2*u*v));
      const down=-v-slope*u;
      const arc=Math.max(0,down)*Math.exp(-((z-.61)**2)*6.2);
      const flank=Math.exp(-((u+.29)**2+(v-.31)**2)*6.3);
      const p=4*((i&mask)+(j&mask)*n);
      // Filter pre-integrated optical weights so subpixel lenses retain
      // their energy. The large active lenses still use their own optics.
      pixels[p]=255;
      pixels[p+1]=255*polish*Math.min(1,arc*1.25);
      pixels[p+2]=255*polish*flank;
      pixels[p+3]=255*Math.exp(-((z-.87)**2)*15);
    }
  }
  const tex=new DataTexture(pixels,n,n,RGBAFormat);
  tex.wrapS=tex.wrapT=RepeatWrapping;
  tex.generateMipmaps=true;tex.minFilter=LinearMipmapLinearFilter;tex.magFilter=LinearFilter;
  tex.needsUpdate=true;
  return {tex,bins};
}

// A pressure trace for the optics of a wiped film. Distance to the actual
// stroke is evaluated in local millimetres on the tapered wall. Only the
// current partial segment is transient. Rewinding replays the same strokes.
export function fingerFilm(nx,ny,u0,h0,pitch){
  const bytes=new Uint8Array(nx*ny*4),tex=new DataTexture(bytes,nx,ny,RGBAFormat);
  tex.magFilter=tex.minFilter=LinearFilter;tex.needsUpdate=true;
  const stored=new Uint8Array(nx*ny*4),dates=new Float32Array(nx*ny);
  const partialDates=new Float32Array(nx*ny),storedStrokes=new Int32Array(nx*ny),partialStrokes=new Int32Array(nx*ny);
  const strands=new Uint8Array(nx*ny),storedStrands=new Uint8Array(nx*ny);
  const strandMap=new DataTexture(strands,nx,ny,RedFormat);
  strandMap.magFilter=strandMap.minFilter=LinearFilter;strandMap.needsUpdate=true;
  const cursors=[0,0],travels=[0,0],offsets=[0,0];let last=-1,xMin=nx,xMax=-1,yMin=ny,yMax=-1;
  function hash(i){
    let x=Math.imul(i^0x45d9f3b,0x45d9f3b);x=Math.imul(x^(x>>>16),0x45d9f3b);
    return ((x^(x>>>16))>>>0)/4294967296;
  }
  function filament(path,cross,stroke){
    const lane=Math.floor(cross*13),centre=lane+.18+.64*hash(lane+stroke*793);
    const width=.13+.18*hash(lane*37+stroke*1723);
    const across=Math.max(0,1-Math.abs(cross*13-centre)/width);
    if(!across)return 0;
    // Independent strand lengths and strengths. Arc distance is continuous
    // through input samples and coalesced packets; there is no stamp period.
    const distance=path/(.7+3.7*hash(lane*89+stroke*1297));
    const section=Math.floor(distance),f=distance-section,e=f*f*(3-2*f);
    const a=hash(lane*43+section*193+stroke*2029),b=hash(lane*43+(section+1)*193+stroke*2029);
    const along=Math.max(0,(a*(1-e)+b*e-.18)/.82);
    return across*across*(3-2*across)*along*(.22+.78*hash(lane*73+stroke*947));
  }
  function clearFraction(age,edge){
    const refill=Math.max(0,Math.min(1,(age-(5+8*(1-Math.min(1,edge))))/45));
    return 1-refill*refill*(3-2*refill);
  }
  function imprint(dst,a,b,f,r,start){
    const scale=radius((a.h+b.h)*.5)/arcRadius;
    const x=(a.u-u0)/pitch-.5,y=(a.h-h0)/pitch-.5;
    const dx=(b.u-a.u)*scale/pitch,dy=(b.h-a.h)/pitch;
    const length=Math.hypot(dx,dy),ux=length?dx/length:1,uy=length?dy/length:0;
    const speed=length*pitch/Math.max(.001,b.t-a.t);
    const pad=r/pitch,reach=pad*1.65;
    const x0=Math.max(0,Math.floor(x+(Math.min(0,dx)-reach)/scale));
    const x1=Math.min(nx-1,Math.ceil(x+(Math.max(0,dx)+reach)/scale));
    const y0=Math.max(0,Math.floor(y+Math.min(0,dy)-reach));
    const y1=Math.min(ny-1,Math.ceil(y+Math.max(0,dy)+reach));
    xMin=Math.min(xMin,x0);xMax=Math.max(xMax,x1);yMin=Math.min(yMin,y0);yMax=Math.max(yMax,y1);
    const slide=Math.min(1,speed/.58);
    for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
      const px=(i-x)*scale,py=j-y;
      const along=px*ux+py*uy,side=py*ux-px*uy;
      const s=Math.min(length*f,Math.max(0,along)),k=j*nx+i;
      const t=length?s/length:0;
      // Pressure ramps on contact. Slow pickup and lift have shorter,
      // asymmetric footprints. Distance along the arc continues past the
      // closest endpoint, so ridges never wrap around the fingertip.
      const path=(start+s)/pad;
      const load=(.78-.13*slide+.135*Math.min(1,path/1.8))*((a.pressure??.5)*.25+.875)
        +.047*Math.sin(2.4*path+.4)+.024*Math.sin(path*4.3);
      const cross=side/pad,tip=(along-s)/pad;
      const normal=(cross-.046*Math.sin(1.56*path)-.14*tip);
      const d=Math.sqrt(normal*normal+tip*tip*(tip>0?1.8:1.25))/load;
      // Even where the finger just brushes the water it clears part
      // of the film. Keep the lighter fringe inside the wet footprint.
      const swept=Math.sqrt(cross*cross+tip*tip);
      const strength=Math.round(255*Math.max(1-d/1.35,(1.26-swept)*.5));
      const ownership=dst===stored?storedStrokes:partialStrokes;
      const oldTime=(dst===stored?dates:partialDates)[k];
      const stamp=a.t+(b.t-a.t)*t;
      const oldEdge=Math.abs((dst[4*k+1]-127.5)/89);
      const cleared=dst[4*k]*clearFraction(Math.max(0,stamp-oldTime),oldEdge);
      // Weak fringes cannot replace an earlier cleared contact. A genuine
      // centre pass may redistribute its film and renew its local age,
      // while preserving the clearance already present at this instant.
      const revisiting=a.t-oldTime>.35 && along>=0 && along<=length*f && swept<.8;
      if(strength<=0 || (!revisiting && strength<cleared) ||
        (ownership[k]===a.stroke+1 && !revisiting && strength===cleared))continue;
      ownership[k]=a.stroke+1;
      (dst===stored?storedStrands:strands)[k]=Math.round(255*filament((start+along)/pad,cross,a.stroke));
      dst[4*k]=Math.round(Math.max(strength,cleared));
      dst[4*k+1]=Math.max(0,Math.min(255,Math.round(127.5+cross*89)));
      dst[4*k+3]=Math.max(0,Math.min(255,Math.round(127+tip*106)));
      (dst===stored?dates:partialDates)[k]=stamp;
    }
    return start+length;
  }
  function sync(stroke,time){
    const {streams,pad}=stroke;
    if(time===last || !stroke.count)return;
    // Trimming expired events does not invalidate paint in this fixed-size atlas.
    // Move the read cursors by the number of retired entries instead of
    // replaying ninety seconds of pointer samples on every subsequent move.
    for(const [i,list] of streams.entries()){
      const retired=(list.offset??0)-offsets[i];
      if(retired>0)cursors[i]=Math.max(0,cursors[i]-retired);
      offsets[i]=list.offset??0;
    }
    if(time<last){stored.fill(0);bytes.fill(0);storedStrands.fill(0);strands.fill(0);storedStrokes.fill(0);cursors.fill(0);travels.fill(0);tex.needsUpdate=true;strandMap.needsUpdate=true;}
    const active=streams.some((list,i)=>list.length && time>=list[0].a.t &&
      (cursors[i]<list.length || last<=list.at(-1).b.t+65));
    if(!active){last=time;return;}
    const partial=[];
    for(const [i,list] of streams.entries()){
      while(cursors[i]<list.length && list[cursors[i]].b.t<=time){
        const {a,b}=list[cursors[i]++];
        const connected=list[cursors[i]-2]?.b.stroke===a.stroke;
        travels[i]=imprint(stored,a,b,1,pad,connected?travels[i]:0);
      }
      const seg=list[cursors[i]];
      if(seg && time>seg.a.t)partial.push([seg,travels[i]]);
    }
    bytes.set(stored);strands.set(storedStrands);partialDates.set(dates);partialStrokes.set(storedStrokes);
    for(const [{a,b},travel] of partial)imprint(bytes,a,b,(time-a.t)/(b.t-a.t),pad,travel);
    for(let y=yMin;y<=yMax;y++)for(let k=y*nx+xMin;k<=y*nx+xMax;k++)if(bytes[4*k]){
      const stamp=partialDates[k];
      const age=Math.max(0,time-stamp);
      const edge=Math.abs((bytes[4*k+1]-127.5)/89);
      bytes[4*k]=Math.round(bytes[4*k]*clearFraction(age,edge));
      bytes[4*k+2]=Math.min(255,Math.round(128*age));
    }
    last=time;tex.needsUpdate=true;strandMap.needsUpdate=true;
  }
  return {tex,strandMap,sync};
}

export function frost(chart,base,blur,tile,film,field,density,foot,strandMap){
  const bend=vec2(chart.y.mul(7).add(chart.x.mul(4.7)).sin(),chart.x.mul(8.6).sub(chart.y.mul(6.1)).sin());
  const uv=chart.mul(18/(1024*.0094)).add(bend.mul(.013));
  const u=chart.x,h=chart.y;
  // Curl the packing slightly around the medium caps. It terminates at
  // their feet, without borrowing any pixels from the large lens pass.
  const wetting=texture(tile,uv.mul(.16)).level(2.25);
  const warp=wetting.rg.sub(vec2(.64,.12));
  const sample=texture(tile,uv.add(warp.mul(.002)).add(foot)).bias(-.91);
  const stroke=texture(film,field);
  const lamp=u.add(.03).mul(1.45).pow2().add(h.sub(.50).mul(1.35).pow2()).negate().exp();
  const flank=u.sub(1.96).mul(2.3).pow2().negate().exp();
  const scatter=density.div(.2).clamp(0,1.4);
  const alive=scatter.smoothstep(.09,.79);
  // Diffuse part of the local transmitted image without raising the black
  // level. Scale each micro-lens by the light that actually reaches it.
  const veil=mix(base,blur,.18);
  const light=vec3(1,.485,.122).mul(lamp.mul(.68).add(.19).add(flank.mul(.36)));
  const shoulder=u.sub(.19).div(.48).pow2().negate().exp();
  const sheen=sample.a.mul(shoulder.mul(.53).add(.043));
  const arcs=sample.g.mul(1.44).add(sample.b.mul(.84)).add(sheen);
  const heel=h.sub(.17).negate().smoothstep(-.32,.80);
  const direct=veil.mul(vec3(float(.83).sub(lamp.mul(.41)),1.50,1.22));
  const glint=direct.add(vec3(1,.315,.031).mul(lamp.mul(.21).add(flank.mul(.19)).add(.192).add(heel.mul(.19))));
  const wet=veil.mul(float(1).sub(sample.r.mul(.51))).add(glint.mul(arcs));
  // Broken edge of the runner, gated by actual retained islands.
  const margin=scatter.smoothstep(.01,.28).mul(scatter.smoothstep(.28,.64).oneMinus());
  const outer=texture(tile,uv.mul(vec2(.6,.13))).bias(-.55);
  const rim=margin.mul(sample.g.mul(.78).add(outer.g.mul(1.18)));
  // The ledger accounts for the entire wet finger contact. Pressure
  // controls how transparent the residual film is within that footprint.
  const pad=stroke.r.mul(1.35);
  const cross=stroke.g.sub(.5).mul(255/89);
  const tip=stroke.a.sub(.5).mul(255/106);
  const pickup=texture(tile,uv.mul(.27)).bias(-.28);
  const ripple=warp.x.mul(.134).add(warp.y.mul(.087)).add(pickup.a.mul(.045));
  const edge=pad.add(ripple).add(tip.mul(warp.y).mul(.13));
  const clean=edge.smoothstep(.318,.412);
  const swept=pad.smoothstep(.018,.155);
  const remaining=alive.mul(scatter.mul(.21).add(.79)).mul(clean.oneMinus());
  const glass=mix(base,wet,remaining);
  const gap=edge.sub(.395);
  const bank=gap.div(.084).pow2().negate().exp();
  const line=gap.div(.022).pow2().negate().exp();
  const ridges=texture(strandMap,field).r.mul(.058);
  const deposit=cross.abs().mul(.57).add(tip.abs().mul(.53)).add(.49);
  const lens=pickup.g.mul(1.43).add(sample.g.mul(.89)).sub(pickup.b.mul(.20));
  const water=bank.mul(lens).add(line.mul(wetting.g.smoothstep(.11,.31)).mul(.72));
  const trace=ridges.mul(deposit).add(water).mul(stroke.b.mul(-.39).add(1)).mul(pad.smoothstep(.25,.39));
  return glass.add(light.mul(rim.mul(swept.oneMinus()).add(trace))).max(0);
}
