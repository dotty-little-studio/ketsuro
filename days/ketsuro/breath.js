import {DataTexture,RGBAFormat,LinearFilter,LinearMipmapLinearFilter,RepeatWrapping} from 'three/webgpu';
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
  const partialDates=new Float32Array(nx*ny);
  let cursor=0,last=-1,travel=0;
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
      const load=.66+.145*slide+.135*Math.min(1,path/1.8)
        +.047*Math.sin(2.4*path+.4)+.024*Math.sin(path*4.3);
      const cross=side/pad,tip=(along-s)/pad;
      const normal=(cross-.046*Math.sin(1.56*path)-.14*tip);
      const d=Math.sqrt(normal*normal+tip*tip*(tip>0?1.8:1.25))/load;
      // Even where the finger just brushes the water it clears part
      // of the film. Keep the lighter fringe inside the wet footprint.
      const swept=Math.sqrt(cross*cross+tip*tip);
      const strength=Math.round(255*Math.max(1-d/1.35,(1.26-swept)*.5));
      if(strength<=dst[4*k])continue;
      dst[4*k]=strength;
      dst[4*k+1]=Math.max(0,Math.min(255,Math.round(127.5+cross*89)));
      dst[4*k+3]=Math.max(0,Math.min(255,Math.round(127+tip*106)));
      (dst===stored?dates:partialDates)[k]=a.t+(b.t-a.t)*t;
    }
    return start+length;
  }
  function sync(stroke,time){
    const {segments,pad}=stroke;
    if(!segments.length||time===last)return;
    if(time<last){stored.fill(0);cursor=0;travel=0;}
    if(time<segments[0].a.t && last<segments[0].a.t){last=time;return;}
    if(time>=last && cursor===segments.length && last>segments.at(-1).b.t+2)return;
    while(cursor<segments.length && segments[cursor].b.t<=time){
      const {a,b}=segments[cursor++];
      travel=imprint(stored,a,b,1,pad,segments[cursor-2]?.b===a?travel:0);
    }
    bytes.set(stored);
    const seg=segments[cursor];
    if(seg && time>seg.a.t)imprint(bytes,seg.a,seg.b,(time-seg.a.t)/(seg.b.t-seg.a.t),pad,segments[cursor-1]?.b===seg.a?travel:0);
    for(let k=0;k<dates.length;k++)if(bytes[4*k]){
      const stamp=bytes[4*k]>stored[4*k]?partialDates[k]:dates[k];
      bytes[4*k+2]=Math.min(255,Math.round(128*(time-stamp)));
    }
    last=time;tex.needsUpdate=true;
  }
  return {tex,sync};
}

export function frost(chart,base,blur,tile,film,field,density,foot){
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
  // Fixed ridges on the moving pad follow signed transverse position.
  // Thin slivers survive the lift. A ridge fades where pressure changes.
  const strand=texture(tile,vec2(u.mul(.017).add(h.mul(.012)),cross.mul(.135).add(warp.x.mul(.002)))).bias(-.48);
  const ridges=strand.g.mul(.16).add(strand.a.mul(.018)).mul(wetting.r).mul(wetting.a.mul(2.1).add(.18));
  const deposit=cross.abs().mul(.79).add(tip.abs().mul(.74)).add(.2);
  const lens=pickup.g.mul(1.43).add(sample.g.mul(.89)).sub(pickup.b.mul(.20));
  const water=bank.mul(lens).add(line.mul(wetting.g.smoothstep(.11,.31)).mul(.72));
  const trace=ridges.mul(deposit).add(water).mul(stroke.b.mul(-.39).add(1)).mul(pad.smoothstep(.25,.39));
  return glass.add(light.mul(rim.mul(swept.oneMinus()).add(trace))).max(0);
}
