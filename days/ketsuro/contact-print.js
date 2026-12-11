import {DataTexture,LinearFilter,RGBAFormat} from 'three/webgpu';
import {texture,vec2,vec3,mix} from 'three/tsl';

// A finite retained inventory. Edges are individual capillary pockets;
// the interior is a directional wet film, with gravity-driven drain threads.
// This atlas changes optics only. Volume is charged to surfaceLiquid.
export function contactPrints(){
  const nx=560,ny=402,pitch=.008,bytes=new Uint8Array(nx*ny*4);
  const map=new DataTexture(bytes,nx,ny,RGBAFormat);
  map.magFilter=map.minFilter=LinearFilter;map.needsUpdate=true;
  const empty=[];let previous,last=-1;
  function sync(states,time){
    const list=states[0].surfaceLiquid??empty;
    if(list===previous && (!list.some(p=>p.drain) || time===last))return;
    previous=list;last=time;bytes.fill(0);
    for(const p of list){
      const age=Math.max(0,time-p.t),y0=p.h-(p.drain??0)*Math.max(0,age-1);
      const vol=p.volume*1e9,edge=p.kind==='edge',scale=1.73/(1.68+.079*(p.h+.8));
      const width=edge?Math.cbrt(vol*1.75)/18:Math.max(.007,Math.min(.034,Math.sqrt(vol/.018)/18));
      const length=edge?width*(1+.17*Math.sin(p.seed)):Math.max(width*1.7,Math.min(.20,vol/(.020*width*18)/18));
      const dx=edge?.13*Math.sin(p.seed):p.dx,dy=edge?1:p.dy;
      const norm=Math.hypot(dx,dy),ux=dx/norm,uy=dy/norm;
      const cx=(p.u+1.75)/pitch-.5,cy=(y0+.8)/pitch-.5;
      // The outline's 7.5% modulation and 1.15 cutoff fit inside 1.25
      // times this ellipse. Tight projected bounds skip empty corners of
      // long film patches while preserving every covered texel.
      const reachX=Math.hypot(length*ux,width*uy)*1.25/pitch;
      const reachY=Math.hypot(length*uy,width*ux)*1.25/pitch;
      const offset=.14*Math.sin(p.seed);
      for(let j=Math.max(0,Math.floor(cy-reachY));j<=Math.min(ny-1,cy+reachY);j++){
        for(let i=Math.max(0,Math.floor(cx-reachX*scale));i<=Math.min(nx-1,cx+reachX*scale);i++){
          const x=(i-cx)*pitch/scale,y=(j-cy)*pitch;
          const a=(x*ux+y*uy)/length,b=(-x*uy+y*ux)/width;
          if(a*a+b*b>1.25*1.25)continue;
          const theta=Math.atan2(b,a),r=Math.hypot(a,b)/(1+.075*Math.sin(3*theta+p.seed));
          if(r>1.15)continue;
          const coat=Math.max(0,Math.min(1,(1-r)*width/pitch+0.5)),k=4*(i+j*nx);
          // An individual retained film pocket has a smooth longitudinal
          // highlight. Fine strands belong to the continuous stroke atlas.
          const ridge=Math.max(0,1-Math.abs(b-offset)/.37);
          const coverage=edge?coat:coat*(.18+.38*ridge*ridge);
          bytes[k]=Math.max(bytes[k],Math.round((edge?210:110)*coverage));
          const rim=edge
            ? Math.exp(-((r-.70)**2)*15)*Math.max(0,-y/width+.18*x/width)
            : coat*ridge**3*(.35+.65*Math.max(0,1-a*a));
          bytes[k+1]=Math.max(bytes[k+1],Math.round((edge?245:120)*rim));
        }
      }
      if(p.drain && age>1){
        // The thin deposited thread is part of this pocket's liquid. Its
        // width is below the resolution of the physical cap solver.
        const a=Math.floor((p.h+.8)/pitch),b=Math.floor((y0+.8)/pitch),x=Math.round(cx);
        for(let y=Math.max(0,b);y<=Math.min(ny-1,a);y++){
          const i=4*(Math.max(0,Math.min(nx-1,x))+y*nx);
          bytes[i]=Math.max(bytes[i],34);bytes[i+1]=Math.max(bytes[i+1],46);
        }
      }
    }
    map.needsUpdate=true;
  }
  function shade(colour,chart){
    const uv=chart.add(vec2(1.75,.8)).div(vec2(nx*pitch,ny*pitch)),p=texture(map,uv);
    const lamp=chart.x.sub(.55).pow2().mul(-1.2).exp().mul(.65).add(.35);
    return mix(colour,colour.mul(.55),p.r).add(vec3(.19,.063,.010).mul(lamp).mul(p.g));
  }
  return {sync,shade};
}

