import {DataTexture, Float32BufferAttribute, FloatType, NearestFilter, RGBAFormat} from 'three/webgpu';
import {int,ivec2,vec3,mix,textureLoad,vertexIndex} from 'three/tsl';
import {metres} from './tumbler.js';

// Pre-frame history is a fit. Each prominent seed carries the direction
// and strength of its last spreading axis, a wetting-area bias and a
// preferred pinning direction. Angles in the uphill contact plane.
// A positive shoulder retains a trace of two parent lobes.
const deposits=[
  [-.62,.47,  29,.141,.035, 135,.020],
  [-.59,.07, -16,.106,.032, -61,.011],
  [-.59,-.08, 66,.153,.040,  17,.013],
  [ .35,.132,-45,.150,.045,  61,.023],
  [ .61,.032, 35,.117,.027, 115,.017],
  [ .58,.18, -23,.173,.010,  19,.026],
  [ .48,.63,  -13,.096,.032, 109,.015],
  [ .43,-.15,  4,.167,.048,  75,.019],
  [ .31,.38, 119,.085,.005, 113,.014],
  [-.33,.10, -29,.098,.044,  44,.012]
];
const smooth=x=>{const t=Math.min(1,Math.max(0,x));return t*t*(3-2*t);};
const rad=Math.PI/180;
// The three uncomplicated bottle shoulders in checks-11/photo-traces.jpg
// reach 0.37, 0.54 and 0.49 area radii. Use the median as a design limit
// on the glass before foreshortening, not as a universal wetting law.
const minBend=.49;
function bendRadius(form,n=256){
  const rim=[];
  for(let i=0;i<n;i++){
    const a=i*2*Math.PI/n;
    rim.push(form(Math.cos(a),Math.sin(a),-1));
  }
  let twiceArea=0,min=Infinity;
  for(let i=0;i<n;i++){
    const [x,y]=rim[i],[X,Y]=rim[(i+1)%n],[u,v]=rim[(i+2)%n];
    const cross=(X-x)*(v-y)-(Y-y)*(u-x);
    const sides=Math.hypot(x-X,y-Y)*Math.hypot(u-X,v-Y)*Math.hypot(u-x,v-y);
    min=Math.min(min,sides/(2*Math.abs(cross)));
    twiceArea+=x*Y-X*y;
  }
  return min/Math.sqrt(Math.abs(twiceArea)/(2*Math.PI));
}

function profile(d,r){
  const seed=deposits.find(([x,y])=>Math.hypot(d.at.x-x,d.at.y-y)<.009);
  const phase=Math.sin(d.u*193.3+d.h*91.9)*180;
  const [,,angle,strain,spread,pin,shoulder]=seed??[0,0,phase,.10+.03*Math.sin(d.h*54),.021,phase*1.92,.015];
  const a=angle*rad,b=pin*rad,co=Math.cos(a),si=Math.sin(a);
  const major=(1+spread)*(1+strain),minor=(1+spread)/(1+strain);
  // Adjacent growing caps have a shared limiting tangent at their facing
  // poles. Keep those extrema fixed while the two flanks spread sideways.
  const pole=d.flow?(d.closePair?-1:1):0;
  const bond=998*9.81*(metres*r)**2/.072;
  const sag=Math.min(.16,.38*bond/Math.hypot(1,.079));
  let softness=1;
  const form=(x,y,z)=>{
    const v=x*co+y*si,w=y*co-x*si;
    const cubic=x*(x*x-3*y*y)*Math.cos(b)+y*(3*x*x-y*y)*Math.sin(b);
    const lobes=v**4-6*v*v*w*w+w**4;
    const contact=1+softness*(.037*cubic+shoulder*lobes);
    // A pinned arc changes the outer rings more than the crown. The two
    // low spatial frequencies keep a continuous surface over the contact.
    const px=(major*v*co-minor*w*si)*contact;
    const py=(major*v*si+minor*w*co)*contact;
    // Blend over the whole cap. At the facing pole the displacement
    // and its angular derivative vanish. There is no shoulder splice.
    const t=y*pole,free=1-.5*t*(1+t);
    const X=x+(px-x)*free,Y=y+(py-y)*free;
    const crown=(z+1)*(1+.072*(x*Math.cos(b)+y*Math.sin(b))-.065*y);
    return [X*(1-sag*Y),Y-sag*.48*crown,crown];
  };
  // Only trim the shoulder terms. Preserve the spreading axis and load.
  while(bendRadius(form)<minBend+.002 && softness>.0001)softness*=.82;
  return form;
}

function atlas(width,height){
  const t=new DataTexture(new Float32Array(4*width*height),width,height,RGBAFormat,FloatType);
  t.magFilter=t.minFilter=NearestFilter;t.needsUpdate=true;return t;
}

// Exact closed volume of the triangulated cap above the tangent disk.
// The flat bottom contributes zero. The old gravity map is the reference.
function measure(points,index){
  let volume=0;
  for(let i=0;i<index.length;i+=3){
    const a=points[index[i]],b=points[index[i+1]],c=points[index[i+2]];
    volume+=((b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]))*(a[2]+b[2]+c[2]);
  }
  return volume/6;
}

// Subdivide the perimeter, leaving the solver and shutter's moving mesh
// at the original resolution. The new vertices coincide with an endpoint
// at zero pin weight. Only the glass atlas opens them onto the curved arc.
function splitRim(geometry){
  const cap=geometry.getAttribute('cap'),n=geometry.userData.radialSegments;
  const first=9*(n+1),last=first+n,src=cap.count,extra=2*n;
  const refined=geometry.index.array,faces=[];
  for(let k=0;k<refined.length;k+=3){
    const face=[refined[k],refined[k+1],refined[k+2]];
    const edge=face.findIndex((a,i)=>{
      const b=face[(i+1)%3];
      return a>=first&&a<=last&&b>=first&&b<=last;
    });
    if(edge<0){faces.push(...face);continue;}
    const a=face[edge],b=face[(edge+1)%3],c=face[(edge+2)%3];
    const j=src+2*(Math.min(a,b)-first),u=a<b?j:j+1,v=a<b?j+1:j;
    faces.push(a,u,c,u,v,c,v,b,c);
  }
  for(const [key,attr] of Object.entries(geometry.attributes)){
    if(attr.count!==src||attr.isInterleavedBufferAttribute)continue;
    const size=attr.itemSize,values=new Float32Array((src+extra)*size);
    values.set(attr.array);
    for(let j=0;j<extra;j++){
      const i=(first+Math.floor((j+1)/2))*size;
      values.set(attr.array.subarray(i,i+size),(src+j)*size);
    }
    geometry.setAttribute(key,new Float32BufferAttribute(values,size));
  }
  geometry.setIndex(faces);
  const base=geometry.getAttribute('cap'),fine=base.clone();
  for(let j=0;j<extra;j++){
    const k=first+Math.floor(j/2),f=(1+j%2)/3;
    const x=cap.getX(k)*(1-f)+cap.getX(k+1)*f,y=cap.getY(k)*(1-f)+cap.getY(k+1)*f;
    const r=Math.hypot(x,y);fine.setXYZ(src+j,x/r,y/r,-1);
  }
  return {fine,base,bottom:i=>i>last&&i<src};
}

export function pinnedGlass(drops,physics,wetting){
  const count=Math.max(drops.length,1),weights=atlas(count,1),pairs=[];
  const radius=v=>physics.capRadius(v),gain=new Float32Array(count);
  let mesh;
  function bake(geometry){
    const {fine:src,base,bottom}=splitRim(geometry),indices=geometry.index.array;
    const stride=src.count,rows=atlas(stride,2*count);mesh=rows;
    const theta=physics.contactAngle*rad,cs=Math.cos(theta),ss=Math.sin(theta)**2;
    const top=(x,y)=>2*(Math.sqrt(1-ss*(x*x+y*y))-cs)/(1-cs)-1;
    for(const d of drops){
      const r=radius(d.volume),i=d.id;
      gain[i]=smooth((r*metres*1000-.39)/.29);
      if(d.closePair){
        const lower=drops[i-1],dist=lower.at.distanceTo(d.at);
        pairs.push({i,dist,gap:dist-radius(lower.volume)-r});
      }
      if(!gain[i])continue;
      const form=profile(d,r),e=.0001;
      const bond=998*9.81*(metres*r)**2/.072;
      const sag=Math.min(.16,.38*bond/Math.hypot(1,.079));
      const q=sag>.018?sag:0;
      const surface=(x,y)=>form(x,y,top(x,y));
      const points=[],original=[];
      for(let j=0;j<stride;j++){
        const x=src.getX(j),y=src.getY(j),z=src.getZ(j);
        points.push(form(x,y,z));
        const u=base.getX(j),v=base.getY(j);
        original.push([u*(1-q*v),v-q*.48*(z+1),z+1]);
      }
      const scale=measure(original,indices)/measure(points,indices);
      function normal(fn,x,y){
        const delta=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
        const u=delta(fn(x+e,y),fn(x-e,y)),v=delta(fn(x,y+e),fn(x,y-e));
        return [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
      }
      // Bring the free-surface tangent at each pin inside hysteresis.
      // A correction proportional to height changes its derivative at
      // the rim. The second basis vanishes to second order there, so we
      // can restore the volume without moving the foot or its tangent.
      const min=Math.tan(wetting.receding*rad),max=Math.tan(wetting.advancing*rad);
      const rim=(x,y)=>{
        const r2=x*x+y*y;if(r2<.00001)return 0;
        const r=Math.sqrt(r2),[nx,ny,nz]=normal(surface,x/r,y/r);
        const slope=Math.hypot(nx,ny)*scale*physics.capRatio*.5/nz;
        return (Math.max(min,Math.min(max,slope))/slope-1)*r2**4;
      };
      const adjusted=points.map(([X,Y,Z],j)=>[X,Y,Z*scale*(1+rim(src.getX(j),src.getY(j)))]);
      const interior=points.map(([X,Y,Z],j)=>[X,Y,Z*scale*(1-src.getX(j)**2-src.getY(j)**2)]);
      const refill=(measure(original,indices)-measure(adjusted,indices))/measure(interior,indices);
      function corrected(x,y){
        const [X,Y,Z]=surface(x,y);
        return [X,Y,Z*scale*(1+rim(x,y)+refill*(1-x*x-y*y))];
      }
      for(let j=0;j<stride;j++){
        const [X,Y,Z]=adjusted[j],x=src.getX(j),y=src.getY(j);
        const [nx,ny,nz]=normal(corrected,x,y);
        const l=Math.hypot(nx,ny,nz),off=(i*2*stride+j)*4;
        rows.image.data.set([X,Y,Z+refill*interior[j][2]-1,0],off);
        rows.image.data.set(bottom(j)?[0,0,-1,0]:[nx/l,ny/l,nz/l,0],off+4*stride);
      }
    }
  }
  function sync(states,time){
    const a=weights.image.data;
    for(const s of states){
      const i=s.seat.id;
      // A moving finger pulls the footprint away from its original defects.
      // On coalescence the shared two-footprint model owns the whole shape.
      const motion=s.pushed&&s.contact?s.contact.at.distanceTo(s.seat.at)/radius(s.main||s.seat.volume):0;
      a[i*4+1]=s.gripX??0;a[i*4+2]=s.gripY??0;
      a[i*4+3]=(s.gripStretch??0)*Math.exp(-Math.max(0,time-(s.gripTime??0))/.085);
      a[i*4]=s.stage==='pinned'&&!s.join?gain[i]*(1-smooth(motion)):0;
    }
    // Growth advances the previously pinned rear arc just before the two
    // contacts meet. At contact both use the unmodified solver footprint.
    for(const {i,dist,gap} of pairs){
      const remaining=dist-radius(states[i-1].main)-radius(states[i].main);
      const release=smooth((remaining/gap-.045)/.29);
      a[(i-1)*4]*=release;a[i*4]*=release;
    }
    weights.needsUpdate=true;
  }
  function pinnedCap({id,cap,capN}){
    const j=int(id),weight=textureLoad(weights,ivec2(j,0)),w=weight.r;
    const address=ivec2(int(vertexIndex),j.mul(2));
    const p=textureLoad(mesh,address).xyz,n=textureLoad(mesh,address.add(ivec2(0,1))).xyz;
    const point=mix(cap,p,w),normal=w.greaterThan(0).select(mix(capN,n,w).normalize(),capN);
    const ax=weight.gb,stretch=weight.a.add(1);
    // Stretch along finger travel, lowering the cap to conserve its volume.
    const along=ax.mul(point.xy.dot(ax)).mul(weight.a);
    const tilted=ax.mul(normal.xy.dot(ax)).mul(stretch.reciprocal().sub(1));
    return {cap:weight.a.greaterThan(.0001).select(vec3(point.xy.add(along),point.z.add(1).div(stretch).sub(1)),point),
      capN:weight.a.greaterThan(.0001).select(vec3(normal.xy.add(tilted),normal.z.mul(stretch)).normalize(),normal)};
  }
  return {bake,sync,pinnedCap};
}
