"""Örnek kartları tek tanımdan üretir. KiCad'in kendi Python'u ile çalıştır:
  "C:/Program Files/KiCad/10.0/bin/python.exe" araclar/kartlar.py <kart>
Çıktı: araclar/kicad/<kart>.kicad_pcb, public/ornekler/<kart>.{pdf,svg}, gerber/, DRC raporu.
Bakır yalnızca B.Cu'dadır ve bileşen tarafından bakılınca görüldüğü gibi çizilir."""
import sys, os, heapq, random, subprocess, json, math, time
import pcbnew
from pcbnew import VECTOR2I, FromMM, ToMM
KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KIC = os.path.dirname(sys.executable); LIB = os.path.join(KIC, "..", "share", "kicad", "footprints")
OX, OY = 100.0, 80.0          # kartın sayfadaki sol üst köşesi

KARTLAR = {
 "led-555": dict(ad="LED yakıp söndüren 555", w=45, h=35, iz=0.8, bosluk=0.5, dokum=False, parcalar=[
   # ref, değer, kütüphane, ayak izi, x, y, açı, {pad: net}
   ("J1","9V","Connector_PinHeader_2.54mm","PinHeader_1x02_P2.54mm_Vertical",4,14,0,{1:"VCC",2:"GND"}),
   ("U1","NE555","Package_DIP","DIP-8_W7.62mm",17,13,0,{1:"GND",2:"THR",3:"OUT",4:"VCC",5:"CV",6:"THR",7:"DIS",8:"VCC"}),
   ("R1","10k","Resistor_THT","R_Axial_DIN0207_L6.3mm_D2.5mm_P10.16mm_Horizontal",29,5,0,{1:"VCC",2:"DIS"}),
   ("R2","68k","Resistor_THT","R_Axial_DIN0207_L6.3mm_D2.5mm_P10.16mm_Horizontal",30,12,0,{1:"DIS",2:"THR"}),
   ("C1","10uF","Capacitor_THT","CP_Radial_D5.0mm_P2.50mm",37,19,270,{1:"THR",2:"GND"}),
   ("C2","10nF","Capacitor_THT","C_Disc_D5.0mm_W2.5mm_P5.00mm",28,22,270,{1:"CV",2:"GND"}),
   ("C3","100nF","Capacitor_THT","C_Disc_D5.0mm_W2.5mm_P5.00mm",9,5,0,{1:"VCC",2:"GND"}),
   ("R3","470","Resistor_THT","R_Axial_DIN0207_L6.3mm_D2.5mm_P10.16mm_Horizontal",8,26,0,{1:"OUT",2:"LEDA"}),
   ("D1","LED","LED_THT","LED_D5.0mm",24,31,180,{1:"GND",2:"LEDA"}),
 ]),
 "guc-7805": dict(ad="7805 güç kaynağı", w=60, h=40, iz=1.6, bosluk=0.5, dokum=True, parcalar=[
   ("J1","7-12V","TerminalBlock","TerminalBlock_MaiXu_MX126-5.0-02P_1x02_P5.00mm",6,17,90,{1:"GND",2:"GIRIS"}),
   ("D1","1N4007","Diode_THT","D_DO-41_SOD81_P10.16mm_Horizontal",19,7,180,{1:"VIN",2:"GIRIS"}),
   ("C1","470uF","Capacitor_THT","CP_Radial_D10.0mm_P5.00mm",18,18,270,{1:"VIN",2:"GND"}),
   ("C2","330nF","Capacitor_THT","C_Disc_D5.0mm_W2.5mm_P5.00mm",25,11,270,{1:"VIN",2:"GND"}),
   ("U1","L7805","Package_TO_SOT_THT","TO-220-3_Vertical",28.5,7,0,{1:"VIN",2:"GND",3:"+5V"}),
   ("C3","100nF","Capacitor_THT","C_Disc_D5.0mm_W2.5mm_P5.00mm",36.5,12,270,{1:"+5V",2:"GND"}),
   ("C4","100uF","Capacitor_THT","CP_Radial_D8.0mm_P3.50mm",44,14,270,{1:"+5V",2:"GND"}),
   ("R1","330","Resistor_THT","R_Axial_DIN0207_L6.3mm_D2.5mm_P10.16mm_Horizontal",42,27,180,{1:"+5V",2:"LEDA"}),
   ("D2","LED","LED_THT","LED_D5.0mm",31,34,0,{1:"GND",2:"LEDA"}),
   ("J2","5V","TerminalBlock","TerminalBlock_MaiXu_MX126-5.0-02P_1x02_P5.00mm",54,14,270,{1:"+5V",2:"GND"}),
 ]),
 "ayar-kuponu": dict(ad="Ayar kuponu", w=50, h=30, iz=0.3, bosluk=0.1, dokum=False, parcalar=[]),
}

def yonlendir(k, pads):
    """Tek katman A*: ağları rastgele sırayla dener, hepsi bağlanana kadar yeniden başlar."""
    A = 0.25; W, H = int(k["w"]/A)+1, int(k["h"]/A)+1; hw = k["iz"]/2; cl = k["bosluk"]
    kenar = 0.8 + hw
    aglar = sorted({p["net"] for p in pads}); aglar = [n for n in aglar if not (k["dokum"] and n == "GND")]
    def disk(x, y, r):
        for i in range(max(0, math.ceil((x-r)/A)), min(W-1, int((x+r)/A))+1):
            for j in range(max(0, math.ceil((y-r)/A)), min(H-1, int((y+r)/A))+1):
                if (i*A-x)**2+(j*A-y)**2 < r*r-1e-9: yield i, j
    taban = {}
    for n in aglar:
        b = set()
        for p in pads:
            if p["net"] != n:
                r = cl+hw
                for i in range(max(0,int((p["x0"]-r)/A)), min(W-1,int((p["x1"]+r)/A)+1)+1):
                    for j in range(max(0,int((p["y0"]-r)/A)), min(H-1,int((p["y1"]+r)/A)+1)+1):
                        dx = max(p["x0"]-i*A, 0, i*A-p["x1"]); dy = max(p["y0"]-j*A, 0, j*A-p["y1"])
                        if dx*dx+dy*dy < r*r-1e-9: b.add((i,j))
        taban[n] = b
    rng = random.Random(4); t0 = time.time(); once = {n: 0 for n in aglar}
    D = [(1,0,1),(-1,0,1),(0,1,1),(0,-1,1),(1,1,1.42),(1,-1,1.42),(-1,1,1.42),(-1,-1,1.42)]
    for tur in range(4000):
        if time.time()-t0 > 20: break
        sira = sorted(aglar, key=lambda n: -once[n]+rng.random()*3)
        yol = []; dolu = {n: set() for n in aglar}; ok = True
        for n in sira:
            pp = [p for p in pads if p["net"] == n]
            engel = taban[n] | dolu[n]
            bagli = {(round(pp[0]["x"]/A), round(pp[0]["y"]/A))}; kalan = pp[1:]
            while kalan:
                hedef = {(round(p["x"]/A), round(p["y"]/A)): p for p in kalan}
                q = [(0,0,s,None,None) for s in bagli]; heapq.heapify(q); gel = {}; son = None; best = {}
                while q:
                    f, g, s, o, d = heapq.heappop(q)
                    if s in gel: continue
                    gel[s] = o
                    if s in hedef: son = s; break
                    for e in D:
                        t = (s[0]+e[0], s[1]+e[1])
                        if t in gel or t in engel: continue
                        if not (kenar <= t[0]*A <= k["w"]-kenar and kenar <= t[1]*A <= k["h"]-kenar): continue
                        g2 = g+e[2]+(0.6 if d and d != e[:2] else 0)
                        if g2 < best.get(t, 1e9):
                            best[t] = g2
                            h = min(math.hypot(t[0]-a, t[1]-b) for a, b in hedef)
                            heapq.heappush(q, (g2+h, g2, t, s, e[:2]))
                if son is None: ok = False; once[n] += 1; break
                y = [son]
                while gel[y[-1]] is not None: y.append(gel[y[-1]])
                p = hedef[son]; kalan.remove(p); bagli |= set(y); yol.append((n, y))
                for m in aglar:
                    if m != n:
                        for c in y: dolu[m].update(disk(c[0]*A, c[1]*A, 2*hw+cl))
            if not ok: break
        if ok:
            print("yönlendirildi, deneme", tur+1); out = []
            for n, y in yol:
                s = [y[0]]
                for i in range(1, len(y)-1):
                    if (y[i][0]-y[i-1][0], y[i][1]-y[i-1][1]) != (y[i+1][0]-y[i][0], y[i+1][1]-y[i][1]): s.append(y[i])
                s.append(y[-1]); out += [(n, a[0]*A, a[1]*A, b[0]*A, b[1]*A) for a, b in zip(s, s[1:])]
            return out
    raise SystemExit("yönlendirilemedi: "+json.dumps(once))

def uret(kid):
    k = KARTLAR[kid]; dosya = os.path.join(KOK, "araclar", "kicad", kid+".kicad_pcb")
    b = pcbnew.CreateEmptyBoard()
    ds = b.GetDesignSettings(); ds.m_MinClearance = FromMM(min(k["bosluk"], .1)); ds.m_TrackMinWidth = FromMM(.1); ds.m_CopperEdgeClearance = FromMM(.3)
    nc = ds.m_NetSettings.GetDefaultNetclass(); nc.SetClearance(FromMM(k["bosluk"])); nc.SetTrackWidth(FromMM(k["iz"]))
    nets = {}
    def net(n):
        if n not in nets: nets[n] = pcbnew.NETINFO_ITEM(b, n); b.Add(nets[n])
        return nets[n]
    P = lambda x, y: VECTOR2I(FromMM(OX+x), FromMM(OY+y))
    pads = []
    for ref, val, lib, fp, x, y, a, pn in k["parcalar"]:
        f = pcbnew.FootprintLoad(os.path.join(LIB, lib+".pretty"), fp); f.SetReference(ref); f.SetValue(val)
        b.Add(f); f.SetPosition(P(x, y)); f.SetOrientationDegrees(a)
        for p in f.Pads():
            n = pn[int(p.GetNumber())]; p.SetNet(net(n)); q = p.GetPosition(); bb = p.GetBoundingBox()
            pads.append(dict(net=n, x=ToMM(q.x)-OX, y=ToMM(q.y)-OY, x0=ToMM(bb.GetLeft())-OX, x1=ToMM(bb.GetRight())-OX, y0=ToMM(bb.GetTop())-OY, y1=ToMM(bb.GetBottom())-OY))
    def iz(n, x1, y1, x2, y2, w):
        t = pcbnew.PCB_TRACK(b); t.SetStart(P(x1,y1)); t.SetEnd(P(x2,y2)); t.SetWidth(FromMM(w)); t.SetLayer(pcbnew.B_Cu); t.SetNet(net(n)); b.Add(t)
    if pads:
        # pad merkezleri ızgarada değilse son parçayı merkeze bağla
        for n, *c in yonlendir(k, pads):
            for i in (0, 2):
                for p in pads:
                    if p["net"] == n and abs(p["x"]-c[i]) < .13 and abs(p["y"]-c[i+1]) < .13: iz(n, c[i], c[i+1], p["x"], p["y"], k["iz"]) if math.hypot(p["x"]-c[i], p["y"]-c[i+1]) > .001 else None
            iz(n, *c, k["iz"])
    else:
        # sol: aralık deneyi (1,2 mm kalın çiftler), sağ: yol genişliği deneyi
        x = 4.0
        for g in (.15,.2,.25,.3,.4,.5,.6):
            iz(f"A{int(g*100)}a", x, 4, x, 26, 1.2); iz(f"A{int(g*100)}b", x+1.2+g, 4, x+1.2+g, 26, 1.2); x += 2*1.2+g+1.1
        x = 32.0
        for w in (.15,.2,.25,.3,.4,.5,.6):
            iz(f"Y{int(w*100)}", x, 4, x, 26, w)
            for yy in (4, 26): iz(f"Y{int(w*100)}", x, yy, x+.01, yy, 1.3)
            x += 2.4
    r = pcbnew.PCB_SHAPE(b, pcbnew.SHAPE_T_RECT); r.SetStart(P(0,0)); r.SetEnd(P(k["w"],k["h"])); r.SetLayer(pcbnew.Edge_Cuts); r.SetWidth(FromMM(.1)); b.Add(r)
    if k["dokum"]:
        z = pcbnew.ZONE(b); z.SetLayer(pcbnew.B_Cu); z.SetNet(net("GND")); o = z.Outline(); o.NewOutline(); m = 1.0
        for x, y in ((m,m),(k["w"]-m,m),(k["w"]-m,k["h"]-m),(m,k["h"]-m)): o.Append(P(x,y))
        z.SetLocalClearance(FromMM(k["bosluk"])); z.SetMinThickness(FromMM(.6)); z.SetThermalReliefGap(FromMM(.6)); z.SetThermalReliefSpokeWidth(FromMM(1.2))
        b.Add(z); pcbnew.ZONE_FILLER(b).Fill(b.Zones())
    b.BuildConnectivity(); pcbnew.SaveBoard(dosya, b)
    cli = os.path.join(KIC, "kicad-cli.exe"); cik = os.path.join(KOK, "public", "ornekler"); ks = os.path.join(KOK, "araclar", "kicad")
    wks = os.path.join(ks, "sade.kicad_wks")
    open(wks, "w").write('(kicad_wks (version 20231118) (generator "pl_editor") (generator_version "9.0") (setup (textsize 1.5 1.5) (linewidth 0.15) (textlinewidth 0.15) (left_margin 10) (right_margin 10) (top_margin 10) (bottom_margin 10)) (rect (name "") (start 0 0 ltcorner) (end 0 0)))')
    def c(*a):
        r = subprocess.run([cli, *a], capture_output=True, text=True, encoding="utf8", errors="replace"); 
        if r.returncode: print(a[:3], r.stdout, r.stderr)
    L = "B.Cu,Edge.Cuts"
    c("pcb","drc","--format","json","--severity-all","-o",os.path.join(ks,kid+"-drc.json"),dosya)
    d = json.load(open(os.path.join(ks,kid+"-drc.json"), encoding="utf8")); say = {}
    for v in d["violations"]+d["unconnected_items"]: say[v["type"]] = say.get(v["type"],0)+1
    print(kid, "DRC:", say, "bağlanmamış:", len(d["unconnected_items"]))
    c("pcb","export","pdf","--mode-single","--black-and-white","--include-border-title","--drawing-sheet",wks,"--drill-shape-opt","2","-l",L,"-o",os.path.join(cik,kid+".pdf"),dosya)
    c("pcb","export","svg","--mode-single","--black-and-white","--exclude-drawing-sheet","--page-size-mode","2","--drill-shape-opt","2","-l",L,"-o",os.path.join(cik,kid+".svg"),dosya)
    g = os.path.join(cik,"gerber",kid); os.makedirs(g, exist_ok=True)
    c("pcb","export","gerbers","-l",L,"-o",g+os.sep,dosya)
    c("pcb","export","drill","-o",g+os.sep,dosya)
for kid in (sys.argv[1:] or KARTLAR): uret(kid)
