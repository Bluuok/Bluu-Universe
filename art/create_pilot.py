"""Build the reference-approved Starhaven EVA pilot. All dimensions are in metres; authoring coordinates are
right, up, forward. Orthographic cameras share scale, independent of the pose."""
import hashlib, json, math, os
from pathlib import Path
import bpy
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
def collection(name):
    c=bpy.data.collections.new(name)
    scene.collection.children.link(c)
    return c
head=collection("01 | Helmet and porthole")
body=collection("02 | Pressure suit")
chest=collection("03 | Chest fittings")
pack=collection("04 | Life support")
studio=collection("05 | Orthographic studio")
def W(p):
    x,h,z=p
    return (x,-z,h)
def mat(name,hexcode,r,metal=0):
    def linear(c):
        v=int(c,16)/255
        return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4
    rgb=tuple(linear(hexcode[i:i+2]) for i in (0,2,4))+(1,)
    m=bpy.data.materials.new(name)
    m.diffuse_color=rgb
    m.use_nodes=True
    bs=m.node_tree.nodes.get("Principled BSDF")
    bs.inputs["Base Color"].default_value=rgb
    bs.inputs["Roughness"].default_value=r
    bs.inputs["Metallic"].default_value=metal
    return m
shell=mat("Warm ivory PVC","f1e7d9",.37)
fabric=mat("Deep space slate","48506a",.52)
trim=mat("Brushed outlet alloy","9698a0",.36,.53)
visor=mat("Midnight optical shield","111831",.155,.18)
seal=mat("Recessed gasket","292c38",.56)
button=mat("Marigold insert","ffaf22",.33)
seam=mat("Enamel seam","bbaf9e",.55)
ta=math.tau
def mesh(name,vs,fs,m,col,smooth=True):
    g=bpy.data.meshes.new(name)
    g.from_pydata([W(p) for p in vs],[],fs);g.update()
    ob=bpy.data.objects.new(name,g);col.objects.link(ob)
    g.materials.append(m)
    for f in g.polygons:f.use_smooth=smooth
    return ob
def rings(name,rs,m,col):
    n=len(rs[0]); vs=[p for row in rs for p in row]; fs=[]
    for j in range(len(rs)-1):
        for i in range(n):
            k=(i+1)%n;a=j*n;b=a+n
            fs.append((a+i,b+i,b+k,a+k))
    fs+=[tuple(range(n)),tuple(reversed(range(len(vs)-n,len(vs))))]
    return mesh(name,vs,fs,m,col)
def signed(x,p):
    return math.copysign(abs(x)**p,x)
def loft(name,rows,m,col,power=1,n=64):
    rs=[]
    for h,x,z,rx,rz in rows:
        rs.append([(x+rx*signed(math.cos(ta*i/n),power),h,z+rz*signed(math.sin(ta*i/n),power)) for i in range(n)])
    return rings(name,rs,m,col)
def ell(name,p,r,m,col):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=28,location=W(p))
    o=bpy.context.object;o.name=name;o.scale=(r[0],r[2],r[1])
    for c in list(o.users_collection):c.objects.unlink(o)
    col.objects.link(o);o.data.materials.append(m)
    for f in o.data.polygons:f.use_smooth=True
    return o
def curved(name,points,r,m,col,closed=False):
    cu=bpy.data.curves.new(name,"CURVE");cu.dimensions="3D";cu.resolution_u=3;cu.bevel_depth=r;cu.bevel_resolution=3
    sp=cu.splines.new("POLY");sp.points.add(len(points)-1)
    for pp,p in zip(sp.points,points):pp.co=(*W(p),1)
    sp.use_cyclic_u=closed;cu.use_fill_caps=True
    o=bpy.data.objects.new(name,cu);col.objects.link(o);cu.materials.append(m)
def slab(name,p,dims,m,col,r=.006):
    bpy.ops.mesh.primitive_cube_add(size=1,location=W(p));o=bpy.context.object;o.name=name
    o.dimensions=(dims[0],dims[2],dims[1]);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    for c in list(o.users_collection):c.objects.unlink(o)
    col.objects.link(o);o.data.materials.append(m)
    b=o.modifiers.new("Moulded edges","BEVEL");b.width=r;b.segments=6
    o.modifiers.new("Face normals","WEIGHTED_NORMAL");return o
def moulded_plate(name,p,dims,m,col,r=.015):
    width,height,depth=dims
    r=min(r,width*.49,height*.49)
    coords=[]
    for sx,sy,start in [(1,1,0),(-1,1,90),(-1,-1,180),(1,-1,270)]:
        for j in range(9):
            a=math.radians(start+90*j/8)
            coords.append((sx*(width/2-r)+r*math.cos(a),sy*(height/2-r)+r*math.sin(a)))
    n=len(coords);vs=[(x,y,z) for z in (-depth/2,depth/2) for x,y in coords]
    fs=[tuple(reversed(range(n))),tuple(range(n,2*n))]
    fs.extend((i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n))
    ob=mesh(name,vs,fs,m,col,False);ob.location=W(p)
    bevel=ob.modifiers.new("Edge radius","BEVEL");bevel.width=min(depth*.28,.0028);bevel.segments=3
    ob.modifiers.new("Face normals","WEIGHTED_NORMAL")
    return ob
def discpatch(name,fn,m,col,n=112,nr=32,reverse=False):
    vs=[fn(0,0)];fs=[]
    for j in range(1,nr+1):
        for i in range(n):
            a=ta*i/n;vs.append(fn(j/nr*math.cos(a),j/nr*math.sin(a)))
            k=1+(j-1)*n+i;l=1+(j-1)*n+(i+1)%n
            f=(0,k,l) if j==1 else (k-n,k,l,l-n)
            fs.append(f[::-1] if reverse else f)
    return mesh(name,vs,fs,m,col)

# Main shell runs from 0.46 to 1.182, with a gently flattened lower collar.
hc=.821
def radii(h):
    t=max(-1,min(1,(h-hc)/.361))
    f=max(.00001,1-t*t)**(.36 if t<0 else .445)
    return (.382*f*(1+.018*t),.322*f)
def shellz(x,h,back=False):
    a,b=radii(h)
    return .003+(-1 if back else 1)*b*math.sqrt(max(.00001,1-(x/a)**2))
rs=[]
for j in range(73):
    a=-math.pi/2+.0002+(math.pi-.0004)*j/72
    h=hc+.361*math.sin(a);rx,rz=radii(h)
    rs.append([(rx*math.cos(ta*i/128),h,.003+rz*math.sin(ta*i/128)) for i in range(128)])
rings("Main helmet casting",rs,shell,head)
def window(u,v,scale=1):
    r=math.hypot(u,v)
    a=math.atan2(v,u)
    x=scale*.343*r*signed(math.cos(a),.90)
    h=.789+scale*.283*r*signed(math.sin(a),.90)
    z=shellz(x,h)+.004+.034*(1-r*r)
    return (x,h,z)
discpatch("Convex one-piece face shield",window,visor,head)
curved("Visor seat", [window(math.cos(ta*i/160),math.sin(ta*i/160)) for i in range(160)],.0029,seal,head,True)
def rear(u,v):
    x=.347*u;h=.795+.324*v
    return (x,h,shellz(x,h,True)-.0006)
curved("Rear casting seam",[rear(math.cos(ta*i/160),math.sin(ta*i/160)) for i in range(160)],.0012,seam,head,True)
# Use a surface-conforming forehead plate; the button sits on its inclined normal.
def forehead(u,v):
    r=math.hypot(u,v);a=math.atan2(v,u)
    x=.073*r*signed(math.cos(a),.52)*(1+.16*v)
    h=1.126+.033*r*signed(math.sin(a),.65)
    return (x,h,shellz(x,h)+.004)
discpatch("Brow switch mount",forehead,fabric,head,n=72,nr=9)
def forehead_button(u,v):
    x=.015*u;h=1.127+.012*v
    return (x,h,shellz(x,h)+.007+.006*(1-u*u-v*v))
discpatch("Brow button",forehead_button,button,head,n=56,nr=8)
for k in [-1,1]:
    for h0,length in [(1.129,.132),(1.105,.151)]:
        pts=[]
        for i in range(36):
            f=i/35;x=k*(.126+length*f);h=h0-.03*f-.041*f*f
            pts.append((x,h,shellz(x,h)+.0007))
        curved("Brow mould line",pts,.00165,seam,head)
    def side_bracket(u,v):
        a=math.atan2(v,u);r=math.hypot(u,v)
        z=.052*r*signed(math.cos(a),.42)
        h=.814+.164*r*signed(math.sin(a),.50)
        rx,rz=radii(h)
        x=rx*math.sqrt(1-((z-.003)/rz)**2)+.0018+.003*(1-r*r)
        return (k*x,h,z)
    discpatch("Curved comms bracket",side_bracket,fabric,head,n=72,nr=12,reverse=k==1)
    ell("Comms fairing",(k*.372,.794,0),(.049,.111,.113),shell,head)
    ell("Inset comms disc",(k*.4,.794,0),(.028,.084,.087),fabric,head)
    ell("Toggle ring",(k*.417,.794,0),(.012,.064,.066),button,head)
    ell("Comms cap",(k*.422,.794,0),(.012,.055,.056),shell,head)
# Torso, collar and pelvic shell.
torso=[(.155,0,.019,.089,.088),(.176,0,.024,.137,.101),(.218,0,.025,.181,.124),(.278,0,.024,.187,.131),
    (.36,0,.021,.167,.127),(.413,0,.018,.157,.117),(.453,0,.013,.145,.102),(.47,0,.010,.108,.086)]
loft("Suit body",torso,fabric,body,.88)
loft("Neck lock",[(.421,0,.003,.139,.112),(.427,0,.003,.153,.124),(.462,0,.003,.15,.125),(.477,0,.003,.136,.113)],seal,body)
# A radiused outline for a curved plate with the distinctive lower central tab.
def outline(corners,amount=.19,steps=7):
    a=[Vector(p) for p in corners];pts=[]
    for i,p in enumerate(a):
        prev=p.lerp(a[i-1],amount);nxt=p.lerp(a[(i+1)%len(a)],amount)
        for j in range(steps):
            t=j/steps;pts.append(prev*(1-t)**2+2*p*t*(1-t)+nxt*t*t)
        pts.append(nxt)
    return pts
def panel(name,corners,zfun,m,col):
    pts=outline(corners);cx=sum(p.x for p in pts)/len(pts);cy=sum(p.y for p in pts)/len(pts)
    vs=[(cx,cy,zfun(cx,cy)+.004)];fs=[];n=len(pts)
    for j in range(1,13):
        f=j/12
        for i,p in enumerate(pts):
            x=cx+(p.x-cx)*f;h=cy+(p.y-cy)*f
            vs.append((x,h,zfun(x,h)+.004*(1-f*f)))
            a=1+(j-1)*n+i;b=1+(j-1)*n+(i+1)%n
            fs.append((0,a,b) if j==1 else (a-n,a,b,b-n))
    ob=mesh(name,vs,fs,m,col)
    mod=ob.modifiers.new("Shell thickness","SOLIDIFY");mod.thickness=.006
    bv=ob.modifiers.new("Edge radius","BEVEL");bv.width=.002;bv.segments=3
def bibz(x,h):
    for a,b in zip(torso,torso[1:]):
        if h<=b[0]:
            t=max(0,(h-a[0])/(b[0]-a[0]))
            z,rx,rz=[a[i]+(b[i]-a[i])*t for i in (2,3,4)]
            return z+rz*max(.012,1-(abs(x)/rx)**(2/.88))**(.88/2)+.006
    return .108
panel("Chest bib with centre tab",[(-.147,.43),(-.09,.438),(.09,.438),(.147,.43),(.159,.303),(.153,.289),(.083,.272),(.065,.242),(-.065,.242),(-.083,.272),(-.153,.289),(-.159,.303)][::-1],bibz,shell,chest)
ell("Raised centre medallion",(0,.406,bibz(0,.406)+.004),(.034,.036,.012),shell,chest)
ell("Badge face",(0,.406,bibz(0,.406)+.014),(.024,.024,.006),shell,chest)
panel("Lower suit guard",[(-.068,.223),(.068,.223),(.055,.171),(0,.158),(-.055,.171)][::-1],bibz,shell,chest)
for k in [-1,1]:
    # Curved sleeves transition from the shoulder into hand-sized cuffs.
    def limb(name,rows,m,power=1):
        offset=.017 if name in ('Trouser','Ankle gasket','Enamel boot','Boot sole') else 0
        return loft(name,[(h,k*x,z+offset,rx,rz) for h,x,z,rx,rz in rows],m,body,power)
    limb("Pressure sleeve",[(.258,.251,.003,.043,.047),(.275,.247,.003,.055,.059),(.327,.221,.002,.061,.067),(.39,.181,.004,.063,.067),(.423,.169,.004,.051,.054)],fabric)
    limb("Shoulder shell",[(.383,.195,.003,.052,.070),(.39,.197,.003,.057,.074),(.415,.187,.002,.059,.071),(.448,.175,.002,.051,.059),(.466,.165,.002,.031,.037),(.471,.162,.002,.012,.016)],shell)
    pts=[]
    for i in range(64):
        a=ta*i/64
        h=.331+.010*math.cos(a)
        t=(h-.327)/(.390-.327)
        x=.221+(.181-.221)*t
        rx=.061+(.063-.061)*t
        pts.append((k*(x+rx*math.cos(a)),h,.002+.067*math.sin(a)))
    curved("Sleeve bonding",pts,.0014,seal,body,True)
    # Ellipsoidal cuffs tilt along the arm instead of cutting horizontally across it.
    cuff=loft("Padded cuff",[(h,0,0,rx,rz) for h,rx,rz in
        [(-.021,.050,.054),(-.018,.057,.060),(-.012,.060,.064),(.011,.060,.065),
         (.018,.057,.062),(.022,.052,.056)]],button,body)
    cuff.location=W((k*.255,.277,.005));cuff.rotation_euler.y=-k*.43
    hand=ell("Mitten",(k*.277,.218,.010),(.055,.070,.060),shell,body);hand.rotation_euler.y=-k*.20
    ell("Mitten thumb",(k*.248,.215,.047),(.027,.037,.021),shell,body)
    limb("Trouser",[(.090,.102,0,.070,.072),(.114,.102,0,.082,.083),(.157,.101,.001,.084,.088),(.211,.097,.002,.086,.086),(.235,.095,.005,.077,.075)],fabric,.82)
    limb("Ankle gasket",[(.082,.108,.006,.084,.088),(.091,.108,.004,.088,.092),(.134,.105,.001,.084,.088)],fabric,.8)
    bootrows=[(.027,.115,.028,.093,.108),(.038,.115,.028,.097,.112),(.071,.114,.023,.094,.106),
              (.103,.111,.016,.081,.091),(.118,.109,.012,.057,.066),(.121,.108,.011,.025,.030)]
    limb("Enamel boot",bootrows,fabric,.77)
    vs=[];fs=[]
    for j,(h,x,z,rx,rz) in enumerate(bootrows):
        stop=.24+j*.09
        for i in range(41):
            a=-stop+(math.pi+2*stop)*i/40
            vs.append((k*x+(rx+.0011)*signed(math.cos(a),.77),h+.0008,z+.017+(rz+.0011)*signed(math.sin(a),.77)))
            if j and i:
                n=j*41+i
                fs.append((n-42,n-1,n,n-41))
    mesh("Boot toe guard",vs,fs,shell,body)
    limb("Boot sole",[(.001,.116,.028,.085,.100),(.004,.116,.028,.095,.109),(.021,.116,.028,.099,.113),(.032,.116,.028,.097,.111),(.036,.116,.028,.091,.105)],fabric,.68)
    # Two raised circular controls and one horizontal key, repeated on each panel.
    x=k*.095
    ang=k*.47
    plate=moulded_plate("Control island",(x,.342,bibz(x,.342)+.006),(.085,.092,.020),shell,chest,.015)
    plate.rotation_euler.z=ang
    for dx in (-.016,.016):
        z=bibz(x,.342)+.021-dx*math.sin(ang)
        ell("Round control",(x+dx*math.cos(ang),.362,z),(.0125,.013,.009),button,chest)
    key=moulded_plate("Oblong control",(x,.326,bibz(x,.342)+.022),(.060,.024,.013),button,chest,.012)
    key.rotation_euler.z=ang
# Service pack with downward facing outlet bells.
slab("Life support housing",(0,.342,-.111),(.263,.241,.091),fabric,pack,.039)
moulded_plate("Service hatch",(0,.391,-.157),(.203,.090,.010),shell,pack,.028)
ell("Hatch latch",(0,.405,-.166),(.017,.017,.008),button,pack)
for k in [-1,1]:
    xx=k*.061;zz=-.125
    loft("Thrust bell",[(.193,xx,zz,.033,.033),(.197,xx,zz,.034,.034),(.222,xx,zz,.025,.025),(.23,xx,zz,.026,.026)],fabric,pack)
    loft("Outlet ring",[(.187,xx,zz,.032,.032),(.188,xx,zz,.035,.035),(.195,xx,zz,.035,.035),(.197,xx,zz,.033,.033)],trim,pack)
    ell("Outlet bore",(xx,.1865,zz),(.026,.0018,.026),seal,pack)
    for dx in (-.011,0,.011):
        length=math.sqrt(.021**2-dx**2)
        curved("Outlet grille",[(xx+dx,.1845,zz-length),(xx+dx,.1845,zz+length)],.00125,trim,pack)
# Bind rigid moulded assemblies at their actual pivots. The editable source keeps
# the assemblies separate; the GLB batches them by material for flight.
parts=[ob for c in (head,body,chest,pack) for ob in c.objects]
arm=bpy.data.armatures.new("EVA articulation")
rig=bpy.data.objects.new("PilotRig",arm)
scene.collection.objects.link(rig)
bpy.ops.object.select_all(action="DESELECT")
bpy.context.view_layer.objects.active=rig
rig.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
joints={"Suit":((0,.22,.015),None),"Helmet":((0,.462,.003),"Suit")}
for side,k in (("L",1),("R",-1)):
    for name,p,parent in (("Arm",(.166,.428,.004),"Suit"),("Elbow",(.233,.310,.004),"Arm"),
                          ("Hip",(.099,.209,.021),"Suit"),("Knee",(.105,.128,.021),"Hip"),
                          ("Boot",(.109,.089,.026),"Knee")):
        joints[name+side]=((k*p[0],p[1],p[2]),parent if parent=="Suit" else parent+side)
for name,(p,parent) in joints.items():
    bone=arm.edit_bones.new(name);bone.head=W(p)
    bone.tail=bone.head+Vector((0,0,.045))
    if parent:bone.parent=arm.edit_bones[parent]
bpy.ops.object.mode_set(mode="OBJECT")
bpy.context.view_layer.update()
for ob in parts:
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active=ob;ob.select_set(True)
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    group="Helmet" if ob in head.objects[:] else "Suit"
    if ob in body.objects[:]:
        stem=ob.name.split(".")[0]
        limb={"Pressure sleeve":"Arm","Sleeve bonding":"Arm","Shoulder shell":"Arm",
              "Padded cuff":"Elbow","Mitten":"Elbow","Mitten thumb":"Elbow",
              "Trouser":"Hip","Ankle gasket":"Knee","Enamel boot":"Boot",
              "Boot sole":"Boot","Boot toe guard":"Boot"}.get(stem)
        if limb:
            center=sum(v.co.x for v in ob.data.vertices)/len(ob.data.vertices)
            group=limb+("R" if center<0 else "L")
    vg=ob.vertex_groups.new(name=group);vg.add(list(range(len(ob.data.vertices))),1,"REPLACE")
    ob.parent=rig
    mod=ob.modifiers.new("Flight joints","ARMATURE");mod.object=rig
for name,amt in (("ArmL",.03),("ArmR",-.025),("ElbowL",-.065),("ElbowR",-.052),
                 ("HipL",.045),("HipR",-.045),("KneeL",.058),("KneeR",-.05)):
    bone=rig.pose.bones[name];bone.rotation_mode="XYZ"
    for frame,factor in ((1,0),(30,1),(59,0),(88,-1),(117,0)):
        bone.rotation_euler.x=amt*factor
        bone.keyframe_insert(data_path="rotation_euler",frame=frame,group=name)
rig.animation_data.action.name="Starhaven_Float"
scene.render.fps=24;scene.frame_end=117;scene.frame_set(1)
mounts=[]
for k,name in [(-1,"JetPort"),(1,"JetStarboard")]:
    ob=bpy.data.objects.new(name,None);scene.collection.objects.link(ob)
    ob.location=W((k*.061,.1865,-.125));ob.rotation_euler.x=-math.pi/2
    ob.empty_display_size=.015;mounts.append(ob)

# Render a single editable model from fixed cameras, including alpha for silhouette checks.
def aim(ob,t):
    ob.rotation_euler=(Vector(W(t))-ob.location).to_track_quat('-Z','Y').to_euler()
def lamp(name,p,power,size,sy):
    data=bpy.data.lights.new(name,"AREA");data.energy=power;data.shape='RECTANGLE';data.size=size;data.size_y=sy
    ob=bpy.data.objects.new(name,data);studio.objects.link(ob);ob.location=W(p);aim(ob,(0,.65,0))
    if name!="Large softbox":ob.visible_glossy=False
lamp("Large softbox",(-.2,2.6,1.45),155,2.7,.52)
lamp("Broad fill",(1.7,1.4,.6),55,1.5,1.4)
lamp("Rim",(0,1.9,-1.5),90,1.3,1.1)
scene.world=bpy.data.worlds.new("Neutral studio");scene.world.use_nodes=True
scene.world.node_tree.nodes["Background"].inputs[0].default_value=(.65,.65,.65,1)
scene.world.node_tree.nodes["Background"].inputs[1].default_value=.55
views={"front":(0,.591,3),"right":(3,.591,0),"back":(0,.591,-3),"three-quarter":(2.12,.591,2.12),"top":(0,4,0)}
for name,p in views.items():
    data=bpy.data.cameras.new(name);data.type="ORTHO";data.ortho_scale=1.254;ob=bpy.data.objects.new(name,data);studio.objects.link(ob);ob.location=W(p)
    aim(ob,(0,.591,0))
    if name=="top":ob.rotation_euler=(0,0,math.pi)
scene.camera=bpy.data.objects["front"]
scene.render.engine="CYCLES";scene.cycles.samples=12;scene.cycles.use_denoising=True
scene.render.resolution_x=scene.render.resolution_y=1000;scene.render.resolution_percentage=100
scene.render.film_transparent=True
scene.render.image_settings.color_mode="RGBA"
for area in bpy.context.screen.areas:
    if area.type=="VIEW_3D":
        space=area.spaces.active;space.overlay.show_overlays=False;space.shading.color_type="MATERIAL"
        space.region_3d.view_rotation=bpy.data.objects["three-quarter"].rotation_euler.to_quaternion()
        space.region_3d.view_location=W((0,.60,0));space.region_3d.view_distance=2.35
bpy.ops.object.select_all(action="DESELECT")
bpy.context.preferences.filepaths.save_version=0
if blend:=os.environ.get("PILOT_BLEND"):
    bpy.ops.wm.save_as_mainfile(filepath=blend)
# Apply mesh simplification on the export copy, before joining the rigid parts.
for ob in parts:
    if len(ob.data.polygons)>1000:
        bpy.context.view_layer.objects.active=ob
        dec=ob.modifiers.new("Runtime mesh","DECIMATE");dec.ratio=.48
        bpy.ops.object.modifier_move_to_index(modifier=dec.name,index=0)
        bpy.ops.object.modifier_apply(modifier=dec.name)
bpy.ops.object.select_all(action="DESELECT")
for ob in parts:ob.select_set(True)
bpy.context.view_layer.objects.active=parts[0]
bpy.ops.object.join()
rig.select_set(True)
for ob in mounts:ob.select_set(True)
asset=Path(__file__).resolve().parents[1]/"public/assets/character/astronaut.glb"
result=bpy.ops.export_scene.gltf(filepath=str(asset),export_format="GLB",use_selection=True,
    export_yup=True,export_texcoords=False,export_cameras=False,export_animations=True,
    export_force_sampling=False,export_optimize_animation_size=True)
if "FINISHED" not in result:raise RuntimeError("Pilot GLB export failed")
manifest={"url":"/assets/character/astronaut.glb","title":"Starhaven EVA pilot",
          "height":1.7,"rotation":[0,0,0],"provisional":False,
          "sha256":hashlib.sha256(asset.read_bytes()).hexdigest()}
asset.with_name("manifest.json").write_bytes((json.dumps(manifest,indent=2)+"\n").encode())
