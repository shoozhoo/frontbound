"""Build original FRONTBOUND vehicle meshes. Blender Z up, nose faces -Y."""
import bpy, bmesh, os, math
from mathutils import Vector
from math import pi, sin, cos
from pathlib import Path
root=Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
materials=[]
for name,color,metal,rough in [
 ('Hull','718078',.36,.55),('Ceramic','bcc6b6',.31,.43),('Recess','26343a',.38,.52),
 ('Tyre','171e24',.06,.84),('Machined','95a5aa',.76,.34),('Team','12decb',.25,.35),
 ('Canopy','174357',.56,.14),('Warning','ff8b31',.23,.47),('Lamp','f1f7db',.2,.21),
 ('Carbon','414e51',.34,.61),('Slate','55717c',.26,.42),('Brass','d8ae62',.62,.39)]:
    mat=bpy.data.materials.new(name)
    mat.diffuse_color=tuple((int(color[i:i+2],16)/255)**2.2 for i in (0,2,4))+(1,)
    mat.metallic=metal;mat.roughness=rough
    mat.use_nodes=True
    shader=mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=mat.diffuse_color
    shader.inputs['Metallic'].default_value=metal
    shader.inputs['Roughness'].default_value=rough
    materials.append(mat)
H,P,D,R,S,T,G,O,L,C,B,A=range(len(materials))
sides=(-1,1)
def begin(name):
    global parent
    parent=bpy.data.objects.new(('LOD_' if low else '')+name,None)
    bpy.context.collection.objects.link(parent)
    part('Body')
def part(name,p=(0,0,0)):
    global verts,faces,colors,label,pivot
    verts=[];faces=[];colors=[];label=name;pivot=Vector(p)
def finish():
    mesh=bpy.data.meshes.new(parent.name+'_'+label)
    mesh.from_pydata([(x-pivot.x,-y+pivot.y,z-pivot.z) for x,y,z in verts],[],faces)
    for mat in materials: mesh.materials.append(mat)
    for f,c in zip(mesh.polygons,colors):f.material_index=c
    bm=bmesh.new();bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
    bm.to_mesh(mesh);bm.free();mesh.update()
    ob=bpy.data.objects.new(mesh.name,mesh)
    ob.parent=parent
    ob.location=(pivot.x,-pivot.y,pivot.z)
    bpy.context.collection.objects.link(ob)
def loft(rings,c):
    if low:
        dims=sorted(max(axis)-min(axis) for axis in zip(*(v for r in rings for v in r)))
        if dims[1]*dims[2]<.31 and c!=T and 'Rotor' not in label and parent.name!='LOD_Kite':return
        if len(rings)==3 and len(rings[0])==8 and parent.name!='LOD_Kestrel':
            rings=rings[:2]
    offset=len(verts);n=len(rings[0])
    def face(ids):
        faces.append(tuple(i+offset for i in ids));colors.append(c)
    face(reversed(range(n)))
    for j,ring in enumerate(rings):
        verts.extend(ring)
        if j:
            for i in range(n):
                a=(j-1)*n+i;b=(j-1)*n+(i+1)%n
                face((a,b,b+n,a+n))
    face(range((len(rings)-1)*n,len(rings)*n))
def panels(rings,c):
    # Each horizontal station has its own planform and chamfer.
    out=[]
    for x,y,z,w,l,k in rings:
        a=w/2;b=l/2;k=min(k,a*.92,b*.92)
        out.append([(x+i,y+j,z) for i,j in [(-a+k,-b),(a-k,-b),(a,-b+k),(a,b-k),(a-k,b),(-a+k,b),(-a,b-k),(-a,-b+k)]])
    loft(out,c)
def block(x,y,z,w,l,h,c,k=.03):
    r=min(k*.38,h*.25,w*.14,l*.14)
    panels([(x,y,z-h/2,w,l,k),(x,y,z+h/2-r,w,l,k),(x,y,z+h/2,w-2*r,l-2*r,k*.85)],c)
def tube(a,b,r,c,n=12,r2=None):
    if low:
        if r<.12:return
        n=7
    a,b=Vector(a),Vector(b)
    v=(b-a).normalized();u=v.orthogonal().normalized();w=v.cross(u)
    loft([[p+size*(u*cos(i*2*pi/n)+w*sin(i*2*pi/n)) for i in range(n)] for p,size in [(a,r),(b,r2 if r2 is not None else r)]],c)
def disc(x,y,z,r,h,c,n=16):
    tube((x,y,z-h/2),(x,y,z+h/2),r,c,n)
def wing(poly,z,h,c):
    loft([[(x,y,z+d) for x,y in poly] for d in [-h/2,h/2]],c)
def grill(x,y,z,w,l,n=7):
    block(x,y,z,w,l,.04,D)
    for i in range(n):block(x,y+((i+.5)/n-.5)*l,z+.028,w*.91,l*.38/n,.035,C,.005)
def hatch(x,y,z,r):
    for h,f,c in [(0,1,D),(.055,.88,P),(.089,.73,H)]:disc(x,y,z+h,r*f,.07,c,16)
    block(x,y,z+.15,r,.08,.075,S)
def lamp(x,y,z,w=.39):
    block(x,y,z,w+.16,.16,.23,D)
    block(x,y+.09,z,w,.04,.108,L)
def mast(x,y,z,h):
    disc(x,y,z+.09,.11,.18,D)
    tube((x,y,z),(x,y-.14,z+h),.032,S,7,.014)
    disc(x,y-.14,z+h,.036,.09,O,8)
def wheel(x,y,z,side,r=.56,t=.4):
    def cap(dx,depth,radius,c,n=16):
        tube((x+side*dx,y,z),(x+side*(dx+depth),y,z),radius,c,n)
    cap(-t/2,t,r,R,20);cap(t/2,.045,r*.76,D);cap(t/2+.045,.025,r*.57,H)
    cap(t/2+.07,.04,r*.35,C);cap(t/2+.11,.04,r*.19,S,8)
    for i in range(6):
        a=2*pi*i/6;u=y+r*.44*cos(a);v=z+r*.44*sin(a)
        tube((x+side*(t/2+.069),u,v),(x+side*(t/2+.095),u,v),.032,S,6)
def cabin(y,z,w,l,h):
    for a,b,m,c in [(0,.12,1,C),(.12,.85,.95,G),(.85,1,.76,P)]:
        panels([(0,y-a*.27,z+a*h,w*m,l*m,.24),(0,y-b*.27,z+b*h,w*(1-.26*b),l*(1-.33*b),.23)],c)
    for i in sides:
        tube((i*w*.36,y+l*.44,z),(i*w*.26,y+l*.31-.27,z+h),.061,H,6)
        tube((i*w*.48,y,z),(i*w*.35,y-.24,z+h),.06,P,6)
    block(0,y-.26,z+h+.025,.23,l*.62,.055,T)
def optics(x,y,z):
    block(x,y,z,.54,.48,.31,D,.08)
    block(x,y+.25,z,.41,.038,.16,G)
    block(x-.075,y+.275,z,.17,.018,.09,T)
    block(x,y,z+.16,.57,.48,.055,P)
def badge(x,y,z,w=.46):
    # Two-tone split chevron of the fictional fleet.
    for side in sides:
        wing([(x+side*w*a,y+w*b) for a,b in [(.02,.48),(.5,-.4),(.26,-.4),(.02,.04)]],z,.013,L)
def rail(x,y,z,l):
    tube((x,y-l/2,z),(x,y+l/2,z),.028,C,7)
    for i in sides:
        tube((x,y+i*l/2,z),(x,y+i*l/2,z-.106),.032,D,7)
def belt(side):
    x=side*1.56
    poly=[(-3.28,.56),(-2.76,.035),(2.64,.035),(3.32,.58),(3.32,1.02),(2.98,1.28),(-3.07,1.28),(-3.28,.99)]
    loft([[(x+d,y,z) for y,z in poly] for d in [-.42,.42]],R)
    for j in range(7):wheel(x+side*.24,(j-3)*.836,.56,side,.45,.38)
    for i in range(22):
        block(x,-2.63+i*.25,.055,.91,.184,.109,C,.012)
    for j in sides:
        for i in range(5):
            block(x,j*(2.78+i*.124),.13+i*.115,.9,.16,.1,C)
    for j in range(6):
        y=(j-2.5)*1.05
        block(side*1.95,y,1.24,.29,.995,.62,T if j==4 else H,.086)
        block(side*2.097,y,1.35,.025,.74,.075,D)
        block(x,y,1.62,.94,1.013,.16,P if j!=4 else T,.064)
        for i in sides:
            disc(side*1.89,y+i*.34,1.712,.038,.033,C,6)
            tube((side*2.09,y+i*.35,1.13),(side*2.12,y+i*.35,1.13),.046,S,6)
        if j in [1,2,3]:rail(side*1.94,y,1.8,.6)
def chassis():
    block(0,0,.84,2.8,6.27,1.12,C,.4)
    panels([(0,0,1.01,3.85,6.68,.33),(0,0,1.5,4,7.02,.34),(0,-.34,1.81,3.42,6.01,.48)],H)
    for i in sides:
        belt(i)
        lamp(i*1.45,3.24,1.49)
        grill(i*.57,-2.57,1.84,1.01,1.01)
        block(i*1.14,2.44,1.83,.21,.59,.06,T)
        tube((i*1.12,-3.04,1.26),(i*1.12,-3.6,1.26),.21,D)
    disc(0,.15,1.85,1.42,.25,D,24)
    block(0,3.41,1.32,1.68,.22,.32,D)
    for i in range(10):block((i-4.5)*.15,3.53,1.32,.056,.045,.236,C,.006)
    for i in sides:
        tube((i*.86,2.53,1.81),(i*.86,3.34,1.54),.034,D,6)
        lamp(i*1.21,3.42,1.42,.28)
        for j in range(3):
            tube((i*(1.14+j*.128),3.24,1.01),(i*(1.14+j*.128),3.44,1.01),.053,O,8)
    badge(.52,2.34,1.831,.47)
def carrier(name):
    begin(name)
    block(0,0,.85,2.55,5.83,.53,C,.32)
    panels([(0,0,.87,2.46,5.62,.32),(0,.03,1.39,3.08,6.34,.49),(0,-.32,2.03,2.58,5.22,.33)],H)
    for i in sides:
        for j in [-2.16,-.81,.7,2.03]:
            wheel(i*1.37,j,.59,i,.59,.51)
            block(i*1.47,j,1.38,.52,1.23,.22,D,.08)
            block(i*1.48,j,1.53,.23,1.16,.23,P,.08)
        lamp(i*.86,3.04,1.35)
        block(i*.75,2.23,2.054,.4,.28,.12,G)
        block(i*.74,2.5,1.89,.43,.25,.08,T)
        block(i*1.24,-.7,1.92,.28,2.8,.23,B)
        block(i*1.33,-.24,1.93,.2,.64,.26,T)
        mast(i*.92,-2.49,2.04,1.34)
        block(i*.53,-2.94,1.53,1,.15,.97,D)
        block(i*.53,-3.02,1.51,.89,.08,.78,B)
    hatch(-.55,1.58,2.03,.43)
    grill(.63,1.56,2.04,.79,.99)
    block(0,2.9,1.55,.68,.16,.12,T)
    block(0,3.08,1.07,2.29,.16,.14,C)

def specialists():
    carrier('Bison')
    for i in sides:
        block(i*.74,-1.91,2.13,.76,1.14,.21,P)
        grill(i*.74,-1.97,2.24,.6,.72)
    finish()
    part('Crown',(0,0,2.1))
    disc(0,0,2.18,1.03,.29,D)
    panels([(0,0,2.19,2,2.21,.41),(0,-.06,2.85,1.6,1.73,.31)],P)
    optics(-.44,0,3.06)
    hatch(.35,-.21,2.87,.38)
    block(0,1,2.62,.65,.84,.45,D)
    tube((0,1.16,2.62),(0,3.85,2.62),.145,S)
    tube((0,3.5,2.62),(0,4,2.62),.18,D)
    for s in sides:block(s*.82,-.05,2.77,.16,.49,.18,T)
    finish()
    carrier('Guardian')
    finish()
    part('Crown',(0,-.52,2.1))
    disc(0,-.52,2.3,1.21,.51,D)
    block(0,-.6,2.78,1.29,2.08,1.01,P,.21)
    optics(0,.37,3.32)
    for s in sides:
        block(s*1.11,-.69,2.77,.92,2.45,1.05,B,.11)
        block(s*1.11,-.69,3.31,.94,.48,.09,T)
        for x in [.89,1.33]:
            for z in [2.56,2.99]:
                tube((s*x,.48,z),(s*x,.65,z),.2,D)
                tube((s*x,.64,z),(s*x,.68,z),.13,O)
        tube((s*.32,.27,2.73),(s*.32,2.86,3.05),.125,C)
        tube((s*.32,2.71,3.03),(s*.32,2.99,3.06),.153,S)
    disc(0,-1.16,3.53,.23,.7,H)
    block(0,-1.15,4,1.87,.34,.87,D,.1)
    block(0,-.96,4,1.7,.07,.69,G)
    for i in range(5):block(0,-.91,3.8+i*.1,1.57,.04,.026,S)
    finish()
    carrier('Echo')
    block(0,-.82,2.56,2.37,3.23,1.06,B,.17)
    for s in sides:
        for y in [-1.76,-.9,-.04]:
            block(s*1.19,y,2.56,.12,.72,.78,P)
            block(s*1.26,y,2.69,.04,.36,.16,T)
        for y in [-1.84,.27]:
            disc(s*.93,y,3.66,.13,1.37,D)
            disc(s*.93,y,4.31,.132,.19,O)
    disc(0,-.77,3.44,.31,.84,S)
    finish()
    part('Radar',(0,-.77,3.82))
    for h,r,c in [(0,1.34,P),(.13,1.38,D),(.23,1.31,T),(.32,1.2,P),(.41,.81,H)]:
        disc(0,-.77,3.82+h,r,.16,c,24)
    finish()
    begin('Viper')
    panels([(0,0,.33,.63,2.53,.22),(0,-.05,.7,1.19,3.4,.35),(0,-.23,1.12,.81,2.44,.31)],B)
    optics(0,1.44,.68)
    block(0,.31,1.14,.38,1.27,.08,O)
    disc(0,-.87,1.15,.22,.13,T)
    for s in sides:
        for j in sides:
            x=s*1.55;y=j*1.34
            tube((s*.23,j*.39,.69),(x,y,.79),.17,C)
            disc(x,y,.8,.26,.62,D)
            disc(x,y,1.01,.28,.18,T)
        tube((s*.46,.77,.54),(s*.46,-1.29,.54),.245,H)
        tube((s*.46,.76,.54),(s*.46,1.13,.54),.25,O,12,.13)
        tube((s*.46,-1.27,.54),(s*.46,-1.51,.54),.25,C)
    finish()
    for s in sides:
        for j in sides:
            x=s*1.55;y=j*1.34
            part('Rotor'+str(s+2)+str(j+2),(x,y,1.18))
            for k in sides:
                block(x+k*.61,y,1.18,1.11,.22,.09,C)
                block(x+k*1.14,y,1.18,.18,.23,.1,O)
            disc(x,y,1.19,.16,.18,S)
            finish()
    begin('Ranger')
    for k,(x,y) in enumerate([(0,1.31),(-1.31,.16),(1.31,.02),(-.27,-1.41)]):
        part('Soldier'+str(k),(x,y,0))
        for s in sides:
            a=x+s*.129;b=y+s*.16*(-1 if k%2 else 1)
            block(a,b+.033,.085,.183,.31,.17,R,.038)
            tube((a,b,.14),(a,y+.077,.51),.125,H,8,.136)
            tube((a,y+.077,.51),(a,y,.91),.133,B,8,.156)
            block(a,y+.162,.499,.16,.094,.183,D)
        block(x,y,1.16,.53,.35,.61,H,.085)
        block(x,y-.23,1.2,.43,.19,.53,D,.078)
        block(x,y-.33,1.26,.34,.04,.16,T)
        for n in [-1,0,1]:block(x+.16*n,y+.19,1.1,.13,.09,.21,B)
        disc(x,y,1.58,.164,.32,D,12)
        block(x,y+.14,1.63,.26,.12,.101,G)
        disc(x,y,1.77,.207,.19,H)
        disc(x,y,1.74,.211,.048,T)
        disc(x,y,1.87,.147,.053,P)
        for s in sides:
            a=x+s*.281
            tube((a,y,1.37),(a,y+.13,1.11),.12,H)
            tube((a,y+.13,1.11),(x+.06,y+.34+s*.14,1.29),.101,B)
            block(a,y,1.38,.155,.21,.16,P)
        block(x+.066,y+.37,1.34,.092,.69,.125,R)
        block(x+.066,y+.83,1.34,.049,.32,.05,S)
        block(x+.066,y+.36,1.45,.06,.2,.077,G)
        finish()

def build():
    specialists()
    begin('Atlas')
    chassis();finish()
    part('Crown',(0,.15,1.95))
    panels([(0,.1,1.91,2.91,3.44,.69),(0,.03,2.28,3.55,3.9,.67),(0,-.22,2.95,2.66,3.11,.41)],H)
    for i in sides:
        panels([(i*1.27,.54,2.12,1.08,2.22,.26),(i*1.24,.36,2.45,1.19,2.28,.27),(i*1.06,.34,2.92,.79,1.71,.21)],P)
        block(i*1.56,-.98,2.49,.63,1.74,.64,C,.12)
        for j in range(3):block(i*1.63,-1.52+j*.54,2.57,.54,.49,.6,H,.07)
        block(i*1.12,.23,2.944,.48,1.74,.065,T)
        mast(i*1.05,-1.35,2.9,1.05 if i<0 else 1.39)
        for j in range(3):block(i*(.61+j*.19),-1.48,2.97,.084,.32,.05,L)
    grill(.5,-.83,2.98,.62,.75,6)
    for i in sides:rail(i*.87,-.56,3.04,.78)
    badge(-.47,.6,2.97,.63)
    hatch(-.45,-.42,3,.53);optics(.46,.23,3.15)
    block(0,1.51,2.44,1.04,1.25,.74,C,.17)
    for a,b,r,c in [(1.97,2.7,.31,D),(2.27,3.05,.26,H),(3,5.95,.155,C),(3.22,3.32,.19,S),(4.51,4.9,.195,H),(5.82,6.41,.21,D),(6.08,6.17,.22,T),(6.41,6.43,.149,R)]:
        tube((0,a,2.49),(0,b,2.49),r,c,14)
    finish()
    # Centre the independently rotating roof mount on the turret bearing.
    part('MachineGun',(0,.15,3.42))
    disc(0,.15,3.09,.26,.29,D)
    disc(0,.15,3.27,.21,.15,S)
    disc(0,.15,3.39,.19,.11,C)
    block(0,.14,3.59,.32,.99,.32,D,.045)
    block(0,.18,3.765,.28,.67,.065,S)
    block(-.27,.12,3.58,.29,.53,.38,H,.045)
    block(-.27,.12,3.78,.31,.54,.063,T)
    block(.21,.31,3.58,.13,.25,.18,B)
    block(0,-.39,3.58,.24,.23,.23,R)
    tube((0,.57,3.59),(0,1.08,3.59),.12,C)
    tube((0,1.08,3.59),(0,2.1,3.59),.075 if not low else .12,D)
    tube((0,1.88,3.59),(0,2.17,3.59),.105,S)
    tube((0,2.17,3.59),(0,2.2,3.59),.072,R)
    finish()
    begin('Lynx')
    block(0,0,.88,2.68,5.32,.72,C,.41)
    panels([(0,0,1,2.78,5.53,.35),(0,.03,1.51,3.02,5.74,.49),(0,-.21,1.86,2.57,4.74,.34)],P)
    for i in sides:
        for j in [-1.88,-.37,1.79]:
            wheel(i*1.38,j,.697,i,.696,.61)
            block(i*1.42,j,1.53,.76,1.49,.26,H,.17)
            for k in range(14):
                a=k*pi/7
                tube((i*1.085,j+.674*sin(a),.697+.674*cos(a)),(i*1.68,j+.674*sin(a),.697+.674*cos(a)),.055,C,5)
        lamp(i*.88,2.789,1.38)
        block(i*.84,1.95,1.864,.32,.51,.04,T)
        block(i*1.47,.63,1.25,.15,.62,.45,T)
        block(i*1.52,.59,.91,.34,.64,.08,D)
        for j in range(3):block(i*1.54,.4+.19*j,.965,.32,.06,.033,S)
        tube((i*1.04,1.21,2.17),(i*1.48,1.13,2.3),.038,C,7)
        block(i*1.52,1.13,2.34,.19,.17,.32,D)
        rail(i*.79,.29,2.864,1.32)
        grill(i*.52,-2.06,1.875,.92,.8)
        mast(i*1.03,-1.81,1.87,1.39)
    cabin(.51,1.855,2.46,2.43,.9)
    disc(0,-1.11,1.99,.55,.29,D)
    disc(0,-1.11,2.5,.14,.97,S)
    optics(0,-1.11,2.98)
    block(0,2.83,.97,2.31,.22,.23,D)
    block(0,2.88,1.34,1.09,.06,.29,D)
    for j in range(6):block((j-2.5)*.155,2.93,1.34,.08,.05,.27,C)
    for i in sides:lamp(i*.57,1.092,2.759,.38)
    hatch(.39,.11,2.79,.27)
    grill(0,2.1,1.88,.84,.52,5)
    finish()
    begin('Mesa')
    chassis()
    for i in sides:
        for j in sides:
            block(1.82*i,2.32*j,1.9,.49,.66,.55,O)
            disc(1.82*i,2.32*j,1.94,.17,.62,C)
    finish()
    part('Crown',(0,0,2))
    block(0,-.27,2.38,3.04,3.26,1.04,B,.28)
    for i in sides:
        block(i*1.39,-.41,2.68,.59,3.36,1.22,P,.13)
        block(i*1.39,.43,3.29,.53,.49,.055,T)
        block(i*1.69,-1.32,2.64,.06,1.03,.82,C)
        for j in range(6):block(i*1.743,-1.32,2.34+j*.118,.06,.86,.044,S)
        badge(i*.49,.7,3.79,.49)
        grill(i*1.39,-1.29,3.31,.42,.92)
        mast(i*1.43,-1.59,3.32,.91)
        tube((i*1.51,.04,2.69),(i*1.86,.04,2.69),.47,C)
        tube((i*1.85,.04,2.69),(i*1.91,.04,2.69),.31,T)
    finish()
    part('Lift',(0,0,2.92))
    block(0,-.47,3.12,1.91,3.73,1.08,H,.22)
    for i in sides:
        block(i*.49,-.34,3.68,.82,3.56,.16,P,.08)
        for a,b,r,c in [(1,2.22,.41,C),(2,4.88,.28,B),(3.07,3.38,.31,T),(4.72,5.56,.36,D),(5.55,5.61,.25,R)]:
            tube((i*.48,a,3.16),(i*.48,b,3.16),r,c)
    finish()
    begin('Kite')
    panels([(0,-.19,.35,.98,2.93,.41),(0,.06,.78,1.63,3.99,.59),(0,-.12,1.37,1.27,3.28,.54)],P)
    grill(0,-.87,1.4,.68,1.06)
    block(0,.49,1.39,.25,1.68,.08,T)
    optics(0,1.71,.59)
    for i in sides:
        block(i*.44,.48,1.39,.16,1.44,.08,C)
        lamp(i*.45,1.73,.87,.23)
        disc(i*.42,-1.48,1.345,.074,.17,O)
    badge(0,.91,1.444)
    for i in sides:
        tube((i*.42,-.73,.64),(i*.79,-.52,.12),.056,D)
        tube((i*.42,.73,.64),(i*.79,.52,.12),.056,D)
        tube((i*.79,-.9,.1),(i*.79,.9,.1),.089,C)
        for j in sides:
            x=i*2.18;y=j*1.91
            for k in sides:tube((.46*i,.8*j+.23*k,.9),(x,y+.13*k,.93),.108,C,8)
            tube((i*.8,j,1),(x*.82,y*.82,1),.158,H)
            for n in range(28):
                a=n*pi/14;b=a+pi/14
                wing([(x+r*cos(t),y+r*sin(t)) for r,t in [(1.34,a),(1.48,a),(1.48,b),(1.34,b)]],.97,.31,T if n%14<4 else C)
            disc(x,y,.86,.33,.59,D);disc(x,y,1.15,.23,.12,O)
            for a in range(3):
                t=a*2*pi/3
                tube((x,y,.78),(x+1.41*cos(t),y+1.41*sin(t),.78),.049,S,5)
    finish()
    for i in sides:
        for j in sides:
            x=i*2.18;y=j*1.91
            part('Rotor'+str(i+2)+str(j+2),(x,y,1.05))
            for a in range(3):
                t=a*2*pi/3
                wing([(x+r*cos(t)-s*sin(t),y+r*sin(t)+s*cos(t)) for r,s in [(.1,-.105),(1.26,-.02),(1.24,.12),(.31,.2)]],1.05,.061,R)
            finish()
    begin('Skiff')
    def hull(z,w,nose,back):
        return [(x*w,y,z) for x,y in [(-.78,back),(.78,back),(1,back+.73),(1,1.28),(.82,2.72),(.17,nose),(-.17,nose),(-.82,2.72),(-1,1.28),(-1,back+.73)]]
    loft([hull(-.36,1,3.39,-3.7),hull(.46,1.52,4.51,-4.12),hull(1.23,1.78,5.31,-4.33)],B)
    loft([hull(.56,1.62,4.76,-4.23),hull(.73,1.72,4.93,-4.34)],T)
    loft([hull(1.19,1.82,5.35,-4.38),hull(1.39,1.81,5.35,-4.38)],D)
    loft([hull(1.37,1.69,5.14,-4.28),hull(1.43,1.69,5.14,-4.28)],H)
    block(0,-.51,1.84,2.43,3.51,.97,P,.22)
    cabin(-.34,2.33,2.55,2.74,1.02)
    disc(0,-1.12,4.03,.12,1.38,C);block(0,-1.12,4.71,1.71,.28,.23,L)
    for i in sides:
        grill(i*.67,-3.25,1.47,1.06,1.49)
        for j in range(3):
            block(i*1.218,.67-j*.93,1.9,.07,.75,.71,B)
            block(i*1.261,.67-j*.93,1.91,.05,.61,.58,P)
            block(i*1.288,.49-j*.93,1.98,.036,.16,.058,D)
        for j in range(5):
            block(i*1.727,-2.75+j*.93,.956,.086,.56,.166,D)
        lamp(i*.57,.318,3.38,.49)
        rail(i*.64,-.66,3.457,1.36)
        disc(i*.86,2.95,1.536,.15,.15,S)
        badge(0,4.06,1.467,.6)
        mast(i*.71,-1.39,3.36,1.83)
        for j in range(9):
            y=-3.94+j*.78
            disc(i*1.59,y,1.65,.039,.51,S,6)
        tube((i*1.59,-3.94,1.91),(i*1.59,2.32,1.91),.044,S,6)
    hatch(0,2.65,1.47,.76);optics(0,2.66,1.76)
    finish()
    begin('Kestrel')
    # Slim spine, stepped tandem cockpit and a tapered tail boom.
    def hull_section(y,z,width,height,x=0):
        return [(x+dx*width,y,z+dz*height) for dx,dz in
                [(-.53,-1),(.53,-1),(.98,-.46),(1,.4),(.62,1),(-.62,1),(-1,.4),(-.98,-.46)]]
    def shell(rings,c):
        loft([hull_section(*row) for row in rings],c)
    shell([(-6.47,2.01,.13,.19),(-3.6,1.87,.32,.34),(-1.7,1.68,.59,.54),
           (-.28,1.45,.84,.9),(1.32,1.34,.8,.8),(3.25,1.33,.66,.66),
           (4.45,1.17,.44,.42),(4.83,1.1,.31,.28)],H)
    shell([(-1.99,1.74,.6,.49),(-.63,1.77,.85,.85),(1.2,1.63,.77,.82),(2.4,1.36,.64,.6)],B)
    shell([(.35,2.09,.66,.42),(1.09,2.11,.69,.82),(2.03,2.05,.65,.76),
           (2.62,1.92,.61,.44),(3.44,1.85,.55,.42),(4.41,1.46,.39,.12)],G)
    shell([(.28,2.12,.68,.49),(.92,2.17,.73,.78),(1.11,2.2,.73,.77)],C)
    shell([(1.02,2.94,.47,.05),(2.04,2.81,.41,.055)],P)
    shell([(2.61,2.36,.39,.043),(3.45,2.27,.36,.043)],H)
    for y,z,r,h in [(2,2.05,.65,.76),(2.62,1.92,.61,.44),(3.44,1.85,.55,.42)]:
        shell([(y-.051,z+.02,r+.02,h+.026),(y+.051,z-.01,r+.02,h+.02)],C)
    for i in sides:
        def foil(points,z,h,c):wing([(i*x,y) for x,y in points],z,h,c)
        for y,z,r in [(2,2.81,.4),(3.44,2.27,.34)]:
            tube((i*r,y,z),(i*(r+.24),y+.13,1.52),.042,C,6)
        tube((i*.65,1,1.8),(i*.68,2,1.79),.052,T)
        tube((i*.68,2,1.79),(i*.57,3.5,1.51),.046,T)
        # Paired turbine housings, intakes and exhausts.
        x=i*.92
        shell([(-2.22,2.02,.31,.34,x*.84),(-1.62,2.07,.52,.54,x),
               (.38,2.13,.5,.49,x),(.86,2.11,.39,.38,x)],P)
        tube((x,.78,2.14),(x,.95,2.14),.39,C)
        tube((x,.95,2.14),(x,.98,2.14),.32,R)
        tube((x,.98,2.14),(x,1.08,2.14),.14,S,10,.065)
        for k in range(8):
            t=k*pi/4
            tube((x,.99,2.14),(x+.32*cos(t),.99,2.14+.32*sin(t)),.025,D,5)
        for j,c in enumerate([C,S,D,R]):
            tube((x*.85,-2.11-.11*j,2.04),(x*.85,-2.23-.11*j,2.04),.38-.035*j,c)
        for j in range(5):block(i*1.39,-1.14+.19*j,2.14,.07,.094,.33,D)
        block(x,-.13,2.617,.48,.29,.06,T)
        # Short swept pylons and twin guided rounds.
        foil([(.55,1.1),(2.84,.23),(2.92,-.44),(.59,-.77)],1.52,.19,H)
        foil([(.75,1.05),(2.84,.22),(2.84,.054),(.75,.82)],1.63,.052,P)
        foil([(2.47,.25),(2.76,.17),(2.79,-.46),(2.45,-.5)],1.635,.04,T)
        block(i*2.9,-.09,1.56,.14,.68,.26,O)
        block(i*2.34,.03,1.32,.76,.69,.34,D)
        for j in sides:
            q=i*(2.34+j*.194)
            tube((q,-1.16,1.12),(q,1.23,1.12),.166,P)
            tube((q,1.23,1.12),(q,1.39,1.12),.169,O)
            tube((q,1.39,1.12),(q,1.72,1.12),.162,C,10,.038)
            tube((q,-1.16,1.12),(q,-1.24,1.12),.137,D)
            block(q,-.98,1.12,.043,.45,.57,C)
        tube((i*1.54,-.46,1.14),(i*1.54,1.26,1.14),.34,C,16)
        tube((i*1.54,1.26,1.14),(i*1.54,1.32,1.14),.31,S,16)
        for j in range(7):
            a=j*pi/3;r=.2 if j else 0
            x=i*1.54+r*cos(a);z=1.14+r*sin(a)
            tube((x,1.32,z),(x,1.36,z),.073,R,8)
        # Main gear and side armour.
        tube((i*.57,1.74,1.24),(i*1.12,1.29,.39),.13,C)
        tube((i*.62,.24,1.12),(i*1.12,1.29,.39),.081,S)
        wheel(i*1.16,1.29,.36,i,.355,.23)
        shell([(.7,1.24,.14,.32,i*.78),(1.8,1.28,.19,.42,i*.74),
               (3.33,1.21,.105,.25,i*.62),(3.91,1.16,.074,.16,i*.56)],P)
        lamp(i*.62,3.74,1.28,.19)
        foil([(.04,-4.3),(1.64,-4.94),(1.7,-5.43),(.05,-5.23)],1.97,.115,B)
        block(i*1.54,-5.18,2.04,.2,.42,.07,T)
    # Vertical stabilizer, tail wheel, chin sight and cannon.
    def fin(z,a,b,w):
        return [(-w,a,z),(w,a,z),(w,b,z),(-w,b,z)]
    loft([fin(1.73,-5.53,-6.46,.154),fin(3.48,-6.35,-6.87,.074)],B)
    loft([fin(3.48,-6.35,-6.87,.074),fin(3.7,-6.44,-6.92,.067)],T)
    block(0,-6.71,3.75,.11,.17,.11,O)
    for y in [-4.1,-4.43]:
        tube((0,y,1.91),(0,y-.13,1.92),.37,T,10,.36)
    tube((0,-3.38,1.81),(0,-4.38,.24),.122,D)
    tube((0,-4.6,1.84),(0,-4.38,.24),.072,S)
    wheel(0,-4.38,.24,1,.23,.18)
    block(0,4.59,1.16,.72,.63,.72,C,.19)
    for x,r,c in [(-.14,.143,G),(.156,.106,T)]:
        tube((x,4.89,1.23),(x,4.98,1.23),r,D)
        tube((x,4.98,1.23),(x,5,1.23),r*.79,c)
    disc(0,2.88,.64,.38,.34,D)
    block(0,3.06,.48,.46,.89,.32,C)
    tube((0,3.37,.44),(0,4.97,.44),.101,S)
    tube((0,4.71,.44),(0,5.14,.44),.128,D)
    # Mast and independent rotor hubs, local Y and X after glTF export.
    disc(0,-.29,2.57,.51,.49,C)
    disc(0,-.29,2.98,.18,.67,S)
    disc(0,-.29,3.2,.35,.21,D)
    tube((-.42,-6.39,3.02),(.25,-6.39,3.02),.15,C)
    finish()
    part('MainRotor',(0,-.29,3.42))
    disc(0,-.29,3.42,.38,.24,S)
    disc(0,-.29,3.59,.32,.14,C)
    disc(0,-.29,3.67,.21,.06,T)
    for j in range(4):
        t=.28+j*pi/2
        def blade(p,z,h,c):
            wing([(a*cos(t)-b*sin(t),-.29+a*sin(t)+b*cos(t)) for a,b in p],z,h,c)
        blade([(.2,-.088),(1.06,-.088),(1.06,.088),(.2,.088)],3.42,.11,S)
        blade([(.78,-.15),(5.65,-.17),(5.94,-.26),(5.91,.094),(.96,.18)],3.42,.082,D)
        blade([(5.53,-.17),(5.7,-.192),(5.7,.103),(5.53,.106)],3.42,.09,O)
        blade([(5.73,-.2),(5.94,-.26),(5.91,.095),(5.73,.103)],3.42,.09,P)
    finish()
    part('TailRotor',(-.43,-6.39,3.02))
    for j in range(4):
        t=.5+j*pi/2
        for r,end,c in [(.04,.84,D),(.84,1,T)]:
            loft([[(x,-6.39+a*cos(t)-b*sin(t),3.02+a*sin(t)+b*cos(t))
                   for a,b in [(r,-.066),(end,-.083),(end,.083),(r,.066)]]
                  for x in [-.46,-.4]],c)
    tube((-.51,-6.39,3.02),(-.37,-6.39,3.02),.141,S)
    finish()
low=False
build()
roots=[o for o in bpy.context.scene.objects if not o.parent]
for i,o in enumerate(roots):
    o.location=((i%4-1.5)*12,(i//4-.5)*15,0)
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        area.spaces.active.region_3d.view_distance=50
        area.spaces.active.shading.color_type='MATERIAL'
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(root/'art/fleet.blend'),compress=True)
for o in roots:o.location=(0,0,0)
low=True
build()
bpy.ops.export_scene.gltf(filepath=str(root/'public/fleet.glb'),export_format='GLB',export_yup=True,export_animations=False)
print('Export complete',flush=True)

if bpy.app.background: os._exit(0)
