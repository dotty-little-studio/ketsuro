"""Bake a fixed-camera room radiance field from the tumbler profile, lamp, ice and wood.
No source photographs are sampled. The same projected field lights the water at runtime."""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates

root=Path(__file__).resolve().parent
rng=np.random.default_rng(18240)
N=2280
extent=2.10
samples=(np.arange(N,dtype=np.float32)+.5)/N
X,Y=np.meshgrid((2*samples-1)*extent,(1-2*samples)*extent)
def noise(freq,seed):
    rand=np.random.default_rng(seed)
    grid=rand.normal(size=(freq+4,freq+4)).astype('f')
    return map_coordinates(grid,[1+(extent-Y)*freq/(2*extent),1+(X+extent)*freq/(2*extent)],order=1,mode='nearest')
n1=noise(7,13);n2=noise(26,9);n3=noise(110,3);n4=noise(420,5)
def ga(x):return np.exp(-np.minimum(np.abs(x),15)**2)
def smooth(x):
    t=np.clip(x,0,1);return t*t*(3-2*t)
def tint(s,c):return s[...,None]*np.array(c,dtype='f')
def blend(a,b,f):return a+(b-a)*f[...,None]
# View-space cylinder in an orthographic camera pitched 13.5 degrees down.
cx=-.85; slope=.079; tilt=.23; c=np.sqrt(1-tilt**2); dx=X-cx
def cross(y):
    R=1.68+slope*(y+.8)
    return np.sqrt(np.maximum(0,R*R-dx*dx))
H=Y/c
for _ in range(8):H=(Y+tilt*cross(H))/c
R=1.68+slope*(H+.8)
Z=cross(H);cos=np.clip(Z/R,0,1);edge=R-np.abs(dx)
# A dark walnut table. Grain length follows perspective at the foot.
grainCoord=Y*110-X*18+2.5*n1+.58*n2+.55*np.sin(4*X+Y)
grain=.48*np.sin(grainCoord)+.23*np.sin(2.7*grainCoord+.7*n2)+.18*n3
room=tint(.78+.16*n1+.035*n2,(.080,.041,.026))+tint(ga((Y+.10)/.18)*(.8+.1*n1),(.10,.050,.016))
wood=tint(.78+.30*grain+.08*n3,(.168,.081,.039))+tint(ga((X-.88)/.32)*ga((Y+.91)/.28)*(.85+.38*grain),(.28,.138,.047))
room=blend(room,wood,smooth((-Y-.64-.075*X)*2.7))
# A rectangular tungsten shade behind the left side of the glass. Its image
# stretches at grazing incidence. Tea transmission varies with the chord length.
amber=.292+.13*ga((H-.65)/1.2)+.395*ga((X+1.10)/.52)*ga((Y-.22)/.60)
amber+=.10*ga((X-.67)/.17)*(.6+.4*ga((H-.64)/.54))
amber+=.028*n1+.013*n2+.003*n3
tea=tint(amber,(.95,.471,.153))
lamp=ga((X+1.065)/.285)*ga((Y-.20)/.29)
tea+=tint(lamp,(.36,.22,.015))
tea*=1-.19*smooth((.0-Y)*.8)[...,None]
# The submerged ice is a bevelled, rotated block. A rounded box distance
# gives a curved lip, refracting four displaced views across the bevel.
def ice(image,x,y,a,b,angle):
    tx=X-x;ty=Y-y
    u=tx*np.cos(angle)+ty*np.sin(angle);v=-tx*np.sin(angle)+ty*np.cos(angle)
    # A clipped corner is a plane of its own. Differences between the
    # nearest two planes locate real bevel junctions in this projection.
    au=np.abs(u);av=np.abs(v)
    dx=au-a;dy=av-b
    corner=(dx+.82*dy+.092)/1.293
    chip=(.43*dx+dy+.046)/1.089
    planes=np.stack((dx,dy,corner,chip))
    ordered=np.partition(planes,-2,axis=0)
    dist=ordered[-1];ridge=dist-ordered[-2]
    inset=-dist-.0038*n3-.0015*n4
    face=smooth((inset+.0018)/.0042)
    edgeWidth=.061+.010*np.sin(17*v)+.006*n2
    bevel=smooth((edgeWidth-inset)/.010)
    # The side refracts warm light, alternating against a dark parallel
    # return. Fracture planes terminate internally and have paired edges.
    side=smooth((dx-dy+.025)*48)
    slab=smooth((v+.36*u+.027+.009*n2)*55)
    core=image*(.38+.18*slab[...,None])+tint(.11+.043*n2+.016*n3+
        .18*ga((u+.10*v-.07)/.205)*(.7+.30*slab),(.95,.66,.40))
    # Amber refracted through the cube's thicker belly. Intersections
    # of entrained air planes scatter more than the clear centre.
    band=ga((inset-.13-.015*n2)/.17)
    milk=band*(.21+.095*n2+.044*n3)+.10*ga((u-.18-.52*v)/.12)
    core+=tint(milk,(1,.65,.32))
    interior=core+tint((.11+.30*side)*bevel,(1,.71,.37))
    lip=(.41*ga((inset-.006)/.005)+.34*ga((inset-.020-.009*n2)/.006)+
         .33*ga((inset-edgeWidth)/.008))*(.48+.48*side+.23*np.sin(v*18+u*11))
    interior+=tint(lip+ga(ridge/.018)*ga((inset-.045)/.060)*.39,(1,.78,.48))
    interior-=tint(ga((inset-.033-.004*n2)/.010)*(.10+.14*side),(.9,.60,.30))
    for j,(slope,cut,lo,hi) in enumerate([(.65,-.17,-.24,.25),(-.59,.13,-.30,.05),
        (-.65,.145,-.30,.02),(.24,-.26,.03,.39),(-.94,.32,.08,.44),(.31,.080,-.40,-.16)]):
        plane=v+slope*u-cut+.005*n2+.0018*n3
        extent=smooth((u-lo)*28)*smooth((hi-u)*24)
        bands=ga(plane/(.004+.001*(j%3)))-.42*ga((plane+.009)/.008)
        interior+=tint(extent*(bands*.17+.075*smooth(plane*75)*ga(plane/.06)),(.93,.73,.48))
    # Air inclusions and silvered chips concentrate along fracture faces.
    bubble=np.maximum(0,n4-.82)**1.7*(ga((inset-.06)/.09)+.4*ga((v+.36*u+.027)/.06))
    interior+=tint(bubble*.33,(1,.86,.62))
    # Shell-like air fractures split the broad transmitted stripe into
    # bright slivers. Their two edges are separately refracting surfaces.
    pockets=ga((inset-.093+.021*n2)/.068)
    for j in range(11):
        du=u-(.023*j+.11)
        dv=v-(-.44+.079*j)
        ell=np.hypot((du+.38*dv)/(.043+.004*(j%4)),dv/(.10+.012*(j%3)))
        broken=smooth((.68+.62*n3-.22*(j%3))*.92)
        ribbon=ga((ell-1)/.065)-.40*ga((ell-1.15)/.083)
        interior+=tint(ribbon*broken*pockets*.45,(1,.84,.59))
    # A second, displaced internal image of the bevel is softer than the
    # outer lip. It dissolves inside the face along pockets of trapped air.
    interior+=tint(ga((inset-.095-.021*n2-.004*n3)/.016)*(.24+.10*n3),(1,.71,.43))
    # Cleaved internal faces near the chipped outer wall: distance to two
    # neighbouring air inclusions gives a finite fracture, with a dark image
    # on one side and specular tea/light on the other. Work only inside ice.
    from scipy.spatial import cKDTree
    use=(face>0)&(inset<.33)
    uv=np.column_stack(((u[use]+.37*v[use]+.0019*n3[use])*82,(v[use]+.003*n2[use])*32))
    cells=np.indices((135,94)).reshape(2,-1).T-[66,46]
    seed=np.random.default_rng(41)
    waterPockets=cells+seed.uniform(.07,.93,cells.shape)
    distance,nearest=cKDTree(waterPockets).query(uv,k=2)
    wall=distance[:,1]-distance[:,0]
    transmission=seed.random(len(cells))[nearest[:,0]]
    envelope=(ga((inset[use]-.065)/.062)+.30*ga((inset[use]-.18)/.10))
    wedge=ga(wall/.13)*np.maximum(0,transmission-.73)*1.9
    shards=smooth((.39+.50*n2[use]+.27*n3[use])*.90)
    chipLight=(wedge+.13*(transmission-.46))*envelope*shards
    # A trapped-air veil softens the heel of the cube, while the fractured
    # lips catch the lamp sharply only on the face aimed at it.
    cloud=ga((inset[use]-.10)/.22)*(.18+.073*n2[use]+.025*n3[use])
    chipLight+=cloud
    interior[use]+=tint(chipLight,(1.1,.86,.56))
    return blend(image,interior,face)
tea=ice(tea,-.60,1.49,.28,.51,.61)
tea=ice(tea,-.834,1.235,.46,.55,-.63)
# Thick heel and rolled lower edge. Rays grazing the curved foot alternate
# between the back-lit wood and a reflected strip of the brass lamp.
d=H+.79;inner=H+.578
phi=np.arctan2(dx,np.maximum(.002,Z))
caustic=ga((phi-.94)/.075)+.56*ga((phi-1.33)/.044)+.32*ga((phi+.25)/.24)
heel=tint(.48+.20*np.sin(d*57+.6*np.sin(7*phi))+.12*n1,(.24,.135,.072))
heel+=tint((.20+1.30*caustic)*(.31+.69*ga((d-.105)/.08)),(.78,.53,.31))
heel+=tint(ga((d-.012)/.014)*(.4+.75*caustic)+ga((d-.075)/.010)*(.2+.52*caustic),(.76,.50,.28))
heel-=tint(.57*ga((d-.045)/.013)+.35*ga((d-.171)/.016),(.28,.18,.11))
# Narrow reflected slivers break against the oblique side of the base.
for rc,wide,bright in [(.83,.024,.81),(.91,.019,1.32),(1.095,.023,.74),(1.22,.011,.7),(.59,.037,.43)]:
    sliver=ga((phi-rc-.034*np.sin(13*d)-.029*d)/wide)*smooth((d-.005)*93)*smooth((.184-d)*51)
    heel+=tint(sliver*bright*(.56+.43*np.cos(d*52)),(.97,.72,.43))
tea=blend(heel,tea,smooth((inner+.02)/.036))
tea+=tint((.18+1.16*caustic)*ga((inner-.006)/.008)+.35*ga((inner-.034)/.014)*(.32+caustic),(.77,.46,.20))
tea-=tint(ga((inner+.024)/.010)*.65,(.22,.15,.11))
glints=ga((edge-.011)/.010)*.64+ga((edge-.032)/.014)*.25-ga((edge-.054)/.019)*.23
tea+=tint(glints*(.55+.45*ga((H+.25)/.95)),(.77,.50,.25))
tea+=tint(ga((phi-1.04)/.055)*(.2+.8*ga((H+.51)/.13)),(.17,.10,.045))
inside=smooth((edge+.002)/.005)*smooth((d+.013)/.016)*smooth((2.33-H)/.01)
out=blend(room,tea,inside)
out+=rng.normal(0,.00185,size=X.shape)[...,None]
# Pack HDR caustics with a common, invertible shoulder in linear RGB. Clipping
# each channel here would turn a bright amber source grey inside a darker lens.
out=np.maximum(out,0)
linear=np.where(out<=.04045,out/12.92,((out+.055)/1.055)**2.4)
packed=linear/(1+np.maximum(0,linear.max(axis=2,keepdims=True)-.55))
srgb=np.where(packed<=.0031308,12.92*packed,1.055*packed**(1/2.4)-.055)
Image.fromarray((np.clip(srgb,0,1)*255+.5).astype('uint8')).save(root/'room.webp',quality=97,method=5)

