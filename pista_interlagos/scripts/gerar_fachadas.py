"""The buildings' photographic facades: cuts the windows, balconies, offices, shops and doors of the generated sheets
(geracoes_jogo/v10_fachadas, prompts beside them) into modules of one bay by one floor (3 x 3 m), sets each into one common
plaster that joins on the four sides, and packs them with five seamless surfaces into the pictures of the game's buildings:
  teste/assets/texturas/fachadas_v1.webp       4096x2048, 8 x 4 cells of 512 px, cell k at column k%8, row k//8 (sRGB)
  teste/assets/texturas/fachadas_mapa_v1.webp  the same cells as data: R,G the normal's x and y (.5 flat, +y up), B what the
                                               pixel is: 0 glass, .5 things of their own colour, 1 wall that takes the paint
  ..._p.webp                                   the same at 256 px a cell, for the light levels and phones
The wall's colour is a neutral plaster of mean WALL_TONE: the building's paint multiplies it. Cells:
  0-3 aluminium window (dark, curtain, blind, air conditioner)  4-5 roller shutter (closed, half)  6 bathroom window
  7 cobogo  8-11 balcony doors (dark, curtain, rack and plants, a lamp far inside)  12-15 office ribbon windows
  16 concrete grid  17 brise-soleil  18-19 curtain wall (2 and 3 panes)  20 steel shop door  21 shop front
  22 entrance with its gate  23 garage door  24 window with a grille  25 front door  26 sheet metal gate
  27 plaster (6 m across)  28 pastilha tiles, 64 across  29 hollow brick  30 clay roof tiles  31 corrugated sheet (3 m)
Every box below was measured on the sheets, in their pixels. Deterministic: the same sheets give the same files.
python gerar_fachadas.py [--conferir folder]   (the folder gets the sheet, its data and a mock wall to look at)"""
from pathlib import Path
from functools import lru_cache
import argparse
import numpy as np
from PIL import Image,ImageDraw,ImageFilter

HERE=Path(__file__).resolve().parent.parent
SHEETS=HERE.parent/'geracoes_jogo'/'v10_fachadas'
OUT=HERE/'teste'/'assets'/'texturas'
CELL,BAY=512,3.0
PX=CELL/BAY
GLASS,FIXED,WALL=0.,.5,1.
WALL_TONE=np.array((214.,211.,205.))
PAD=200

@lru_cache(None)
def sheet(name):return np.asarray(Image.open(SHEETS/f'{name}.jpg').convert('RGB')).astype(np.float32)
light=lambda a:a@np.array([.2126,.7152,.0722],np.float32)
def scaled(a,size,box=None):
    """An array resized with a good filter; box: the part of it, in its own (fractional) pixels."""
    if box:
        # (only the part the filter reaches is copied)
        mx,my=(int(4*max(1,(box[2+i]-box[i])/size[i]))+2 for i in(0,1));x,y=max(0,int(box[0])-mx),max(0,int(box[1])-my);a=a[y:int(box[3])+my,x:int(box[2])+mx];box=(box[0]-x,box[1]-y,box[2]-x,box[3]-y)
    one=lambda v:np.asarray(Image.fromarray(v.astype(np.float32)).resize(size,Image.LANCZOS,box=box))
    return one(a) if a.ndim==2 else np.stack([one(a[...,k]) for k in range(a.shape[2])],-1)
def blur(a,r,wrap=False):
    """Three box passes: close to a Gaussian of radius r."""
    for _ in range(3):
        for axis in(0,1):
            p=[(0,0)]*a.ndim;p[axis]=(r+1,r);t=np.cumsum(np.pad(a,p,mode='wrap' if wrap else 'edge').astype(np.float64),axis);n=a.shape[axis]
            a=(np.take(t,np.arange(2*r+1,2*r+1+n),axis)-np.take(t,np.arange(n),axis))/(2*r+1)
    return a
def grow(mask,r):return np.asarray(Image.fromarray((mask*255).astype(np.uint8)).filter(ImageFilter.MaxFilter(2*r+1)))>127
def shrink(mask,r):return ~grow(~mask,r)

# --- The common plaster: fine grain alone, the same on every module's edges, another inside each one.
@lru_cache(None)
def grain():
    a=light(sheet('reboco'));n=627+90;g=a[60:60+n,300:300+n];g=g-blur(g,9);w=np.linspace(0,1,90)
    for axis in(0,1):
        g=np.moveaxis(g,axis,0);k=np.sqrt(np.stack([w,1-w]))[...,None];g=np.concatenate([g[:90]*k[0]+g[627:]*k[1],g[90:627]]);g=np.moveaxis(g,0,axis)
    g=scaled(g,(CELL,CELL));return np.clip(g/g.std(),-2.5,2.5)
def plaster(seed):
    r=np.random.default_rng(900+seed);g=grain();other=np.roll(g,tuple(r.integers(60,450,2)),(0,1))
    d=np.minimum(np.arange(CELL),np.arange(CELL)[::-1]);d=np.minimum(d[:,None],d[None]);w=np.clip((d-6)/40,0,1);g=g*np.sqrt(1-w)+other*np.sqrt(w)
    return WALL_TONE*(1+g*.0085)[...,None]

class Module:
    """One bay of a sheet seen through the cell: every box is given in the sheet's pixels."""
    def __init__(s,k,name,crop,white,edit=None):
        s.k=k;s.crop=crop;a=sheet(name)
        if edit:a=edit(a.copy())
        a=np.pad(a,((PAD,PAD),(PAD,PAD),(0,0)),mode='edge');x0,y0,x1,y1=crop
        # The wall beside the opening tells the photograph's white and exposure.
        tone=np.median(np.concatenate([a[b[1]+PAD:b[3]+PAD,b[0]+PAD:b[2]+PAD].reshape(-1,3) for b in white]),0)
        s.photo=np.clip(scaled(a,(CELL,CELL),(x0+PAD,y0+PAD,x1+PAD,y1+PAD))*(WALL_TONE/tone),0,255)
        s.kind=np.ones((CELL,CELL));s.h=np.zeros((CELL,CELL));s.inside=np.zeros((CELL,CELL),bool);s.flat=np.zeros((CELL,CELL),bool)
    def px(s,x,y):x0,y0,x1,y1=s.crop;return (x-x0)*CELL/(x1-x0),(y-y0)*CELL/(y1-y0)
    def at(s,b):
        (x0,y0),(x1,y1)=s.px(b[0],b[1]),s.px(b[2],b[3]);c=lambda v:min(CELL,max(0,int(round(v))));return np.s_[c(y0):c(y1),c(x0):c(x1)]
    def set(s,b,kind,h):a=s.at(b);s.kind[a]=kind;s.h[a]=h;s.inside[a]=True
    def funnel(s,outer,inner,h0,h1):
        """The reveal of an opening: from its edge on the wall's face (h0) to where the frame stands (h1)."""
        a=s.at(outer);ya,xa=np.mgrid[a];(x0,y0),(x1,y1),(u0,v0),(u1,v1)=s.px(*outer[:2]),s.px(*outer[2:]),s.px(*inner[:2]),s.px(*inner[2:])
        t=np.minimum.reduce([(xa+.5-x0)/max(u0-x0,.7),(x1-xa-.5)/max(x1-u1,.7),(ya+.5-y0)/max(v0-y0,.7),(y1-ya-.5)/max(y1-v1,.7)]);s.h[a]=h0+(h1-h0)*np.clip(t,0,1);s.inside[a]=True
    def opening(s,hole,frame,deep=-.11):s.funnel(hole,frame,0,deep);s.set(frame,FIXED,deep)
    def glass(s,*boxes,h=-.135):
        for b in boxes:s.set(b,GLASS,h);s.flat[s.at(b)]=True
    def calm(s,k,*boxes,r=26):
        """What a dark pane shows (a skyline, a lamp, an armchair) held back: seen in every tenth window, it marks the repetition."""
        for b in boxes:
            a=s.at(b);p=s.photo[a];wide=blur(np.pad(p,((60,60),(60,60),(0,0)),mode='reflect'),r)[60:-60,60:-60];s.photo[a]=p+(wide-p)*k
    def sill(s,b,h=.035):s.set(b,FIXED,h)
    def cue(s,b,test,h,close=2):
        """Things in front of the glass, told by their colour: a drying rack, plants, the scrolls of a grille."""
        a=s.at(b);p=s.photo[a];m=test(p)
        if close:m=np.asarray(Image.fromarray((m*255).astype(np.uint8)).filter(ImageFilter.MedianFilter(3)))>127;m=shrink(grow(m,close),close)
        m&=s.kind[a]==GLASS;s.kind[a]=np.where(m,FIXED,s.kind[a]);s.h[a]=np.where(m,h,s.h[a]);s.flat[a]&=~m
    def relief(s,b,gain,r=5):
        """Slats, ribs and panels: their dark lines are grooves."""
        a=s.at(b);L=light(s.photo)/255;s.h[a]+=np.clip((L-blur(L,r))[a],-.25,.25)*gain
    def finish(s,margin=30,stain=.75,runs_on=False):
        """The photograph where something is; round it the common plaster, with the photograph's shadows and rain marks fading."""
        solid=grow(s.inside,2);f=np.clip(blur(grow(solid,margin//2).astype(float),max(2,margin//4)),0,1);f=f*f*(3-2*f);e=np.clip(np.minimum(np.arange(CELL),np.arange(CELL)[::-1])/14,0,1);f*=e[:,None]*(1 if runs_on else e[None])
        ratio=np.clip(s.photo/WALL_TONE,.3,1.12);ratio=1+(ratio-1)*(np.where(solid,1,stain)*f)[...,None]
        s.photo=np.where(s.inside[...,None],s.photo,plaster(s.k)*ratio);return s

def bay(cx,floor,scale):return (cx-1.5*scale,floor-3*scale,cx+1.5*scale,floor)
dark=lambda p:light(p)
def coloured(p):return p.max(-1)-p.min(-1)

def windows(k):
    # Row 1 and row 2 of the sheet; the sill .92 m above the floor.
    cx=(252,770,1285.5,251.5,769,1285.5)[k];down=k>2;floor=1029.5 if down else 551;m=Module(k,'janelas_a',bay(cx,floor,186),[(int(cx)-150,560 if down else 70,int(cx)+150,582 if down else 106)])
    if k in(0,1,2,3):
        x,y={0:(0,0),1:(517.5,0),2:(1033.5,0),3:(0,477)}[k];b=lambda x0,y0,x1,y1:(x0+x,y0+y,x1+x,y1+y)
        m.opening(b(92,117,412,373),b(98,123,406,373));m.glass(b(109.5,137.5,249,359),b(258.5,137.5,398,359));m.sill(b(85,373,419,380))
        low=279 if k==2 else 137.5
        if k!=1:m.calm(.72,b(109.5,low,249,359),b(258.5,low,398,359))
        for q in(b(249,128,258,369),):m.set(q,FIXED,-.10)
    if k==3:
        m.set((177,865,348,974),FIXED,.28);m.relief((180,868,346,972),.05,4)
        for q in((195,974,209,1003),(315,974,329,1003)):m.set(q,FIXED,.12)
        im=Image.new('L',(CELL,CELL));ImageDraw.Draw(im).line([m.px(*p) for p in((391,858),(391.5,885),(387,906),(377,920),(363,928),(348,930))],fill=255,width=11,joint='curve');p=np.asarray(im)>0;m.kind[p]=FIXED;m.h[p]=.05;m.inside|=p
    if k in(4,5):
        x=0 if k==4 else 517;b=lambda x0,y0,x1,y1:(x0+x,y0,x1+x,y1);m.set(b(606,591,932,851),FIXED,-.01);m.set(b(606,591,932,614),FIXED,.03);m.sill(b(601,850,937,859),.05)
        m.set(b(620,616,919,850 if k==4 else 739),FIXED,-.05);m.relief(b(620,618,919,850 if k==4 else 736),.05,4)
        if k==5:m.set((1136,739,1434,850),FIXED,-.09);m.glass((1140,742,1281.5,835),(1290.5,742,1429.5,835))
    return m.finish(54 if k==3 else 36)

def openings(k):
    crop={6:bay(274,557,184),7:bay(768,533,197),24:bay(1260,535,195),25:bay(267,1021,214),26:bay(753.5,1019,190),23:bay(1263,1018,190)}[k]
    white={6:(150,60,400,140),7:(400,60,520,400),24:(1100,60,1420,105),25:(20,600,130,980),26:(420,600,515,980),23:(1080,500,1450,540)}[k];m=Module(k,'servico_a',crop,[white])
    if k==6:m.opening((218,156,331,281),(221,161,328,281),-.06);m.glass((229,169,320,198),(229,206,320,237),(229,245,320,274),h=-.05);m.sill((214,281,334,290))
    if k==7:
        m.set((537,58,999,412),FIXED,-.02)
        for i in range(11):
            for j in range(8):x,y=544.5+i*41.75,66+j*43.7;m.funnel((x-3,y-3,x+31,y+33),(x+3,y+3,x+24,y+26),-.02,-.12)
    if k==24:
        m.opening((1105,114,1412,335),(1111,119,1407,335));m.glass((1115,125,1250,324),(1266,125,1401,324));m.sill((1102,335,1418,345))
        # The grille, by its white paint.
        m.calm(.5,(1115,125,1130,324),(1382,125,1401,324))
        for x in(1156,1294):
            for y in(150,258):m.cue((x,y,x+59,y+(62 if y<200 else 44)),lambda p:light(p)>104,.03,0)
        for i in range(10):m.set((1131+i*27.45,117,1134.6+i*27.45,334),FIXED,.03);m.flat[m.at((1131+i*27.45,117,1134.6+i*27.45,334))]=False
    if k==25:
        m.opening((146,550,388,1006),(150,554,386,1004),-.10);m.set((219,562,381,1000),FIXED,-.13);m.glass((161,571,208,776),(161,786,208,976))
        for q in((243,587,357,787),(243,820,357,937)):m.funnel(q,(q[0]+9,q[1]+9,q[2]-9,q[3]-9),-.13,-.145)
        m.set((145,1006,389,1022),FIXED,.12)
    if k==26:
        m.opening((525,553,982,1020),(528,559,979,1020),-.07);m.relief((530,566,976,1016),.07,6)
        for q in((818,629,937,634),(817,629,821,1012),(934,629,938,1012)):m.h[m.at(q)]=-.045
    if k==23:
        m.opening((1037,549,1490,1019),(1045,559,1479,1019),-.10)
        for y in(621.5,697.5,773.5,849.5,926.5):m.h[m.at((1046,y-1.6,1479,y+1.6))]=-.115
    return m.finish()

def balconies(k):
    cx,y=((259.5,0),(767,0),(1280.5,1),(260.5,494))[k-8];x=1.5*168.5;m=Module(k,'varandas_a',(cx-x,511-505.5,cx+x,511) if k<11 else (cx-x,578-(85-5.5)*403/413,cx+x,981+13*403/413),[(int(cx)-200,(540 if k==11 else 40),int(cx)+200,(572 if k==11 else 80))])
    hole,frame,panes,sill={8:((33,85,486,494),(38,92,482,492),(47.5,187,195,331,339,473),(31,490,488,498)),9:((540,84,994,494),(546,92,989,492),(554.5,691,699,837,846,980),(538,491,996,499)),
     10:((1051,85,1509,495),(1057,92,1504,493),(1066,1203,1212,1355,1363,1497),(1050,491,1512,499)),11:((32,578,489,976),(40,585,485,973),(49,188,199,333,341,478),(31,974,491,981))}[k]
    top,low=(594,960) if k==11 else (101,480);m.opening(hole,frame,-.09);m.glass(*[(panes[i],top,panes[i+1],low) for i in(0,2,4)],h=-.12);m.sill(sill)
    if k in(8,11):m.calm(.88 if k==8 else .7,*[(panes[i]+1,top+1,panes[i+1]-1,low-1) for i in(0,2,4)],r=20)
    if k==10:
        thing=lambda p:(light(p)>62)|(coloured(p)>26);m.cue((1074,304,1325,480),thing,.05);m.cue((1300,296,1482,480),thing,.08)
    return m.finish(24,.85)

def office_edit(a):
    # The one pane that stood open would mark every bay it repeats on: closed with its neighbour's picture, turned round.
    a[104:346,1230:1337]=a[104:346,1425:1532][:,::-1];return a
def offices(k):
    x0={12:5,13:516.5,14:1027,15:5}[k];sy=168. if k<15 else 174.6;floor=353+.93*sy if k<15 else 880+.93*sy;top,low,head,sill=(116,339,101,353) if k<15 else (632,863,618,880)
    m=Module(k,'escritorios_a',(x0,floor-3*sy,x0+504,floor),[(int(x0)+10,380,int(x0)+490,500) if k<15 else (10,900,500,1010)],office_edit)
    m.funnel((x0-60,head,x0+564,sill),(x0-59,head+7,x0+563,sill-1),0,-.06);m.set((x0-1,head+7,x0+505,sill-9),FIXED,-.06);m.sill((x0-1,sill-9,x0+505,sill),.04)
    panes={12:(14.5,99,112,203,215.5,299.5,312.5,402,414,499),13:(524.5,610,622,713,725,809,821.5,913,925.5,1012),14:(1039.5,1122,1134,1226,1236,1327,1336.5,1425,1436.5,1523),15:(14.5,99,112,203,215.5,299,311.5,403,414.5,499)}[k]
    m.glass(*[(panes[i],top,panes[i+1],low) for i in range(0,10,2)],h=-.08);return m

def concrete(k):
    if k==16:
        m=Module(k,'escritorios_a',(517,521.5,1015,1002.5),[(530,515,1000,533)])
        for x0,x1,u0,u1 in((528,674,545,663),(693,839,707,826),(859,1006,870,990)):
            for y0,y1,v0,v1 in((537,747,558,741),(768,996,781,979)):
                m.funnel((x0,y0,x1,y1),(u0,v0,u1,v1),0,-.28);m.set((u0-1,v0,u1+1,v1),FIXED,-.28);m.glass((u0+2,v0+9,u1-1.5,v1-5 if y0<700 else v1-9),h=-.32)
    else:
        # (the last post is cut by the sheet's edge: its missing half is the middle post's)
        m=Module(k,'escritorios_a',(1017,519,1549,1015),[(1040,515,1530,538)]);p=m.photo;w=int(round(16*CELL/532));q=int(round((1283-1017)*CELL/532));p[:,CELL-w:]=p[:,q-w:q]
        for x0,x1 in((1028,1272),(1294,1535)):
            m.funnel((x0,541,x1,1002),(x0+8,559,x1-7,1001),0,-.3);m.glass((x0+10,559,x1-9,990),h=-.32)
            for x in((1158,1162) if x0<1100 else (1429,1434),):m.set((x[0],559,x[1],990),FIXED,-.3);m.flat[m.at((x[0],559,x[1],990))]=False
            for i in range(10):y=578+i*45.75;m.set((x0,y,x1+(1 if x1<1500 else 2),y+14),WALL,0);m.funnel((x0,y,x1,y+4),(x0,y+3.5,x1,y+3.7),-.08,0);m.flat[m.at((x0,y,x1+2,y+14))]=False
    m.photo=np.clip(m.photo,0,250);return m

def curtain_edit(a):
    """The three-pane bay beside the two-pane one: its open awning closed, its blues brought to the other's, and the same
    rail and opaque band at the slab, so floors of either run on."""
    a[:4]=a[4]
    for x0,x1 in((682,692),(846,857)):a[517:616,x0:x1]=a[620:719,x0:x1]
    a[519:1016,690:848]=scaled(a[614:1016,690:848],(158,497));goal=a[520:866,10:250].mean((0,1))
    for (x0,x1),k in(((519,684),.93),((690,849),.86),((855,1019),1.04)):p=a[517:1017,x0:x1];p*=(goal*k/p.mean((0,1)))**.8
    band=a[880:1014,10:250].mean((0,1))
    for x0,x1 in((519,684),(690,849),(855,1019)):p=a[878:1017,x0:x1];p[:]=p*.45+band*.55*(p.mean()/a[880:1014,10:250].mean())**.3;a[866:880,x0:x1]=scaled(a[866:880,20:240],(x1-x0,14))
    return a
def curtains(k):
    m=Module(k,'terreo_a',(3.5,513.5,511.5,1020) if k==18 else (515.5,513.5,1021.5,1020),[(60,20,460,50)],curtain_edit);x0,x1=m.crop[0],m.crop[2];m.set((x0-1,513,x1+1,1021),FIXED,.04)
    for a,b in(((8,253.5),(261.5,504.5)) if k==18 else ((519.5,683),(690.5,848),(855.5,1018))):m.glass((a,517.5,b,868.5),(a,877.5,b,1016),h=0)
    return m

def ground(k):
    cx,floor,scale={20:(258.5,507,166),21:(768,509,168),22:(1282,511,178)}[k];m=Module(k,'terreo_a',bay(cx,floor,scale),[(60,20,460,50) if k==20 else (560,20,980,50) if k==21 else (1030,40,1050,470)],curtain_edit)
    if k==20:m.opening((41,58,476,508),(47,64,470,508),-.06);m.relief((48,66,469,488),.10,5);m.set((47,489,470,505),FIXED,-.04)
    if k==21:
        m.opening((541,57,996,510),(545,61,992,510),-.10);m.glass((549.5,66,665,129),(672,66,864.5,129),(872,66,987.5,129),(550,139.5,707.5,493),(723,147,854,493),(872.5,139.5,987.5,493));m.set((717,300,733,344),FIXED,-.08)
    if k==22:
        m.set((1057,9,1508,512),FIXED,.03);m.funnel((1099,55,1463,503),(1106,62,1456,501),.03,-.16);m.set((1106,62,1456,501),FIXED,-.2);m.glass((1132,88,1267,116),(1291,88,1434,116),(1133,136,1267,317),(1291,136,1431,317),(1133,328.5,1267,469),(1291,328.5,1431,469),h=-.24)
        for i in range(7):
            for x in(1123+i*21.05,1302+i*21.5):m.set((x-.3,72,x+3.6,489),FIXED,-.08)
        for q in((1270,60,1285,503),(1277,270,1296,314),(1103,486,1458,492),(1103,62,1458,72),(1102,60,1111,502),(1448,60,1458,502)):m.set(q,FIXED,-.07)
        m.flat[m.kind!=GLASS]=False
    return m.finish(24)

def module(k):return (windows if k<6 else openings if k in(6,7,23,24,25,26) else balconies if k<12 else offices if k<16 else concrete if k<18 else curtains if k<20 else ground)(k)

def join(a,axis,n=14):
    """Two facing edges brought to one value, the difference dying away over n pixels: the module continues in its copies."""
    a=np.moveaxis(a,axis,0).copy();d=(a[-1]-a[0])/2;w=(1-np.arange(n)/n)**2;w=w.reshape((-1,)+(1,)*(a.ndim-1));a[:n]+=d*w;a[-n:]-=(d*w)[::-1];return np.moveaxis(a,0,axis)

def offices_joined():
    """The ribbon windows run on from bay to bay: all four take the posts of the first at both ends."""
    cells={k:offices(k) for k in(12,13,14,15)};first=cells[12];first.photo=join(first.photo,1,8);n=13
    for k,m in cells.items():
        if k>12:
            x=np.arange(CELL);w=np.where(first.inside,np.clip((n+3-x)/4,0,1),np.clip((44-x)/40,0,1));w=np.maximum(w,w[:,::-1]);m.photo=m.photo*(1-w[...,None])+first.photo*w[...,None]
            w=(w>.5)&first.inside;m.kind=np.where(w,first.kind,m.kind);m.h=np.where(w,first.h,m.h);m.flat=np.where(w,first.flat,m.flat)
        m.finish(40,.85,True)
    return cells

# --- The surfaces: built from the photographs' own pieces, so they are seamless and no piece returns beside itself.
class Surface:
    def __init__(s,rgb,h,kind):s.photo=rgb;s.h=h;s.kind=np.full((CELL,CELL),kind);s.flat=np.zeros((CELL,CELL),bool)
def wrapped(a,n,axis):
    """Seamless by melting the last n lines into the first, keeping the grain's strength."""
    a=np.moveaxis(a,axis,0);w=np.linspace(0,1,n).reshape((-1,)+(1,)*(a.ndim-1));m=(a[:n].mean((0,1))+a[-n:].mean((0,1)))/2 if a.ndim==3 else (a[:n].mean()+a[-n:].mean())/2;L=len(a);head=(a[:n]-m)*np.sqrt(w)+(a[L-n:]-m)*np.sqrt(1-w)+m;return np.moveaxis(np.concatenate([head,a[n:L-n]]),0,axis)
def plaster_surface():
    a=sheet('reboco')[8:-8,8:-8]
    # The broad blotches go (they would mark the 6 m tile) and the strongest stains are held back.
    low=blur(a,60);a=a/low*low.mean((0,1));a=wrapped(wrapped(a,150,0),150,1);L=light(a);mid=blur(L,7,True)-blur(L,70,True);soft=np.tanh(mid/11)*13;a=a*((L-mid+soft)/L)[...,None]
    rgb=scaled(a,(CELL,CELL));rgb*=WALL_TONE/rgb.mean((0,1));L=light(rgb);return Surface(rgb,(L-blur(L,6,True))*.00045,WALL)
def pastilha():
    N=64;T=16;a=sheet('pastilha');r=np.random.default_rng(28);pitch=1254/40;tiles=[]
    for j in range(1,39):
        for i in range(1,39):x,y=i*pitch,j*pitch+.6;t=scaled(a,(T,T),(x,y,x+pitch,y+pitch));tiles.append((float(light(t)[3:13,3:13].std()),t))
    tiles.sort(key=lambda v:v[0]);clean=[t for _,t in tiles[:1250]];worn=[t for _,t in tiles[1250:1400]];page=np.zeros((N*T,N*T,3))
    for j in range(N):
        for i in range(N):kin=worn if r.random()<.03 else clean;page[j*T:(j+1)*T,i*T:(i+1)*T]=kin[int(r.integers(len(kin)))]*(1+r.normal(0,.022))
    rgb=scaled(page,(CELL,CELL));rgb*=WALL_TONE/rgb.mean((0,1));g=np.arange(CELL)%8;g=(g==0)|(g==7);h=np.where(g[:,None]|g[None],-.0022,0.);return Surface(rgb,h,WALL)
def brick():
    a=sheet('tijolo_baiano');r=np.random.default_rng(29);I,J,w,h=10,14,157,96;ys=(5.5,101,196,291,386,481,576,672,769,866,961,1056,1150.5,1248);bricks=[]
    for j in range(13):
        first=(2+156.7,74,2+156.7,74,157,80,158,74,2+156.7,74,157,80,158)[j]
        for i in range(7):
            x=first+i*156.7
            if x+157<1254:bricks.append(scaled(a,(w,h),(x,ys[j],x+156.7,min(1254,ys[j+1]))))
    order=[];n=len(bricks)
    while len(order)<I*J:p=r.permutation(n);order+=[int(v) for v in p]
    page=np.zeros((J*h,I*w,3))
    for j in range(J):
        for i in range(I):
            t=bricks[order[j*I+i]]*(1+r.normal(0,.05));x=i*w+(j%2)*(w//2);c=np.arange(x,x+w)%(I*w);page[j*h:(j+1)*h][:,c]=t
    L=light(page)[...,None];mortar=blur(np.clip(1-(coloured(page)-26)/36,0,1),1,True);page=(L+(page-L)*.8)*(1+(np.array((.95,1.03,.93))-1)*(1-mortar[...,None]));L=L[...,0];high=(1-mortar)*.009+np.clip(L-blur(L,4,True),-40,40)*.00008
    return Surface(scaled(page,(CELL,CELL)),scaled(high,(CELL,CELL)),FIXED)
def roof_tiles():
    a=sheet('telha_ceramica');r=np.random.default_rng(30);I,J,w,h=14,8,98,178;x0=91.5;lips=(11,188.5,365.5,543,720,899.5,1078);top=20;pieces=[]
    # A tile ends in a curved lip: each piece is cut along its own lip and the one above.
    u=(np.arange(w)+.5)-w/2;lip=np.where(np.abs(u)<42,-16*(1-(np.abs(u)/42)**2.1),0)+2.5
    for j in range(1,6):
        for i in range(11):
            t=scaled(a,(w,h+2*top),(x0+i*97.75,lips[j]-top,x0+(i+1)*97.75,lips[j+1]+top));grey=(coloured(t)[20:-20,10:-10]<62)&(light(t)[20:-20,10:-10]>105);pieces.append((float(grey.mean()),t))
    pieces.sort(key=lambda v:v[0]);tiles=[t for _,t in pieces];page=np.zeros((J*h,I*w,3));order=[]
    while len(order)<I*J:order+=[int(v) for v in r.permutation(41)]
    spotted=set(int(v) for v in r.permutation(I*J)[:16]);yy=np.arange(-top,h+top)[:,None];alpha=np.clip(yy-lip+.5,0,1)*np.clip(h+lip-yy+.5,0,1);total=np.zeros((J*h,I*w,1))
    for j in range(J):
        for i in range(I):
            q=j*I+i;t=tiles[41+int(r.integers(14))] if q in spotted else tiles[order[q]];rows=np.arange(j*h-top,(j+1)*h+top)%(J*h);t=t*(1+r.normal(0,.045));np.add.at(page,(rows[:,None],np.arange(i*w,(i+1)*w)[None]),t*alpha[...,None]);np.add.at(total,(rows[:,None],np.arange(i*w,(i+1)*w)[None]),alpha[...,None])
    page/=np.maximum(total,1e-3);L=light(page)[...,None];page=(L+(page-L)*.78)*.86
    barrel=np.where(np.abs(u)<42,.05*np.sqrt(np.clip(1-(u/44)**2,0,1)),-.012);v=((np.arange(h)[:,None]-lip)%h)/h;high=np.tile(barrel[None]+v*.016,(J,I));return Surface(scaled(page,(CELL,CELL)),scaled(high,(CELL,CELL)),FIXED)
def corrugated():
    a=sheet('fibrocimento');r=np.random.default_rng(31);valley=np.array((69,152,241,323,408,495,580,668,752,838,921,1007,1097,1182),float);crest=(valley[1:]+valley[:-1])/2;N=17;w=74;m=6
    strips=[scaled(a,(w+2*m,1254),(crest[i]-m,0,crest[i+1]+m,1254)) for i in range(12)];order=[int(v) for v in r.permutation(12)];order+=[v for v in (int(q) for q in r.permutation(12)) if v not in(1,6,11,order[-1],order[0])][:N-12]
    page=np.zeros((1254,N*w,3));total=np.zeros((1,N*w,1));k=np.clip((np.arange(w+2*m)+.5)/(2*m),0,1);k=np.minimum(k,k[::-1])[None,:,None]
    for i,q in enumerate(order):c=np.arange(i*w-m,(i+1)*w+m)%(N*w);s=strips[q];page[:,c]+=s/light(s).mean()*158*k;total[:,c]+=k
    page=wrapped(page/total,90,0);rgb=scaled(page,(CELL,CELL));x=(np.arange(CELL)+.5)/CELL*N;wave=.026*np.cos(2*np.pi*x);line=(625-45)/(1254-90)*CELL-1.3*np.cos(2*np.pi*x)*1.6;y=np.arange(CELL)[:,None]+.5;d=(y-line)%CELL/CELL
    return Surface(rgb,wave[None]+(d-.5)*.012,FIXED)

def normals(h,flat,wrap):
    """From a height in metres: the steps rounded over a couple of pixels and never steeper than about 55 degrees; panes stay flat."""
    n=np.pad(h,8,mode='wrap' if wrap else 'edge')
    for _ in range(2):n=(np.roll(n,1,0)+n*2+np.roll(n,-1,0))/4;n=(np.roll(n,1,1)+n*2+np.roll(n,-1,1))/4
    gx=(np.roll(n,-1,1)-np.roll(n,1,1))/2*PX;gy=(np.roll(n,1,0)-np.roll(n,-1,0))/2*PX;s=np.hypot(gx,gy);k=np.minimum(1,1.4/np.maximum(s,1e-9));gx,gy=gx*k,gy*k;L=np.sqrt(gx*gx+gy*gy+1)
    keep=1-shrink(flat,2)[...,None];return np.stack([-gx/L,-gy/L],-1)[8:-8,8:-8]*keep

def cells():
    ribbon=offices_joined()
    for k in range(27):
        m=ribbon[k] if k in ribbon else module(k)
        if k in(16,17,18,19):m.photo=join(join(m.photo,1),0)
        yield m
    for f in(plaster_surface,pastilha,brick,roof_tiles,corrugated):yield f()

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--conferir',type=Path);args=ap.parse_args()
    colour=np.zeros((4*CELL,8*CELL,3),np.uint8);data=np.zeros_like(colour);byte=lambda a:np.clip(a,0,255).round().astype(np.uint8)
    for k,c in enumerate(cells()):
        sl=np.s_[k//8*CELL:(k//8+1)*CELL,k%8*CELL:(k%8+1)*CELL];colour[sl]=byte(c.photo);data[sl]=byte(np.concatenate([normals(c.h,c.flat,k>26)*.5+.5,c.kind[...,None]],-1)*255)
    for name,a,q,qp in(('fachadas',colour,88,84),('fachadas_mapa',data,88,86)):
        im=Image.fromarray(a);im.save(OUT/f'{name}_v1.webp',quality=q,method=6);im.resize((4*CELL,2*CELL),Image.BOX).save(OUT/f'{name}_v1_p.webp',quality=qp,method=6)
        for f in(f'{name}_v1.webp',f'{name}_v1_p.webp'):print(f,round((OUT/f).stat().st_size/1024),'KB')
    if args.conferir:check(args.conferir)

def check(folder):
    """What the game will read, to be looked at: the sheet, its data, and a wall of random modules in three paints."""
    folder.mkdir(parents=True,exist_ok=True);n=CELL//2;read=lambda f:np.asarray(Image.open(OUT/f'{f}_v1.webp').convert('RGB').resize((8*n,4*n),Image.BOX))
    colour,data=read('fachadas'),read('fachadas_mapa');save=lambda a,n:Image.fromarray(np.clip(a,0,255).astype(np.uint8)).save(folder/n,quality=90)
    save(colour,'folha.jpg');save(data,'folha_mapa.jpg');tone=np.float32(WALL_TONE/255);r=np.random.default_rng(5);linear=lambda c:np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4);coded=lambda c:np.where(c<=.0031308,c*12.92,1.055*np.maximum(c,1e-9)**(1/2.4)-.055)
    def lit(ids,paint):
        cell=lambda a,k:a[k//8*n:(k//8+1)*n,k%8*n:(k%8+1)*n].astype(np.float32);c=np.concatenate([np.concatenate([cell(colour,k) for k in row],1) for row in ids]);d=np.concatenate([np.concatenate([cell(data,k) for k in row],1) for row in ids])/255
        wall=np.clip(d[...,2:]*2-1,0,1);base=linear(c/255);base=base*(1-wall)+base/linear(tone)*linear(np.array(paint,np.float32)/255)*wall;v=d[...,:2]*2-1;z=np.sqrt(np.clip(1-(v**2).sum(-1),0,1));sun=np.array((-.45,.55,.70),np.float32);sun/=np.linalg.norm(sun)
        shade=.45*(.75+.25*v[...,1])+np.clip(v[...,0]*sun[0]+v[...,1]*sun[1]+z*sun[2],0,1);return coded(np.clip(base*shade[...,None],0,1))*255
    homes=[0,0,1,1,2,3,4,5,6,8]
    for i,p in enumerate(((226,214,190),(190,150,120),(150,172,186))):save(lit([[int(v) for v in r.choice(homes,8)] for _ in range(8)],p),f'parede_{i}.jpg')
    shops=[[int(v) for v in r.choice([12,13,14,15],4)] for _ in range(2)]
    save(lit(shops+[[16,16,17,17],[18,18,19,19],[8,9,10,11],[20,21,22,23],[24,25,26,7]],(222,216,204)),'familias.jpg')
    save(np.concatenate([lit([[k]*3]*3,(222,216,204)) for k in(27,28,29,30,31)],1),'superficies.jpg')
if __name__=='__main__':main()
