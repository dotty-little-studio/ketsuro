import {DataTexture,FloatType,NearestFilter,RGBAFormat} from 'three/webgpu';
import {texture,vec2,vec3,mix} from 'three/tsl';
import {arcRadius,bottom,radius} from './tumbler.js';

// An optical interpretation of the swept film. The solver owns all paths,
// liquid, residual volumes and contact events. No wake history in the renderer.
// Coarse tiles only select a meridian. All edges are resolved per fragment.
export function opticalWake(){
  const nx=176,ny=128,step=.025;
  const grid=new Float32Array(4*nx*ny);
  const map=new DataTexture(grid,nx,ny,RGBAFormat,FloatType);
  map.minFilter=map.magFilter=NearestFilter;map.needsUpdate=true;
  let previous=[],heads=[],lastTime=0;
  function sync(states,time){
    if(Math.floor(time)===Math.floor(lastTime) && states.length===previous.length&&states.every((s,i)=>s.trails===previous[i]&&(!s.pushed||heads[i]===s.edge)))return;
    lastTime=time;previous=states.map(s=>s.trails);heads=states.map(s=>s.pushed?s.edge:undefined);
    grid.fill(0);
    for(const [id,runs] of previous.entries()){
      if(!runs?.length)continue;
      // A pickup splits the path in the ledger and grip can move a seat.
      // Join contiguous pieces on the same meridian, leaving old paths in place.
      const paths=[];
      for(const {site,edge,lo,hi,radius:r,time:born=0} of runs){
        const age=Math.max(0,time-Math.max(20,born)),fade=Math.max(0,1-Math.max(0,age-25)/40);
        if(fade<=0)continue;
        const start=site.h+(bottom-site.h)*lo,end=site.h+(bottom-site.h)*hi;
        const last=paths.at(-1);
        if(last&&Math.abs(site.u-last.u)<.013&&Math.abs(last.end-start)<.08){
          last.end=end;last.r=r;last.u=site.u;last.edge=edge;last.fade=Math.max(last.fade,fade);
        }else paths.push({u:site.u,start,end,r,edge,fade});
      }
      for(const {u,start,end,r,edge,fade} of paths){
        const width=r/1.24*fade;
        const left=Math.max(0,Math.floor((u+1.75-.28)/step)),right=Math.min(nx,Math.ceil((u+1.75+.28)/step));
        const low=Math.max(0,Math.floor((end+.8-.09)/step)),high=Math.min(ny,Math.ceil((start+.8+.29)/step));
        for(let j=low;j<high;j++)for(let i=left;i<right;i++){
          const k=4*(j*nx+i),x=(i+.5)*step-1.75;
          if(grid[k+3]&&Math.abs(grid[k]-x)<Math.abs(u-x))continue;
          grid[k]=u;grid[k+1]=end;grid[k+2]=start;grid[k+3]=states[id].pushed && edge!==heads[id]?-width:width;
        }
      }
    }
    map.needsUpdate=true;
  }
  function profile(chart){
    const path=texture(map,chart.add(vec2(1.75,.8)).div(vec2(nx*step,ny*step))).level(0);
    const u=chart.x,h=chart.y,R=path.w.abs().max(.043);
    const x=u.sub(path.x).mul(h.add(.8).mul(.079).add(radius(-.8))).div(arcRadius).div(R);
    const y=h.sub(path.y).div(R.mul(1.54)),z=path.z.sub(h);
    const length=path.z.sub(path.y);
    const filled=path.w.abs().smoothstep(.001,.01).mul(length.smoothstep(.006,.085));
    const restore=filled.mul(x.abs().smoothstep(1.26,1.83).oneMinus())
      .mul(z.smoothstep(-.25,-.145)).mul(y.smoothstep(-.29,.34));
    const reached=filled.mul(z.smoothstep(-.154,-.064)).mul(y.smoothstep(.04,.44));
    // Capillary neck with narrowing shoulders and broken grazing reflections.
    const join=y.smoothstep(.21,1.30).oneMinus().mul(path.w.greaterThan(0));
    const wave=h.mul(37).add(u.mul(8)).sin().mul(.016).add(h.mul(107).sin().mul(.010));
    const transverse=x.add(wave.mul(join.oneMinus()));
    const half=join.mul(.73).add(.255).add(h.mul(19).sin().mul(.011));
    const edge=transverse.abs().sub(half);
    const aa=edge.fwidth().clamp(.008,.13);
    const feather=join.mul(-.064).add(.092).add(aa.mul(.57));
    const clear=edge.smoothstep(feather.negate(),feather).oneMinus().mul(reached);
    const right=transverse.smoothstep(-.06,.06);
    const glint=h.mul(37).add(u.mul(7)).sin().add(h.mul(148).sin().mul(.49))
      .add(h.mul(271).sin().mul(.36)).smoothstep(.61,1.42);
    const energy=mix(glint.mul(right).mul(.67),right.mul(.26).add(.43),join.smoothstep(.02,.49));
    const line=edge.add(.020).div(aa.mul(.46).add(.0075)).pow2().negate().exp()
      .mul(.015).div(aa.mul(.46).add(.0075)).mul(reached).mul(energy);
    const shade=edge.add(.050).div(.058).pow2().negate().exp().mul(join).mul(.58);
    const hollow=join.mul(.22).add(shade).clamp(0,.85);
    const light=vec3(1,.376,.062).mul(line);
    return {x,y,z,R,restore,clear,hollow,light,join,reached};
  }
  return {sync,profile};
}
