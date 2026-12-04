import {Vector3,BufferGeometry,Float32BufferAttribute} from 'three/webgpu';

// Dimensions in scene units, 18 mm per unit. X rotation is baked into the
// camera-space wall so the library can use the same orthographic projection.
export const metres=.018, pitch=.23, c=Math.sqrt(1-pitch*pitch);
const cx=-.85, taper=.079;
export const bottom=-.79, top=2.33, arcRadius=1.73;
export const radius=h=>1.68+taper*(h+.8);
export function place(u,h,p,n){
  const a=u/arcRadius,si=Math.sin(a),co=Math.cos(a),r=radius(h);
  p.set(cx+r*si,c*h-pitch*r*co,pitch*h+c*r*co);
  n?.set(si,-taper*c-pitch*co,-taper*pitch+c*co).normalize();
  return p;
}
export function chart(x,y){
  let h=y/c;
  for(let i=0;i<9;i++){
    const r=radius(h),q=(x-cx)/r;
    h=(y+pitch*r*Math.sqrt(Math.max(0,1-q*q)))/c;
  }
  return {u:arcRadius*Math.asin(Math.max(-1,Math.min(1,(x-cx)/radius(h)))),h};
}
export function glassSite(u,h){
  return {kind:'glass',u,h,at:place(u,h,new Vector3()),normal:new Vector3(),edges:[{length:(h-bottom)*Math.sqrt(1+taper*taper)}]};
}
export function anchor(site,edge,f,p,n){
  place(site.u,edge?site.h+(bottom-site.h)*f:site.h,p,n);return true;
}
export function sideGeometry(){
  const xyz=[],chartUV=[],idx=[],p=new Vector3(),N=192;
  for(const h of [bottom,top])for(let i=0;i<=N;i++){
    const u=arcRadius*Math.PI*(i/N-.5);
    place(u,h,p);xyz.push(p.x,p.y,p.z);chartUV.push(u,h);
  }
  for(let i=0;i<N;i++)idx.push(i,i+1,N+1+i,i+1,N+2+i,N+1+i);
  const geo=new BufferGeometry();geo.setIndex(idx);geo.setAttribute('position',new Float32BufferAttribute(xyz,3));
  geo.setAttribute('surfaceChart',new Float32BufferAttribute(chartUV,2));
  return geo;
}

