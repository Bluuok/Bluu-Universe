"""Build the Starhaven EVA pilot with Blender 4.2. Run with Blender's Python.
PILOT_BLEND optionally writes an editable source file before GLB export.
"""
import math
import os
import hashlib
import json
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
TAU = math.tau


def linear(value):
    s = int(value, 16) / 255
    return s / 12.92 if s <= .04045 else ((s + .055) / 1.055) ** 2.4


def finish(name, color, rough, metal=0, glow=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get("Principled BSDF")
    c = tuple(linear(color[i:i+2]) for i in (0, 2, 4)) + (1,)
    m.diffuse_color = c
    for key, val in (("Base Color", c), ("Roughness", rough), ("Metallic", metal),
                     ("Emission Color", c), ("Emission Strength", glow)):
        p.inputs[key].default_value = val
    return m


shell = finish("Porcelain enamel", "ede2c9", .32, .12)
cloth = finish("Lunar twill", "a69c88", .86)
dark = finish("Midnight pressure seals", "263644", .72)
ocean = finish("Petrol lacquer", "285b70", .39, .24)
glass = finish("Indigo solar glass", "132b48", .18, .42, .12)
gold = finish("Brushed brass", "d8a355", .34, .52)
edge = finish("Gunmetal", "576979", .38, .54)
light = finish("Beacon enamel", "95dfdf", .3, .12, .45)
copper = finish("Rescue vermilion", "c55335", .58, .14)
glint = finish("Visor reflected sky", "567897", .22, .26)
fur = finish("Honey biscuit vinyl", "edbd85", .61)
muzzle = finish("Vanilla muzzle", "ffe1af", .57)
blush = finish("Apricot ear and blush", "e99a83", .63)
eye = finish("Espresso glass", "34232b", .16, .08)
spark = finish("Ivory catchlight", "fff5d9", .29, 0, .22)

# Design coordinates are right, up, forward, shared with the flight controller.
def world(p, bone="Suit"):
    x, y, z = p
    if bone == "Helmet":
        return (x*1.71, -z*1.94, .927+(y-1.36)*2.00)
    # The master sculpt has a short abdomen, stout boots and a large enamel dome.
    height = .54*min(y,.45) + .61*max(0,min(y,.82)-.45) + .85*max(0,y-.82)
    if bone.startswith("Boot"):
        pivot=.14 if bone.endswith("L") else -.14
        x=pivot+(x-pivot)*1.19
        z*=1.13
        height*=1.12
    return (x, -z, height)


joints = {"Suit": ((0, .82, 0), None), "Helmet": ((0, 1.36, 0), "Suit")}
for side, k in (("L", 1), ("R", -1)):
    for name, p, parent in (
        ("Arm", (.255, 1.27, 0), "Suit"), ("Elbow", (.333, 1.045, .01), "Arm"),
        ("Hip", (.126, .80, 0), "Suit"), ("Knee", (.137, .44, .024), "Hip"),
        ("Boot", (.14, .17, 0), "Knee")):
        joints[name + side] = ((k*p[0], p[1], p[2]), parent if parent == "Suit" else parent+side)

arm = bpy.data.armatures.new("EVA pivots")
rig = bpy.data.objects.new("Aster", arm)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
for name, (pos, parent) in joints.items():
    b = arm.edit_bones.new(name)
    b.head = world(pos,name)
    b.tail = b.head + Vector((0, 0, .07))
    if parent:
        b.parent = arm.edit_bones[parent]
bpy.ops.object.mode_set(mode="OBJECT")

# Keep each assembly selectable in the .blend. Join by material for the GLB.
parts = []
def surface(name, verts, faces, material, bone="Suit", smooth=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([world(p,bone) for p in verts], [], faces)
    mesh.update()
    ob = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(ob)
    mesh.materials.append(material)
    for face in mesh.polygons:
        face.use_smooth = smooth
    group = ob.vertex_groups.new(name=bone)
    group.add(list(range(len(verts))), 1, "REPLACE")
    ob.parent = rig
    mod = ob.modifiers.new("Flight pivots", "ARMATURE")
    mod.object = rig
    parts.append(ob)
    return mesh


def between(lower, upper, n):
    return [(lower+i, upper+i, upper+(i+1)%n, lower+(i+1)%n) for i in range(n)]


def loft(name, rows, material, bone="Suit", n=32, power=1):
    # Rows specify height, lateral centre, depth centre and both radii.
    vs, fs = [], []
    for y, x, z, rx, rz in rows:
        for i in range(n):
            a = TAU*i/n
            c, s = math.cos(a), math.sin(a)
            vs.append((x+rx*math.copysign(abs(c)**power,c), y,
                       z+rz*math.copysign(abs(s)**power,s)))
    for j in range(len(rows)-1):
        fs.extend(between(j*n,(j+1)*n,n))
    fs.extend([tuple(range(n)), tuple(reversed(range(len(vs)-n,len(vs))))])
    surface(name, vs, fs, material, bone)


def profile(name, x, z, rows, material, bone="Suit", power=1):
    loft(name, [(y,x,z,rx,rz) for y,rx,rz in rows],material,bone,power=power)


def ell(name, pos, radii, material, bone="Suit"):
    x,y,z=pos
    rx,ry,rz=radii
    rows = []
    hero = name == "Helmet enamel shell"
    rings, slices = (40,80) if hero else (14,28) if bone=="Helmet" else (10,20)
    for j in range(rings+1):
        a = -math.pi/2 + .012 + (math.pi-.024)*j/rings
        rows.append((y+ry*math.sin(a),x,z,rx*math.cos(a),rz*math.cos(a)))
    loft(name,rows,material,bone,n=slices)


def pipe(name, pts, radius, material, bone="Suit", n=8, closed=False):
    vs,fs=[],[]
    pts=[Vector(p) for p in pts]
    for i,p in enumerate(pts):
        a=pts[(i-1)%len(pts)] if i or closed else p
        b=pts[(i+1)%len(pts)] if i+1<len(pts) or closed else p
        t=(b-a).normalized()
        ref=Vector((0,0,1)) if abs(t.z)<.88 else Vector((0,1,0))
        u=t.cross(ref).normalized()
        v=t.cross(u)
        for j in range(n):
            vs.append(p+radius*(u*math.cos(TAU*j/n)+v*math.sin(TAU*j/n)))
    for i in range(len(pts) if closed else len(pts)-1):
        fs.extend([f[::-1] for f in between(i*n,(i+1)%len(pts)*n,n)])
    if not closed:
        fs.extend([tuple(reversed(range(n))),tuple(range(len(vs)-n,len(vs)))])
    surface(name,vs,fs,material,bone)


def badge_ring(name,x,y,z,rx,ry,r,mat,bone="Suit"):
    pipe(name,[(x+rx*math.cos(TAU*i/48),y+ry*math.sin(TAU*i/48),z) for i in range(48)],
         r,mat,bone,closed=True)


def star(name,x,y,z,r, facing, bone="Suit"):
    verts=[(x,y,z+facing*.007)]
    for i in range(8):
        a=math.pi/2+TAU*i/8
        scale=(1 if i%4==0 else .76) if i%2==0 else .24
        verts.append((x+r*scale*math.cos(a),y+r*scale*math.sin(a),z))
    faces=[(0,i+1,(i+1)%8+1) for i in range(8)]
    surface(name,verts,faces if facing>0 else [f[::-1] for f in faces],gold,bone,False)


# Soft pressure garment with a rigid breastplate and a separate floating belt.
profile("Pressure torso",0,0,[(.70,.14,.11),(.76,.20,.138),(.88,.204,.137),
    (1.03,.186,.139),(1.22,.244,.151),(1.30,.235,.125),(1.35,.162,.105)],cloth,power=.80)
profile("Ceramic cuirass",0,.016,[(1.02,.169,.131),(1.04,.193,.145),
    (1.18,.232,.15),(1.26,.237,.139),(1.31,.207,.127),(1.337,.15,.10)],shell,power=.76)
for j in range(3):
    y=.925+j*.034
    profile("Woven abdominal pleat",0,.002,[(y,.182,.138),(y+.010,.19,.145),(y+.018,.184,.14)],cloth)
profile("Utility belt",0,0,[(.845,.191,.14),(.85,.212,.156),(.894,.213,.156),(.902,.194,.143)],dark,power=.8)
profile("Belt closure",0,.151,[(.851,.047,.014),(.859,.054,.019),(.89,.054,.019),(.897,.047,.014)],gold,power=.45)
for k in (-1,1):
    profile("Hip pocket",k*.18,.026,[(.767,.038,.073),(.776,.047,.083),(.861,.047,.082),(.872,.039,.069)],ocean,power=.56)
profile("Breast console",0,.16,[(1.097,.075,.012),(1.107,.084,.023),(1.196,.084,.023),(1.204,.074,.014)],ocean,power=.40)
for i,m in enumerate((light,light,copper)):
    pipe("Telemetry bar", [(-.059+i*.041,1.135,.183),(-.037+i*.041,1.135,.183)],.0055,m)
pipe("Chest bezel", [(-.063,1.181,.181),(.059,1.181,.181)],.0045,gold)
for k in (-1,1):
    ell("Umbilical port",(k*.117,1.068,.150),(.022,.022,.016),gold)
    pipe("Pressure return",[(k*.117,1.068,.159),(k*.137,1.046,.162),(k*.167,1.015,.16),
         (k*.198,.982,.135),(k*.213,.964,.089),(k*.211,.956,.036)],.010,dark)
star("Breast insignia",-.103,1.237,.164,.027,1)
for y,rx,rz,m in [(1.328,.171,.144,edge),(1.344,.182,.153,gold),(1.362,.176,.15,dark)]:
    profile("Helmet locking ring",0,0,[(y,rx*.98,rz*.98),(y+.005,rx,rz),(y+.014,rx,rz)],m)

# A round helmet and a tall porthole frame the sculpted cub.
cx,cy,cz=0,1.515,.007
ell("Helmet enamel shell",(cx,cy,cz),(.202,.187,.182),shell,"Helmet")
def visor(u,v,h=1):
    # Gently rounded corners, with the broadest part above the equator.
    angle=u*(1.19-.38*(2*v-1)**2)
    top=.88-.39*u*u
    bottom=-.85+.34*u*u
    lat=bottom+(top-bottom)*v
    return (.207*h*math.sin(angle)*math.cos(lat),cy+.184*h*math.sin(lat),
            cz+.193*h*math.cos(angle)*math.cos(lat))
vs=[visor(-1+2*i/40,j/14) for j in range(15) for i in range(41)]
fs=[(j*41+i,j*41+i+1,(j+1)*41+i+1,(j+1)*41+i) for j in range(14) for i in range(40)]
visor_mesh=surface("Panoramic visor",vs,fs,glass,"Helmet")
# An enamel-like indigo/teal gradient remains readable under the game's sky lighting.
colors=visor_mesh.color_attributes.new(name="Glass tint",type="FLOAT_COLOR",domain="POINT")
for j in range(15):
    for i in range(41):
        v=j/14
        u=i/20-1
        horizon=math.exp(-((v-.18+.14*u)/.21)**2)*(.66+.34*abs(u))
        colors.data[j*41+i].color=(.009+horizon*.012,.021+horizon*.078,.061+horizon*.093,1)
tint=glass.node_tree.nodes.new("ShaderNodeVertexColor")
tint.layer_name="Glass tint"
glass.node_tree.links.new(tint.outputs["Color"],glass.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
outline=([visor(-1+2*i/40,0) for i in range(40)]+[visor(1,j/14) for j in range(14)]
         +[visor(1-2*i/40,1) for i in range(40)]+[visor(-1,1-j/14) for j in range(14)])
pipe("Floating visor seal",outline,.008,dark,"Helmet",closed=True)
for a,b,v,thickness in [(-.91,-.25,.80,.024),(.63,.91,.27,.014)]:
    pts=[]
    for j in range(25):
        u=a+(b-a)*j/24
        width=thickness*math.sin(math.pi*j/24)
        pts.extend((visor(u,v-width,1.009),visor(u,v+width,1.009)))
    surface("Tapered sky reflection",pts,[(2*i,2*i+2,2*i+3,2*i+1) for i in range(24)],glint,"Helmet")
def cheek(u,v):
    r2=u*u+v*v
    x=.137*u*(1-.045*v)
    y=cy-.008+.109*v
    z=cz+.199*math.sqrt(max(.001,1-(x/.207)**2-((y-cy)/.193)**2))
    return Vector((x,y,z+.018*(1-r2)))

# Radial topology rounds the forehead into the gasket and leaves full cheeks.
segments, rings=72,20
points=[cheek(0,0)]
faces=[]
for j in range(1,rings+1):
    for i in range(segments):
        a=TAU*i/segments
        points.append(cheek(j/rings*math.cos(a),j/rings*math.sin(a)))
        k=1+(j-1)*segments+i
        nxt=1+(j-1)*segments+(i+1)%segments
        if j==1:
            faces.append((0,k,nxt))
        else:
            faces.append((k-segments,k,nxt,nxt-segments))
face_mesh=surface("Biscuit cub face",points,faces,fur,"Helmet")
tones=face_mesh.color_attributes.new(name="Biscuit tint",type="FLOAT_COLOR",domain="POINT")
base=tuple(linear("edbd85"[i:i+2]) for i in (0,2,4))
rose=tuple(linear("e49380"[i:i+2]) for i in (0,2,4))
for vertex in face_mesh.vertices:
    x,y,z=points[vertex.index]
    u=x/.137
    v=(y-cy+.008)/.109
    flush=.84*math.exp(-((abs(u)-.61)/.15)**2-((v+.17)/.115)**2)
    tones.data[vertex.index].color=tuple(a+(b-a)*flush for a,b in zip(base,rose))+(1,)
paint=fur.node_tree.nodes.new("ShaderNodeVertexColor")
paint.layer_name="Biscuit tint"
fur.node_tree.links.new(paint.outputs["Color"],fur.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
def feature(name,u,v,dims,material,lift=.002):
    x,y,z=cheek(u,v)
    ell(name,(x,y,z+lift),dims,material,"Helmet")
for k in (-1,1):
    feature("Round bear ear",k*.79,.68,(.029,.030,.016),muzzle)
    feature("Inner ear",k*.79,.69,(.015,.016,.008),blush,.014)
    feature("Glass eye",k*.38,.14,(.018,.023,.014),eye)
    feature("Eye catchlight",k*.38-.019,.20,(.0048,.0048,.0035),spark,.015)
    feature("Tiny glimmer",k*.38+.032,.10,(.0022,.0022,.002),muzzle,.014)
    for i in range(3):
        feature("Cheek freckle",k*(.55+.046*i),-.16+.020*(i%2),(.0016,.0017,.0010),muzzle,.0015)
feature("Soft muzzle",0,-.23,(.043,.027,.020),muzzle)
feature("Button nose",0,-.12,(.014,.009,.009),eye,.023)
lip=cheek(0,-.23)
for k in (-1,1):
    pts=[lip+Vector((k*x,y,z)) for x,y,z in
         [(0,.004,.022),(0,-.001,.022),(.005,-.006,.022),(.010,-.006,.021),(.016,-.002,.020)]]
    pipe("Smile",pts,.0018,eye,"Helmet")
for k in (-1,1):
    ell("Comms housing",(k*.193,1.50,-.012),(.022,.059,.053),dark,"Helmet")
    ell("Enamel earpiece",(k*.207,1.50,-.012),(.014,.048,.043),shell,"Helmet")
    ell("Hinge pin",(k*.217,1.50,-.012),(.007,.017,.016),gold,"Helmet")
# A navigation stripe follows the shell from the brow to the nape.
def crown(t, x):
    scale = math.sqrt(1-(x/.202)**2)
    return (x,cy+.191*math.cos(t)*scale,cz-.186*math.sin(t)*scale)
for lo,hi,m in [(-.015,.010,ocean),(.014,.017,gold)]:
    vs=[crown(-.79+i*.066,x) for i in range(43) for x in (lo,hi)]
    surface("Crown stripe",vs,[(2*i,2*i+1,2*i+3,2*i+2) for i in range(42)],m,"Helmet")

# An astrolabe relief is the navigation pack's identifying mark at chase-camera distance.
profile("Pack chassis",0,-.161,[(.912,.138,.067),(.934,.184,.095),(1.242,.182,.097),
    (1.292,.156,.085),(1.309,.121,.065)],dark,power=.48)
profile("Navigation pack",0,-.186,[(.966,.109,.076),(.984,.126,.090),(1.236,.13,.091),
    (1.268,.114,.083),(1.284,.09,.069)],shell,power=.47)
ell("Inset instrument face",(0,1.141,-.274),(.091,.091,.014),ocean)
badge_ring("Compass bezel",0,1.141,-.283,.090,.090,.007,gold)
badge_ring("Engraved dial",0,1.141,-.287,.069,.069,.0025,edge)
star("Pole star relief",0,1.141,-.291,.058,-1)
for i in range(8):
    a=TAU*i/8
    pipe("Dial index",[(.073*math.sin(a),1.141+.073*math.cos(a),-.289),
        (.080*math.sin(a),1.141+.080*math.cos(a),-.289)],.0024,light)
for y in (1.003,1.014,1.025):
    pipe("Cooling louvre",[(-.054,y,-.273),(.054,y,-.273)],.0033,edge)
for k in (-1,1):
    x=k*.159
    profile("Twin propellant vessel",x,-.199,[(.915,.028,.043),(.935,.042,.062),
        (.993,.046,.065),(1.218,.046,.065),(1.252,.040,.058),(1.27,.022,.035)],ocean)
    for y in (.967,1.193):
        profile("Tank retaining band",x,-.199,[(y,.045,.064),(y+.004,.048,.067),(y+.020,.048,.067),(y+.024,.045,.064)],gold)
    ell("Vector jet socket",(x,.942,-.232),(.078,.079,.052),edge)
    pipe("Shoulder beacon",[(x,1.265,-.208),(x,1.284,-.202)],.016,light)
# Sleeves and trouser legs use offset tapered sections rather than capsule primitives.
for side,k in (("L",1),("R",-1)):
    def limb(name, rows, m, joint, power=1):
        loft(name,[(y,k*x,z,rx,rz) for y,x,z,rx,rz in rows],m,joint+side,n=24,power=power)
    limb("Sleeve",[(1.024,.333,.009,.060,.064),(1.061,.326,0,.073,.075),
         (1.16,.295,-.004,.078,.081),(1.23,.267,0,.092,.095),(1.27,.249,0,.085,.084)],cloth,"Arm")
    limb("Shoulder pauldron",[(1.177,.294,0,.078,.085),(1.19,.295,0,.091,.096),
         (1.25,.277,0,.099,.108),(1.282,.265,0,.089,.096),(1.299,.257,0,.074,.08),
         (1.311,.252,0,.052,.057),(1.318,.25,0,.024,.027)],shell,"Arm")
    limb("Mission sleeve band",[(1.139,.302,-.003,.080,.086),(1.143,.302,-.003,.085,.089),
        (1.168,.297,-.003,.088,.092),(1.172,.297,-.003,.082,.087)],copper if k==1 else ocean,"Arm")
    for i in range(3):
        y=1.016+i*.017
        limb("Elbow bellows",[(y,.333,.012,.070,.074),(y+.007,.333,.012,.078,.082),(y+.014,.333,.012,.070,.074)],dark,"Elbow")
    limb("Gauntlet",[(.847,.344,.047,.051,.052),(.864,.347,.042,.062,.065),
        (.962,.343,.022,.072,.078),(1.012,.334,.014,.063,.066)],shell,"Elbow",.83)
    limb("Pressure cuff",[(.824,.345,.050,.052,.056),(.831,.345,.050,.061,.062),(.857,.345,.046,.059,.060)],gold,"Elbow")
    ell("Glove",(k*.347,.784,.058),(.055,.072,.057),dark,"Elbow"+side)
    ell("Glove armour",(k*.369,.795,.057),(.041,.053,.049),cloth,"Elbow"+side)
    ell("Opposed thumb",(k*.307,.785,.090),(.023,.043,.026),dark,"Elbow"+side)
    for i in range(3):
        ell("Glove knuckle",(k*(.322+i*.018),.759,.106),(.010,.015,.008),cloth,"Elbow"+side)
    if k==1:
        # The working hand carries a brass-caged stellar navigation lamp.
        bone="ElbowL"
        pipe("Lamp handle",[(.346,.779,.070),(.346,.779,.157)],.014,gold,bone)
        ell("Lamp foot",(.346,.779,.153),(.037,.038,.014),ocean,bone)
        x,y,z=.346,.779,.212
        for axis in (0,1):
            pts=[]
            for i in range(48):
                a=TAU*i/48
                cross=.061*math.sin(a)
                pts.append((x+(cross if axis==0 else 0),y+(cross if axis==1 else 0),z+.066*math.cos(a)))
            pipe("Orrery meridian",pts,.005,gold,bone,closed=True)
        # Six facets point out in all directions, so the jewel reads in profile too.
        verts=[(x+a*.012,y+b*.014,z+c*.014) for a in (-1,1) for b in (-1,1) for c in (-1,1)]
        faces=[]
        for ring,tip in [((0,1,3,2),(-.042,0,0)),((4,6,7,5),(.042,0,0)),
                         ((0,4,5,1),(0,-.047,0)),((2,3,7,6),(0,.047,0)),
                         ((0,2,6,4),(0,0,-.054)),((1,5,7,3),(0,0,.054))]:
            top=len(verts)
            verts.append(tuple(a+b for a,b in zip((x,y,z),tip)))
            faces.extend((ring[i],ring[(i+1)%4],top) for i in range(4))
        surface("Stellar crystal",verts,faces,light,bone,False)
    limb("Trouser",[(.441,.137,.024,.082,.082),(.474,.135,.016,.088,.085),
        (.60,.128,0,.098,.105),(.717,.124,-.003,.108,.113),(.804,.122,0,.093,.103)],cloth,"Hip",.85)
    limb("Thigh shell",[(.547,.13,.003,.096,.104),(.564,.13,.003,.102,.110),
        (.679,.125,.001,.112,.120),(.71,.125,.001,.108,.116)],shell,"Hip",.79)
    limb("Thigh webbing",[(.589,.129,.003,.107,.115),(.606,.129,.003,.109,.117)],ocean,"Hip",.76)
    for i in range(3):
        y=.416+i*.020
        limb("Knee flexion ring",[(y,.137,.023,.082,.083),(y+.008,.137,.023,.089,.091),
            (y+.016,.137,.023,.082,.084)],dark,"Knee")
    ell("Articulated knee cap",(k*.137,.448,.087),(.079,.076,.047),ocean,"Knee"+side)
    limb("Gaiter",[(.14,.142,-.003,.073,.070),(.20,.141,-.005,.080,.076),
        (.309,.138,-.007,.089,.088),(.39,.137,.004,.085,.082),(.417,.137,.013,.075,.074)],shell,"Knee",.76)
    limb("Ankle strap",[(.169,.141,-.004,.084,.079),(.194,.141,-.004,.086,.081)],copper,"Knee",.70)
    limb("Expedition boot",[(.032,.14,.047,.096,.134),(.061,.14,.046,.098,.139),
         (.102,.14,.035,.097,.133),(.137,.14,.007,.087,.103),(.178,.14,-.005,.074,.077)],dark,"Boot",.63)
    limb("Boot toe",[(.047,.14,.113,.092,.072),(.058,.14,.117,.095,.075),
        (.090,.14,.112,.092,.075),(.111,.14,.100,.078,.068),(.118,.14,.095,.061,.061)],ocean,"Boot",.64)
    limb("Lug sole",[(.012,.14,.049,.094,.139),(.022,.14,.050,.102,.145),
        (.045,.14,.050,.102,.145),(.050,.14,.05,.097,.141)],edge,"Boot",.62)

# A hanging knee and slightly forward forearms give the pilot a weightless rest pose.
scene.render.fps=24
for name,rest,amount in (("ArmL",-.26,.025),("ArmR",.04,-.031),
        ("ElbowL",-1.28,.045),("ElbowR",-.29,.049),("HipL",-.15,.04),
        ("KneeL",.36,.05),("HipR",.06,-.036),("KneeR",.13,-.038)):
    bone=rig.pose.bones[name]
    for frame,f in ((1,0),(30,1),(59,0),(88,-1),(117,0)):
        bone.rotation_mode="XYZ"
        # Blender local Y follows the vertical bone; X is the world lateral axis.
        bone.rotation_euler.x=rest+amount*f
        bone.keyframe_insert(data_path="rotation_euler",frame=frame,group=name)
rig.animation_data.action.name="Starhaven_Float"
scene.frame_end=117
scene.frame_set(1)
for side,k in (("Port",-1),("Starboard",1)):
    mount=bpy.data.objects.new("Jet"+side,None)
    scene.collection.objects.link(mount)
    mount.location=world((k*.159,.942,-.277))
    mount.empty_display_size=.025
if blend := os.getenv("PILOT_BLEND"):
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=="VIEW_3D":
                space=area.spaces.active
                space.overlay.show_overlays=False
                space.shading.color_type="MATERIAL"
                space.region_3d.view_location=(0,0,.75)
                space.region_3d.view_distance=2.75
                space.region_3d.view_rotation=Vector((-1.7,5,-.98)).to_track_quat("-Z","Y")
    bpy.ops.wm.save_as_mainfile(filepath=blend)

bpy.ops.object.select_all(action="DESELECT")
for obj in parts:
    obj.select_set(True)
bpy.context.view_layer.objects.active=parts[0]
bpy.ops.object.join()
parts[0].name="Flight suit"
asset=ROOT/"public/assets/character/astronaut.glb"
result=bpy.ops.export_scene.gltf(filepath=str(asset),
    export_format="GLB",export_yup=True,export_texcoords=False,export_cameras=False,
    export_animations=True,export_force_sampling=False,export_optimize_animation_size=True)
if "FINISHED" not in result:
    raise RuntimeError("GLB export failed")
manifest={"url":"/assets/character/astronaut.glb","title":"Aster EVA pilot",
          "height":1.7,"rotation":[0,0,0],"provisional":False,
          "sha256":hashlib.sha256(asset.read_bytes()).hexdigest()}
asset.with_name("manifest.json").write_bytes((json.dumps(manifest,indent=2)+"\n").encode())
