"""Montaj STEP dosyasını parça adlarını koruyarak GLB'ye çevirir.
Kullanım: python step_to_glb.py montaj.step cikti.glb   (gerekli: cadquery-ocp, numpy)
GLB birimi mm, eksenler STEP ile aynı (Z yukarı). Yönü uygulama çevirir."""
import sys, json, struct
import numpy as np
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TDocStd import TDocStd_Document
from OCP.TCollection import TCollection_ExtendedString
from OCP.XCAFDoc import XCAFDoc_DocumentTool, XCAFDoc_ShapeTool
from OCP.TDF import TDF_Label
from OCP.collections import Sequence_TDF_Label as TDF_LabelSequence
from OCP.TDataStd import TDataStd_Name
from OCP.TopLoc import TopLoc_Location
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE, TopAbs_REVERSED
from OCP.TopoDS import TopoDS
from OCP.BRep import BRep_Tool

src, dst = sys.argv[1:3]
doc = TDocStd_Document(TCollection_ExtendedString("x"))
r = STEPCAFControl_Reader(); r.SetNameMode(True)
assert int(r.ReadFile(src)) == 1, "STEP okunamadı"
r.Transfer(doc)
st = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())

def name(l):
    a = TDataStd_Name()
    return a.Get().ToExtString() if l.FindAttribute(TDataStd_Name.GetID_s(), a) else ""

parts = []
def walk(l, loc, nm):
    ref = TDF_Label()
    if XCAFDoc_ShapeTool.IsReference_s(l):
        XCAFDoc_ShapeTool.GetReferredShape_s(l, ref)
        loc = loc.Multiplied(XCAFDoc_ShapeTool.GetLocation_s(l)); nm = name(l) or nm
    else: ref = l
    if XCAFDoc_ShapeTool.IsAssembly_s(ref):
        c = TDF_LabelSequence(); XCAFDoc_ShapeTool.GetComponents_s(ref, c)
        for i in range(1, c.Length()+1): walk(c.Value(i), loc, nm)
    else:
        parts.append((nm or name(ref), XCAFDoc_ShapeTool.GetShape_s(ref).Moved(loc)))
free = TDF_LabelSequence(); st.GetFreeShapes(free)
for i in range(1, free.Length()+1): walk(free.Value(i), TopLoc_Location(), name(free.Value(i)))

def mesh(shape):
    BRepMesh_IncrementalMesh(shape, 0.12, False, 0.35, True)
    V, N, F, n = [], [], [], 0
    ex = TopExp_Explorer(shape, TopAbs_FACE)
    while ex.More():
        f = TopoDS.Face(ex.Current()); loc = TopLoc_Location()
        t = BRep_Tool.Triangulation_s(f, loc)
        if t is not None:
            tr = loc.Transformation()
            v = np.array([[p.X(), p.Y(), p.Z()] for p in (t.Node(i).Transformed(tr) for i in range(1, t.NbNodes()+1))])
            q = np.array([t.Triangle(i).Get() for i in range(1, t.NbTriangles()+1)])-1
            if f.Orientation() == TopAbs_REVERSED: q = q[:, ::-1]
            c = np.cross(v[q[:,1]]-v[q[:,0]], v[q[:,2]]-v[q[:,0]])
            nn = np.zeros_like(v)                      # yüz içinde yumuşak, yüzler arasında keskin
            for k in range(3): np.add.at(nn, q[:,k], c)
            nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-12)
            V.append(v); N.append(nn); F.append(q+n); n += len(v)
        ex.Next()
    return np.vstack(V).astype('<f4'), np.vstack(N).astype('<f4'), np.vstack(F).astype('<u4')

buf = b""; views, acc, meshes, nodes = [], [], [], []
def add(a, target, comp, typ, mm=False):
    global buf
    b = a.tobytes(); views.append(dict(buffer=0, byteOffset=len(buf), byteLength=len(b), target=target))
    d = dict(bufferView=len(views)-1, componentType=comp, count=a.size if typ == "SCALAR" else len(a), type=typ)
    if mm: d.update(min=[float(x) for x in a.min(0)], max=[float(x) for x in a.max(0)])
    acc.append(d); buf += b; return len(acc)-1
tot = 0
for nm, s in parts:
    v, nn, f = mesh(s); tot += len(f)
    meshes.append(dict(name=nm, primitives=[dict(attributes=dict(POSITION=add(v,34962,5126,"VEC3",True), NORMAL=add(nn,34962,5126,"VEC3")), indices=add(f.reshape(-1),34963,5125,"SCALAR"))]))
    nodes.append(dict(name=nm, mesh=len(meshes)-1))
    print(f"{nm:28s} {len(f):6d}  min {np.round(v.min(0),1)}  max {np.round(v.max(0),1)}")
g = dict(asset=dict(version="2.0"), scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes, accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(buf))])
j = json.dumps(g, separators=(',',':')).encode(); j += b" "*(-len(j)%4)
open(dst,"wb").write(struct.pack("<III",0x46546C67,2,28+len(j)+len(buf))+struct.pack("<II",len(j),0x4E4F534A)+j+struct.pack("<II",len(buf),0x004E4942)+buf)
print(len(parts), "parça,", tot, "üçgen,", len(buf)//1024, "KB")
