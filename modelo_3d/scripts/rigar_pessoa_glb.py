"""A person made by an image-to-3D tool (Tripo: one textured mesh, no skeleton, standing with the arms down) turned into
a figure of the game: the skeleton of pit-crew.js people (Quadril, Tronco, Cabeca, arms and legs per side; with --rig
the fingers too), fewer triangles with the texture baked anew onto them, facing +x at the game's height.

Usage, from the project root:
 blender --background --factory-startup --python-exit-code 2 --python modelo_3d/scripts/rigar_pessoa_glb.py -- \
  geracoes_piloto/v01_omp_oli/Stevan.glb pista_interlagos/teste/assets/piloto/stevan_v1.glb \
  [--rig geracoes_piloto/v01_omp_oli/stevan_fbx_dedos/Stevan_Dedos.fbx] [--altura 1.75] [--triangulos 14000]
  [--maos .45] [--cabeca .35] [--face 1] [--textura 2048] [--rosto 4] [--angulo 78] [--juntas juntas.json] [--previas pasta]
 (stevan_v1.glb, 2026-11-08: with --rig ... --triangulos 19000 --cabeca .3 --face 1.)

- --rig: the same figure rigged by AccuRIG (ActorCore, exported as FBX in its own pose: its CC_Base skeleton has the
  fingers). Its joints and its weights (moved onto the light mesh, nearest face) replace the ones found here; its bones
  are merged into the game's (spine and clavicles into Tronco, neck to the head, twist bones into their limb, foot and
  toes into the shin) and each hand keeps three bones per finger (Polegar, Indicador, Medio, Anelar, Minimo 1-3; joint
  4 is the tip), posed by person-model.js (the selfie's V). Without it, Blender's bone heat and no fingers.

- Fewer triangles, each part on its own: the hands keep --maos of theirs (fingers that bend), the face --face (with
  --rig: eyes that shut, lips that smile; the lids are split once more), the rest of the head --cabeca, the rest of the
  body what the budget leaves.
- Texture: Blender's decimation drags the image's seams (the logos came out torn), so the light mesh gets its own UV
  layout (smart project, --angulo) and its colours are baked from the full one (Cycles, the albedo only, rays from a
  cage); where the light mesh is still the full one (the face) they are copied exactly through the full mesh's own
  mapping (the eyes' slits fooled the rays), and the islands' margins are made again from that. --rosto: how much
  more texture the face gets than the rest for its size (the rest of the head half that).
- With --rig, the face gets two shapes (morph targets): Piscar (the painted eyes shut, found by their whites) and
  Sorriso (a closed-mouth smile), and a dark shell behind each eye (Tripo leaves slits round them); --previas renders
  the shapes up close.
- Joints without --rig: heights by the body's proportions (the arms may touch the sides, the legs each other), the side and depth of
  each from cuts across the mesh where the limb stands apart; the fingertips, where the hands part from the legs.
  --juntas takes a JSON {name: [x, y, z]} in the game's frame (metres, y up, x forward, +z the figure's right) that
  replaces any of them. The GLB carries them in the scene's extras ("juntas"): person-model.js binds the mesh to a
  person's own bones at those points, so the bones' rest frames in the file do not matter, only names and weights.
- --previas writes front, side and back renders with the joints marked (see-through), and the baked texture.
"""
import bpy,bmesh,sys,json,math
import numpy as np
from mathutils import Vector,Matrix
from pathlib import Path

args=sys.argv[sys.argv.index('--')+1:]
VALUED={'--rig','--maos','--cabeca','--angulo','--altura','--triangulos','--textura','--rosto','--juntas','--previas'}
paths=[a for i,a in enumerate(args) if not a.startswith('--') and (i==0 or args[i-1] not in VALUED)]
def option(name,default,kind=str):
 return kind(args[args.index(name)+1]) if name in args else default
SOURCE,OUTPUT=Path(paths[0]).resolve(),Path(paths[1]).resolve()
HEIGHT=option('--altura',1.75,float);TRIANGLES=option('--triangulos',14000,int);TEXTURE=option('--textura',2048,int)
FACE=option('--rosto',4.0,float);RIG=option('--rig',None);JOINTS_FILE=option('--juntas',None);PREVIEWS=option('--previas',None)
ANGLE=option('--angulo',78,float)
SIDES={-1:'_-1',1:'_1'}

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(SOURCE),merge_vertices=True)
meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
assert len(meshes)==1,f'expected one mesh, found {len(meshes)}'
high=meshes[0]
for o in list(bpy.context.scene.objects):
 if o is not high:bpy.data.objects.remove(o)
high.parent=None

# Facing +x (glTF's front is +z, Blender's -y), feet on the ground, the game's height. Blender (x, y, z) = game
# (x, -z, y): the figure's right (+z in the game) is -y here.
def normalising(points):
 """The move that stands these points (Blender world, the front -y) facing +x, feet on the ground, HEIGHT tall."""
 k=HEIGHT/(points[:,2].max()-points[:,2].min())
 return Matrix.Rotation(math.pi/2,4,'Z')@Matrix.Diagonal((k,k,k,1))@Matrix.Translation((-(points[:,0].min()+points[:,0].max())/2,-(points[:,1].min()+points[:,1].max())/2,-points[:,2].min()))
def coords(mesh):
 v=np.empty(len(mesh.vertices)*3);mesh.vertices.foreach_get('co',v);return v.reshape(-1,3)
high.data.transform(high.matrix_world);high.matrix_world=Matrix()
high.data.transform(normalising(coords(high.data)));high.data.update()
H=HEIGHT
def to_game(v):return [round(v.x,4),round(v.z,4),round(-v.y,4)]
def from_game(g):return Vector((g[0],-g[2],g[1]))
FINGERS={'Thumb':'Polegar','Index':'Indicador','Mid':'Medio','Ring':'Anelar','Pinky':'Minimo'}
CC_SIDES={'L_':'_-1','R_':'_1'}
def game_groups(name):
 """The game's bones (with shares) for an AccuRIG bone's weights; None: unknown."""
 n=name.replace('CC_Base_','')
 for pre,side in CC_SIDES.items():
  if not n.startswith(pre):continue
  n=n[len(pre):]
  for en,pt in FINGERS.items():
   if n.startswith(en) and n[len(en):].isdigit():return [(pt+n[len(en):]+side,1)]
  if n.startswith(('Upperarm','Shoulder')):return [('Membro_braco'+side,1)]
  if n.startswith('Elbow'):return [('Membro_braco'+side,.5),('Antebraco'+side,.5)]
  if n.startswith('Forearm'):return [('Antebraco'+side,1)]
  if n=='Hand':return [('Mao'+side,1)]
  if n.startswith('Thigh'):return [('Membro_perna'+side,1)]
  if n.startswith('Knee'):return [('Membro_perna'+side,.5),('Canela'+side,.5)]
  if n.startswith(('Calf','Foot')) or 'Toe' in n:return [('Canela'+side,1)]
  if n.startswith(('Clavicle','Breast','Ribs')):return [('Tronco',1)]
  if n.startswith('Eye'):return [('Cabeca',1)]
  return None
 if n in ('Hip','Pelvis'):return [('Quadril',1)]
 if n in ('Waist','Spine01','Spine02','NeckTwist01'):return [('Tronco',1)]
 if n in ('NeckTwist02','Head','FacialBone','JawRoot','UpperJaw','Teeth01','Teeth02') or n.startswith('Tongue'):return [('Cabeca',1)]
 return None

# ---- The AccuRIG figure: its mesh at rest (the weights' source) and its joints, moved as the GLB was ----
rigged=None
if RIG:
 before=set(bpy.context.scene.objects)
 bpy.ops.import_scene.fbx(filepath=str(Path(RIG).resolve()))
 new=[o for o in bpy.context.scene.objects if o not in before]
 armature=next(o for o in new if o.type=='ARMATURE');rigged=next(o for o in new if o.type=='MESH' and o.vertex_groups)
 armature.data.pose_position='REST';bpy.context.view_layer.update()
 heads={b.name.replace('CC_Base_',''):armature.matrix_world@b.head_local for b in armature.data.bones}
 tails={b.name.replace('CC_Base_',''):armature.matrix_world@b.tail_local for b in armature.data.bones}
 world=rigged.matrix_world.copy()
 for m in list(rigged.modifiers):rigged.modifiers.remove(m)
 rigged.parent=None;rigged.data.transform(world,shape_keys=True);rigged.matrix_world=Matrix()
 move=normalising(coords(rigged.data));rigged.data.transform(move,shape_keys=True);rigged.data.update()
 heads={n:move@p for n,p in heads.items()};tails={n:move@p for n,p in tails.items()}
 for o in new:
  if o is not rigged:bpy.data.objects.remove(o)
 # How well it lies on the GLB (the same Tripo figure: within millimetres).
 from mathutils.bvhtree import BVHTree
 tree=BVHTree.FromObject(high,bpy.context.evaluated_depsgraph_get());gaps=[tree.find_nearest(Vector(p))[3] for p in coords(rigged.data)[::7]]
 print('RIG_SOBRE_GLB media %.4f max %.4f'%(sum(gaps)/len(gaps),max(gaps)))

# ---- Joints ----
# A cut at height z: where the plane meets the surface, split into pieces along y (Blender's y, the figure's left).
me=high.data;me.calc_loop_triangles()
co=np.empty(len(me.vertices)*3);me.vertices.foreach_get('co',co);co=co.reshape(-1,3)
tri=np.empty(len(me.loop_triangles)*3,dtype=np.int64);me.loop_triangles.foreach_get('vertices',tri);T=co[tri.reshape(-1,3)]
def pieces(z,keep=None):
 d=T[:,:,2]-z;up=d>=0;m=~(up.all(1)|(~up).all(1));t,dd,u=T[m],d[m],up[m]
 Q=np.full((len(t),3,3),np.nan)
 for e,(a,b) in enumerate(((0,1),(1,2),(2,0))):
  x=u[:,a]!=u[:,b];f=dd[:,a]/np.where(x,dd[:,a]-dd[:,b],1)
  Q[x,e]=(t[:,a]+(t[:,b]-t[:,a])*f[:,None])[x]
 if not len(Q):return []
 y0=np.nanmin(Q[:,:,1],1);y1=np.nanmax(Q[:,:,1],1)
 if keep is not None:k=keep(y0,y1);Q,y0,y1=Q[k],y0[k],y1[k]
 out=[]
 for i in np.argsort(y0):
  if out and y0[i]<=out[-1]['y1']+.003:out[-1]['y1']=max(out[-1]['y1'],y1[i]);out[-1]['i'].append(i)
  else:out.append({'y0':y0[i],'y1':y1[i],'i':[i]})
 for r in out:
  q=Q[r['i']].reshape(-1,3);q=q[~np.isnan(q[:,0])];r['n']=len(q);r['q']=q
  r['c']=Vector(((q[:,0].min()+q[:,0].max())/2,(q[:,1].min()+q[:,1].max())/2,z))
 return [r for r in out if r['n']>=3]
steps=lambda a,b,dz=.005:[i*dz for i in range(int(a/dz),int(b/dz))]
# Fingertips: the lowest cut with a hand apart on each side of the legs.
fingertip=next(z for z in steps(.25*H,.6*H) if len(pieces(z))>=3)
# Neck: the narrowest cut between the shoulders and the head.
def width(z):
 p=pieces(z);return max(r['y1'] for r in p)-min(r['y0'] for r in p)
neck=min(steps(.8*H,.9*H,.004),key=width)
print('PONTA_DEDOS',round(fingertip,3),'PESCOCO',round(neck,3))
def arm_at(z,side):
 p=pieces(z);assert len(p)>=3,f'no arm apart at {z:.3f}'
 return (p[-1] if side<0 else p[0])['c']
def leg_at(z,side):
 near=lambda y0,y1:(np.abs(y0)<.2*H/1.75)&(np.abs(y1)<.2*H/1.75)
 p=[r for r in pieces(z,near) if (r['c'].y>0)==(side<0)]
 return min(p,key=lambda r:abs(r['c'].y))['c']
J={}
def joints_from_rig():
 for pre,s in CC_SIDES.items():
  J['ombro'+s]=heads[pre+'Upperarm'];J['cotovelo'+s]=heads[pre+'Forearm'];J['punho'+s]=heads[pre+'Hand'];J['mao'+s]=heads[pre+'Mid1']
  J['quadril'+s]=heads[pre+'Thigh'];J['joelho'+s]=heads[pre+'Calf'];J['tornozelo'+s]=heads[pre+'Foot']
  J['pe'+s]=heads.get(pre+'ToeBase',tails[pre+'Foot'])
  for en,pt in FINGERS.items():
   for k in (1,2,3):J[pt+str(k)+s]=heads[pre+en+str(k)]
   J[pt+'4'+s]=tails[pre+en+'3']
 hip=(J['quadril_-1'].z+J['quadril_1'].z)/2;J['quadris']=Vector((0,0,hip))
 J['pescoco']=heads['Head'].copy();J['topo']=Vector((heads['Head'].x,0,H))
 # The eyeballs' centres and the upper teeth (the face's shapes: piscar, sorriso).
 for pre,s in CC_SIDES.items():
  if pre+'Eye' in heads:J['olho'+s]=heads[pre+'Eye']
 if 'Teeth01' in heads:J['boca']=heads['Teeth01']
# Heights by proportion (the game's own figure: shoulders 1.40, hips .93, knees .50 for 1.75 m).
if not RIG:
 hip=.53*H;shoulder=.80*H;wrist=fingertip+.085*H;elbow=shoulder-(shoulder-wrist)*.54;knee=.285*H;ankle=.045*H
 deltoid=.05*H/1.75
 for side in (-1,1):
  s=SIDES[side]
  # The shoulder joint: inside the outer face of the shoulder by the upper arm's thickness.
  cut=pieces(shoulder);q=np.concatenate([r['q'] for r in cut]);edge=q[:,1].max() if side<0 else q[:,1].min()
  outer=q[np.abs(q[:,1]-edge)<.06];J['ombro'+s]=Vector(((outer[:,0].min()+outer[:,0].max())/2,edge+side*deltoid,shoulder))
  J['cotovelo'+s]=arm_at(elbow,side);J['punho'+s]=arm_at(wrist,side);J['mao'+s]=arm_at(fingertip+.03*H,side)
  t=leg_at(.38*H,side);J['quadril'+s]=Vector((t.x,t.y*.92,hip))
  J['joelho'+s]=leg_at(knee,side);c=leg_at(ankle+.03*H,side);J['tornozelo'+s]=Vector((c.x,c.y,ankle))
  toe=co[(co[:,2]<.06*H)&((co[:,1]>0)==(side<0))]
  J['pe'+s]=Vector((toe[:,0].max()-.03,c.y,.03))
 J['quadris']=Vector((0,0,hip))
 n=pieces(neck);nx=sum(r['c'].x for r in n)/len(n)
 J['pescoco']=Vector((nx,0,neck+.01));J['topo']=Vector((nx,0,H))
else:joints_from_rig()
if JOINTS_FILE:
 for name,g in json.loads(Path(JOINTS_FILE).read_text(encoding='utf-8')).items():J[name]=from_game(g)
for name in sorted(J):print('JUNTA',name,to_game(J[name]))

# ---- The light mesh, with its own UV layout ----
body=high.copy();body.data=high.data.copy();body.name='Corpo';body.data.name='Corpo';bpy.context.scene.collection.objects.link(body)
for o in bpy.context.scene.objects:o.select_set(False)
bpy.context.view_layer.objects.active=body;body.select_set(True)
faces=len(body.data.polygons)
# Each part decimated on its own: the hands keep --maos of their triangles (fingers that bend), the face --face (with
# the eyes found: lids and lips that move), the rest of the head --cabeca, the rest whatever is left of the budget.
KEEP={'maos':option('--maos',.45,float),'cabeca':option('--cabeca',.35,float),'rosto':option('--face',1,float)}
hands=[(J['punho'+s]+J['mao'+s])/2 for s in SIDES.values()];reach=.13*H/1.75;U=H/1.75
eyes=(J['olho_-1']+J['olho_1'])/2 if 'olho_1' in J else None
def region(c):
 if min((c-h).length for h in hands)<reach:return 'maos'
 if eyes is not None and c.x>eyes.x-.06*U and abs(c.y-eyes.y)<.075*U and eyes.z-.12*U<c.z<eyes.z+.05*U:return 'rosto'
 return 'cabeca' if c.z>J['pescoco'].z-.04*H/1.75 else 'resto'
def hand_vertices(o):return sum(1 for vert in o.data.vertices if min((vert.co-h).length for h in hands)<reach)
counts={}
for f in body.data.polygons:r=region(f.center);counts[r]=counts.get(r,0)+1
ratios={r:KEEP.get(r,0) for r in counts}
ratios['resto']=max(.08,(TRIANGLES-sum(counts.get(r,0)*k for r,k in KEEP.items()))/counts['resto'])
if faces>TRIANGLES:
 bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_mode(type='FACE')
 for part in ('resto','maos','cabeca','rosto'):
  em=bmesh.from_edit_mesh(body.data)
  for e in (*em.verts,*em.edges):e.select=False
  for f in em.faces:f.select=False
  for f in em.faces:
   if region(f.calc_center_median())==part:f.select_set(True)
  em.select_flush_mode();bmesh.update_edit_mesh(body.data)
  bpy.ops.mesh.decimate(ratio=min(1,ratios[part]))
 bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.quads_convert_to_tris()
 bpy.ops.object.mode_set(mode='OBJECT')
print('PARTES',counts,{r:round(k,3) for r,k in ratios.items()})
print('TRIANGULOS',faces,'->',len(body.data.polygons),'VERTICES_MAOS',hand_vertices(body))
if body.data.has_custom_normals:bpy.ops.mesh.customdata_custom_splitnormals_clear()
bpy.ops.object.shade_smooth()
while body.data.uv_layers:body.data.uv_layers.remove(body.data.uv_layers[0])
body.data.uv_layers.new(name='UVMap')
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(ANGLE),island_margin=.002,area_weight=0,scale_to_bounds=False)
bpy.ops.object.mode_set(mode='OBJECT')
# Islands (faces joined across edges whose UVs agree); the head's grow by FACE in area.
bm=bmesh.new();bm.from_mesh(body.data);uv=bm.loops.layers.uv.active;bm.faces.ensure_lookup_table()
parent=list(range(len(bm.faces)))
def root(i):
 while parent[i]!=i:parent[i]=parent[parent[i]];i=parent[i]
 return i
def at(face,vert):return next(l[uv].uv for l in face.loops if l.vert==vert)
for e in bm.edges:
 if len(e.link_faces)!=2:continue
 f,g=e.link_faces
 if all((at(f,vv)-at(g,vv)).length<1e-6 for vv in e.verts):parent[root(f.index)]=root(g.index)
islands={}
for f in bm.faces:islands.setdefault(root(f.index),[]).append(f)
# (The face's islands grow by --rosto in area, the rest of the head's, the hair, by half of that.)
grown=0
for members in islands.values():
 c3=sum((f.calc_center_median() for f in members),Vector())/len(members)
 if c3.z<J['pescoco'].z-.03:continue
 grow=math.sqrt(FACE if region(c3)=='rosto' else max(1,FACE/2))
 loops=[l for f in members for l in f.loops];c=sum((l[uv].uv for l in loops),Vector((0,0)))/len(loops)
 for l in loops:l[uv].uv=c+(l[uv].uv-c)*grow
 grown+=1
bm.to_mesh(body.data);bm.free()
print('ILHAS',len(islands),'CABECA',grown)
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.pack_islands(rotate=True,margin=.003)
bpy.ops.object.mode_set(mode='OBJECT')

# ---- Colours baked from the full mesh ----
image=bpy.data.images.new('Pele_'+OUTPUT.stem,TEXTURE,TEXTURE,alpha=False)
mat=bpy.data.materials.new(OUTPUT.stem);mat.use_nodes=True;nodes=mat.node_tree.nodes
bsdf=nodes['Principled BSDF'];bsdf.inputs['Roughness'].default_value=.85;bsdf.inputs['Metallic'].default_value=0
tex=nodes.new('ShaderNodeTexImage');tex.image=image;mat.node_tree.links.new(tex.outputs['Color'],bsdf.inputs['Base Color'])
nodes.active=tex;mat.use_backface_culling=True
body.data.materials.clear();body.data.materials.append(mat)
sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.device='CPU';sc.cycles.samples=4
for o in sc.objects:o.select_set(False)
high.select_set(True);body.select_set(True);bpy.context.view_layer.objects.active=body
# The rays start from a cage: 12 mm out over the body and hair (decimated hard, the full surface can lie that far off),
# 1.5 mm over the face (kept nearly whole): from 12 mm out, rays into the eye's slit took the lids' colours, the white
# of the eye smeared on the lid rims and the lash line came out jagged (user, 11-08: "linhas de luz" round the eyes).
# A wider margin (24 px) keeps the small islands' borders clean down to small mipmaps.
cage=body.copy();cage.data=body.data.copy();cage.name='Gaiola_bake';sc.collection.objects.link(cage)
for vert in cage.data.vertices:vert.co+=vert.normal*(.0015*U if region(vert.co)=='rosto' else .012)
for o in sc.objects:o.select_set(False)
high.select_set(True);body.select_set(True);bpy.context.view_layer.objects.active=body
bpy.ops.object.bake(type='DIFFUSE',pass_filter={'COLOR'},use_selected_to_active=True,use_cage=True,cage_object=cage.name,max_ray_distance=.05,margin=24)
bpy.data.objects.remove(cage)
# Where the light mesh is still the full one (the face, kept whole), its colours are copied texel by texel through the
# full mesh's own mapping, not cast: Tripo's eyes are pieces in slits, and rays (from any cage) took the wrong piece's
# colours there (the lid rims smeared white, the eyes blurred green).
def exact_face_copy():
 from mathutils import kdtree
 src_img=next((n.image for m in high.data.materials for n in m.node_tree.nodes if n.type=='TEX_IMAGE' and n.image),None)
 if src_img is None:return 0
 SW,SH=src_img.size;src=np.empty(SW*SH*4,np.float32);src_img.pixels.foreach_get(src);src=src.reshape(SH,SW,4)
 DW,DH=image.size;dst=np.empty(DW*DH*4,np.float32);image.pixels.foreach_get(dst);dst=dst.reshape(DH,DW,4)
 hm=high.data;kd=kdtree.KDTree(len(hm.vertices))
 for v in hm.vertices:kd.insert(v.co,v.index)
 kd.balance();huv=hm.uv_layers.active.data;touching={}
 for f in hm.polygons:
  for vi in f.vertices:touching.setdefault(vi,[]).append(f)
 # (Pieces meet at coincident vertices, the eyes' among them: any of the vertices at a corner's place will do.)
 lm=body.data;luv=lm.uv_layers.active.data;done=0;texels=0;missed=0
 for f in lm.polygons:
  if len(f.vertices)!=3 or region(f.center)!='rosto':continue
  places=[{i for co,i,d in kd.find_range(lm.vertices[vi].co,1e-6)} for vi in f.vertices]
  hf=next((h for i in places[0] for h in touching.get(i,()) if len(h.vertices)==3 and all(any(w in pl for w in h.vertices) for pl in places)),None)
  if hf is None:missed+=1;continue
  ids=[next(w for w in hf.vertices if w in pl) for pl in places]
  old={hm.loops[li].vertex_index:huv[li].uv for li in hf.loop_indices}
  A=np.array([old[i][:] for i in ids])*[SW,SH];a=np.array([luv[li].uv[:] for li in f.loop_indices])*[DW,DH]
  x0,y0=np.floor(a.min(0)-1).astype(int);x1,y1=np.ceil(a.max(0)+1).astype(int)
  xs,ys=np.meshgrid(np.arange(max(0,x0),min(DW,x1+1))+.5,np.arange(max(0,y0),min(DH,y1+1))+.5)
  T=np.array([[a[0,0]-a[2,0],a[1,0]-a[2,0]],[a[0,1]-a[2,1],a[1,1]-a[2,1]]])
  if abs(np.linalg.det(T))<1e-9:continue
  l12=np.linalg.solve(T,np.stack([xs.ravel()-a[2,0],ys.ravel()-a[2,1]]));l3=1-l12.sum(0);L=np.vstack([l12,l3])
  inside=(L>=-.08).all(0)
  if not inside.any():continue
  S=(L[:,inside].T@A)-.5;sx=np.clip(S[:,0],0,SW-1.001);sy=np.clip(S[:,1],0,SH-1.001);ix=sx.astype(int);iy=sy.astype(int);fx=(sx-ix)[:,None];fy=(sy-iy)[:,None]
  col=src[iy,ix]*(1-fx)*(1-fy)+src[iy,ix+1]*fx*(1-fy)+src[iy+1,ix]*(1-fx)*fy+src[iy+1,ix+1]*fx*fy
  tx=(xs.ravel()[inside]-.5).astype(int);ty=(ys.ravel()[inside]-.5).astype(int);dst[ty,tx,:3]=col[:,:3];dst[ty,tx,3]=1
  done+=1;texels+=int(inside.sum())
 # The margins round every island made again from what they hold now: the bake had dilated its own wrong eye colours
 # round the face's islands, and the GPU's smaller mipmaps mixed them in (the eyes came out tinted green).
 covered=np.zeros((DH,DW),bool)
 for f in lm.polygons:
  a=np.array([luv[li].uv[:] for li in f.loop_indices])*[DW,DH]
  if len(a)!=3:continue
  x0,y0=np.floor(a.min(0)).astype(int);x1,y1=np.ceil(a.max(0)).astype(int)
  xs,ys=np.meshgrid(np.arange(max(0,x0),min(DW,x1+1))+.5,np.arange(max(0,y0),min(DH,y1+1))+.5)
  T=np.array([[a[0,0]-a[2,0],a[1,0]-a[2,0]],[a[0,1]-a[2,1],a[1,1]-a[2,1]]])
  if abs(np.linalg.det(T))<1e-9:continue
  l12=np.linalg.solve(T,np.stack([xs.ravel()-a[2,0],ys.ravel()-a[2,1]]));L=np.vstack([l12,1-l12.sum(0)])
  k=(L>=-.02).all(0);covered[(ys.ravel()[k]-.5).astype(int),(xs.ravel()[k]-.5).astype(int)]=True
 filled=covered.copy();col=dst[:,:,:3]
 for it in range(24):
  grow_=np.zeros_like(filled);acc=np.zeros_like(col);cnt=np.zeros((DH,DW,1),np.float32)
  for dy,dx in ((1,0),(-1,0),(0,1),(0,-1),(1,1),(1,-1),(-1,1),(-1,-1)):
   nb=np.roll(np.roll(filled,dy,0),dx,1);take=nb&~filled
   acc[take]+=np.roll(np.roll(col,dy,0),dx,1)[take];cnt[take]+=1;grow_|=take
  col[grow_]=acc[grow_]/cnt[grow_];filled|=grow_
 dst[:,:,:3]=col
 image.pixels.foreach_set(dst.ravel());image.update()
 print('COPIA_EXATA triangulos',done,'texels',texels,'sem par',missed)
exact_face_copy()
image.pack()
bpy.data.objects.remove(high)
for i in list(bpy.data.images):
 if i is not image and i.users==0:bpy.data.images.remove(i)
if PREVIEWS:
 Path(PREVIEWS).mkdir(parents=True,exist_ok=True);sc.render.image_settings.file_format='JPEG';sc.render.image_settings.quality=90
 image.save_render(str(Path(PREVIEWS)/'textura.jpg'),scene=sc)

# ---- The game's bones, at the joints (Blender's own bone frames: only names and weights reach the game) ----
arm=bpy.data.armatures.new('Esqueleto');rig=bpy.data.objects.new('Esqueleto',arm);sc.collection.objects.link(rig)
for o in sc.objects:o.select_set(False)
bpy.context.view_layer.objects.active=rig;rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
def bone(name,a,b,parent=None):
 e=arm.edit_bones.new(name);e.head=a;e.tail=b;e.parent=parent;e.use_deform=True;return e
waist=J['quadris']+Vector((0,0,.03*H))
hips=bone('Quadril',Vector((0,0,J['quadris'].z-.08*H)),waist)
torso=bone('Tronco',waist,J['pescoco'],hips)
bone('Cabeca',J['pescoco'],J['topo'],torso)
for side in (-1,1):
 s=SIDES[side]
 a=bone('Membro_braco'+s,J['ombro'+s],J['cotovelo'+s],torso)
 f=bone('Antebraco'+s,J['cotovelo'+s],J['punho'+s],a)
 hand=bone('Mao'+s,J['punho'+s],J['mao'+s],f)
 if rigged:
  for pt in FINGERS.values():
   up=hand
   for k in (1,2,3):up=bone(pt+str(k)+s,J[pt+str(k)+s],J[pt+str(k+1)+s],up)
 l=bone('Membro_perna'+s,J['quadril'+s],J['joelho'+s],hips)
 c=bone('Canela'+s,J['joelho'+s],J['tornozelo'+s],l)
 if not rigged:bone('Pe'+s,J['tornozelo'+s],J['pe'+s],c)
bpy.ops.object.mode_set(mode='OBJECT')
names=[b.name for b in arm.bones if not b.name.startswith('Pe')]
if rigged:
 # AccuRIG's weights onto the light mesh (nearest face, interpolated), then merged into the game's bones.
 for o in sc.objects:o.select_set(False)
 body.select_set(True);bpy.context.view_layer.objects.active=body
 dt=body.modifiers.new('Pesos','DATA_TRANSFER');dt.object=rigged;dt.use_vert_data=True;dt.data_types_verts={'VGROUP_WEIGHTS'}
 dt.vert_mapping='POLYINTERP_NEAREST';dt.layers_vgroup_select_src='ALL';dt.layers_vgroup_select_dst='NAME'
 bpy.ops.object.datalayout_transfer(modifier=dt.name);bpy.ops.object.modifier_apply(modifier=dt.name)
 source={g.index:g.name for g in body.vertex_groups};table={i:game_groups(n) for i,n in source.items()}
 unknown=sorted({source[i] for i,t in table.items() if t is None});print('GRUPOS_SEM_OSSO',unknown)
 merged=[{} for _ in body.data.vertices]
 for vert in body.data.vertices:
  for g in vert.groups:
   for name,share in (table[g.group] or []):merged[vert.index][name]=merged[vert.index].get(name,0)+g.weight*share
 for g in list(body.vertex_groups):body.vertex_groups.remove(g)
 groups={n:body.vertex_groups.new(name=n) for n in names}
 for i,ws in enumerate(merged):
  for name,w in ws.items():
   if w>1e-4:groups[name].add([i],w,'REPLACE')
 bpy.data.objects.remove(rigged)
 for o in sc.objects:o.select_set(False)
 body.select_set(True);rig.select_set(True);bpy.context.view_layer.objects.active=rig
 bpy.ops.object.parent_set(type='ARMATURE')
else:
 # Bone heat on segments that follow the body.
 for o in sc.objects:o.select_set(False)
 body.select_set(True);rig.select_set(True);bpy.context.view_layer.objects.active=rig
 bpy.ops.object.parent_set(type='ARMATURE_AUTO')
 # No foot bone in the game: the foot rides the shin.
 for side in (-1,1):
  s=SIDES[side];foot=body.vertex_groups.get('Pe'+s);shin=body.vertex_groups.get('Canela'+s)
  if foot and shin:
   for vert in body.data.vertices:
    for g in vert.groups:
     if g.group==foot.index and g.weight>0:shin.add([vert.index],g.weight,'ADD')
   body.vertex_groups.remove(foot)
# Vertices left without a bone (bone heat fails on some pieces) take the nearest segment's.
segs={b.name:(b.head_local.copy(),b.tail_local.copy()) for b in arm.bones if b.name in names}
for name in names:
 if name not in body.vertex_groups:body.vertex_groups.new(name=name)
def dist(p,a,b):
 ab=b-a;t=max(0,min(1,(p-a).dot(ab)/ab.length_squared));return (a+ab*t-p).length
orphans=0
for vert in body.data.vertices:
 if sum(g.weight for g in vert.groups)<1e-3:
  best=min(names,key=lambda n:dist(vert.co,*segs[n]));body.vertex_groups[best].add([vert.index],1,'REPLACE');orphans+=1
print('SEM_PESO',orphans)
# At most four bones a vertex, normalised (glTF's limit).
for o in sc.objects:o.select_set(False)
body.select_set(True);bpy.context.view_layer.objects.active=body;bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL',limit=4)
bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL',lock_active=False)
bpy.ops.object.mode_set(mode='OBJECT')

# ---- The face's shapes (morph targets): Piscar, both eyes shut, and Sorriso, a closed-mouth smile ----
# The eyes and mouth are painted on a smooth face: shutting an eye pulls the upper lid's skin down over the painted eye
# (the texture follows the vertices; the eye squeezes to the lash line), the lower lid up a little. The opening is
# read from the texture near each eyeball's centre: its whites, then the dark iris and lashes on their rows (the
# painted eye sat a centimetre under AccuRIG's eyeball, and the brows are dark too); else taken as a usual eye. The
# mouth's line is a usual face's distance under the eyes (AccuRIG's teeth sit higher), its middle at the teeth's.
def face_shapes():
 if 'olho_1' not in J or 'boca' not in J:return
 me=body.data;eyesAt=[J['olho_-1'],J['olho_1']]
 # Denser lids: the faces round each eye split once.
 for o in sc.objects:o.select_set(False)
 body.select_set(True);bpy.context.view_layer.objects.active=body
 bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_mode(type='FACE')
 em=bmesh.from_edit_mesh(me)
 for e in (*em.verts,*em.edges,*em.faces):e.select=False
 for f in em.faces:
  c=f.calc_center_median()
  if any(c.x>e.x-.01*U and abs(c.y-e.y)<.024*U and abs(c.z-e.z)<.02*U for e in eyesAt):f.select_set(True)
 em.select_flush_mode();bmesh.update_edit_mesh(me)
 bpy.ops.mesh.subdivide(number_cuts=1,quadcorner='INNERVERT');bpy.ops.mesh.quads_convert_to_tris()
 bpy.ops.object.mode_set(mode='OBJECT')
 # The colour under each vertex (its corners' average).
 W_,H_=image.size;px=np.array(image.pixels[:],dtype=np.float32).reshape(H_,W_,4)[:,:,:3]
 n=len(me.vertices);col=np.zeros((n,3));cnt=np.zeros(n);uvl=me.uv_layers.active.data
 for loop in me.loops:
  u,v=uvl[loop.index].uv;col[loop.vertex_index]+=px[min(H_-1,max(0,int(v*H_))),min(W_-1,max(0,int(u*W_)))];cnt[loop.vertex_index]+=1
 col/=np.maximum(cnt,1)[:,None];lum=col@np.array([.3,.59,.11]);sat=(col.max(1)-col.min(1))/np.maximum(col.max(1),1e-4)
 P=np.array([v.co[:] for v in me.vertices]);N=np.array([v.normal[:] for v in me.vertices])
 basis=body.shape_key_add(name='Basis',from_mix=False)
 blink=P.copy();smile=P.copy()
 smooth=lambda t:np.clip(t,0,1)**2*(3-2*np.clip(t,0,1))
 eyeLines=[];fits=[]
 for e in eyesAt:
  near=(P[:,0]>e.x)&(np.abs(P[:,1]-e.y)<.02*U)&(P[:,2]>e.z-.025*U)&(P[:,2]<e.z+.01*U)&(N[:,0]>.3)
  white=near&(lum>.45)&(sat<.25)
  zc=float(np.median(P[white,2])) if white.sum()>=3 else e.z-.009*U
  eyeish=near&(white|(lum<.22))&(np.abs(P[:,2]-zc)<.0065*U)
  if eyeish.sum()>=4:
   top,bottom=P[eyeish,2].max(),P[eyeish,2].min();y0,y1=P[eyeish,1].min(),P[eyeish,1].max()
  else:top,bottom,y0,y1=zc+.0055*U,zc-.0045*U,e.y-.014*U,e.y+.014*U
  top=min(max(top,zc+.003*U),zc+.0075*U);bottom=max(min(bottom,zc-.002*U),zc-.0065*U)-.0008*U
  yc,half=(y0+y1)/2,max(.011*U,min(.017*U,(y1-y0)/2));eyeLines.append(zc)
  print('BRANCOS',int(white.sum()),'centro',round(zc,4))
  print('OLHO',[round(x,4) for x in e],'abertura z',round(bottom,4),round(top,4),'y',round(yc,4),'meia largura',round(half,4),'pontos',int(eyeish.sum()))
  shut=bottom+.3*(top-bottom);lidUp=.0065*U;lidDown=.004*U;eps=.0007*U
  # (Fading out past the corners: carried further out, the shut lid bent into an arch.)
  g=smooth((half+.004*U-np.abs(P[:,1]-yc))/(.006*U))*(P[:,0]>e.x)*(np.abs(P[:,2]-zc)<.03*U);fits.append((e.x,yc,zc,half,float(P[eyeish,0].max()) if eyeish.any() else e.x+.016*U))
  # The lids' lines follow the almond (highest and lowest mid-eye, meeting the shut line at the corners): with straight
  # lines the lashes mid-eye were stretched up into an arch over the shut eye.
  z=P[:,2];nz=z.copy();a=np.clip(1-((P[:,1]-yc)/(half*1.08))**2,.08,1)
  hi=shut+(top-shut)*a;low=shut-(shut-bottom)*a
  up=(z>=shut)&(z<hi);nz[up]=shut+eps*(z[up]-shut)/(hi[up]-shut)
  lid=(z>=hi)&(z<hi+lidUp);nz[lid]=shut+eps+(z[lid]-hi[lid])*(hi[lid]+lidUp-shut-eps)/lidUp
  lo=(z<shut)&(z>low);nz[lo]=shut-eps*(shut-z[lo])/(shut-low[lo])
  under=(z<=low)&(z>low-lidDown);nz[under]=shut-eps-(low[under]-z[under])*(shut-eps-low[under]+lidDown)/lidDown
  blink[:,2]+= (nz-z)*g
  blink[:,0]+= .0015*U*g*((z>bottom-lidDown)&(z<top+lidUp))
  # Smiling, the lower lid rises a little (the cheek pushes it).
  smile[:,2]+= .001*U*g*((z<shut)&(z>bottom-lidDown*1.5))
 # The smile: the corners of the mouth up, out and back, the lips a little wider, the cheeks up.
 m=J['boca'];mz=sum(eyeLines)/2-.066*U;front=P[(np.abs(P[:,1]-m.y)<.01*U)&(np.abs(P[:,2]-mz)<.008*U)&(P[:,0]>m.x)]
 mx=front[:,0].max() if len(front) else m.x+.08*U;w=.025*U
 print('BOCA',round(mz,4),'frente',round(mx,4))
 for side in (-1,1):
  corner=np.array([mx-.012*U,m.y+side*w,mz]);d=np.linalg.norm((P-corner)/np.array([1.4,1,1]),axis=1);k=smooth(1-d/(.024*U))*(P[:,0]>m.x)
  smile+=k[:,None]*np.array([-.005,side*.004,.009])*U
  cheek=np.array([mx-.02*U,m.y+side*(w+.012*U),mz+.026*U]);d=np.linalg.norm(P-cheek,axis=1);k=smooth(1-d/(.03*U))*(P[:,0]>m.x)
  smile+=k[:,None]*np.array([.002,side*.0015,.004])*U
 for name,shape in (('Piscar',blink),('Sorriso',smile)):
  key=body.shape_key_add(name=name,from_mix=False);key.value=0
  for i,v in enumerate(key.data):v.co=Vector(shape[i])
  print('FORMA',name,'vertices',int((np.linalg.norm(shape-P,axis=1)>1e-5).sum()),'max',round(float(np.linalg.norm(shape-P,axis=1).max()),4))
 # Dark sockets behind the eyes: Tripo's eyes are pieces set in openings of the face, with slits at the corners; the
 # sky showed through them as lines of light (user, 11-08). A dark shell behind each eye (the darkest colour near
 # it: the pupil's) shows in the slits instead, as the crease it would be. On the head bone, still.
 near=np.zeros(n,bool)
 for ex,yc,zc,half,front in fits:near|=(np.abs(P[:,1]-yc)<half)&(np.abs(P[:,2]-zc)<.006*U)&(P[:,0]>ex)
 darkest=int(np.argmin(np.where(near,lum,9)));dark_uv=next(uvl[l.index].uv.copy() for l in me.loops if l.vertex_index==darkest)
 from mathutils.bvhtree import BVHTree
 tree=BVHTree.FromObject(body,bpy.context.evaluated_depsgraph_get())
 shells=[]
 # As big as fits: just behind the painted eye, reaching well past its corners and lids (a small one let the slits
 # show the sky seen from below or aside), shrunk until no point of it is outside the head (rays every way meet it).
 ways=[Vector(d) for d in ((1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1),(0,0,-1),(.7,.7,0),(.7,-.7,0),(.7,0,-.7),(.7,0,.7))]
 inside=lambda p:all(tree.ray_cast(p,d,.4)[0] is not None for d in ways)
 for ex,yc,zc,half,front in fits:
  cx=ex-.004*U;radii=Vector((front-.001*U-cx,half+.012*U,.017*U))
  for it in range(20):
   pts=[Vector((cx+radii.x*math.cos(t)*math.cos(f),yc+radii.y*math.sin(t)*math.cos(f),zc+radii.z*math.sin(f))) for t in np.linspace(0,2*math.pi,24,endpoint=False) for f in np.linspace(-1.4,1.4,9)]
   out=sum(1 for q in pts if not inside(q))
   if out==0:break
   radii=Vector((radii.x*.97,radii.y*.93,radii.z*.93))
  bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=12,radius=1,location=(cx,yc,zc),scale=tuple(radii))
  o=bpy.context.object;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
  for loop in o.data.loops:o.data.uv_layers.active.data[loop.index].uv=dark_uv
  o.data.materials.append(body.data.materials[0]);o.vertex_groups.new(name='Cabeca').add(list(range(len(o.data.vertices))),1,'REPLACE')
  print('FUNDO_OLHO',[round(x,4) for x in (cx,yc,zc)],'raios',[round(r,4) for r in radii],'pontos fora',out);shells.append(o)
 for o in sc.objects:o.select_set(False)
 for o in shells:o.select_set(True)
 body.select_set(True);bpy.context.view_layer.objects.active=body;bpy.ops.object.join()
face_shapes()
sc['juntas']={name:to_game(v) for name,v in J.items()}
sc['altura']=HEIGHT

if PREVIEWS:
 out=Path(PREVIEWS);sc.render.engine='BLENDER_WORKBENCH';sc.render.resolution_x=700;sc.render.resolution_y=1000
 sc.render.image_settings.file_format='PNG'
 sh=sc.display.shading;sh.light='FLAT';sh.color_type='TEXTURE'
 marks=[]
 for name,p in J.items():
  bpy.ops.mesh.primitive_uv_sphere_add(radius=.018,location=p);o=bpy.context.object;o.color=(0,1,.2,1);marks.append(o)
 cam=bpy.data.cameras.new('c');cam.type='ORTHO';cam.ortho_scale=H*1.1;cobj=bpy.data.objects.new('c',cam);sc.collection.objects.link(cobj);sc.camera=cobj
 for xray in (False,True):
  sh.show_xray=xray;sh.xray_alpha=.35
  for label,a in [('frente',0),('lado',90),('costas',180)]:
   r=math.radians(a);cobj.location=(3*math.cos(r),3*math.sin(r),H/2);cobj.rotation_euler=(math.pi/2,0,r+math.pi/2)
   sc.render.filepath=str(out/f'{"juntas" if xray else "modelo"}_{label}.png');bpy.ops.render.render(write_still=True)
 for o in marks:bpy.data.objects.remove(o)
 # The face up close: as made, eyes shut, smiling.
 if body.data.shape_keys:
  sh.show_xray=False;cam.type='PERSP';cam.lens=85;sc.render.resolution_x=sc.render.resolution_y=800
  f=(J['olho_-1']+J['olho_1'])/2;cobj.location=f+Vector((.42*U,0,-.03*U));cobj.rotation_euler=(math.pi/2,0,math.pi/2)
  keys=body.data.shape_keys.key_blocks
  for name in ('Basis','Piscar','Sorriso'):
   for kb in keys[1:]:kb.value=1 if kb.name==name else 0
   sc.render.filepath=str(out/f'rosto_{name.lower()}.png');bpy.ops.render.render(write_still=True)
  for kb in keys[1:]:kb.value=0
 bpy.data.objects.remove(cobj)

OUTPUT.parent.mkdir(parents=True,exist_ok=True)
for o in sc.objects:o.select_set(False)
body.select_set(True);rig.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(OUTPUT),export_format='GLB',use_selection=True,export_extras=True,export_skins=True,
 export_animations=False,export_yup=True,export_apply=False,export_image_format='JPEG',export_jpeg_quality=85,export_texcoords=True,export_normals=True,
 export_tangents=False,export_materials='EXPORT',export_def_bones=True)
print('SAIDA',OUTPUT,OUTPUT.stat().st_size)
