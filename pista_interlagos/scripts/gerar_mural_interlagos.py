"""The giant mural of Interlagos (teste/interlagos-mural.js): composes the game's own drawing of it, 225 m by 8.17 m, from the
pieces of geracoes_jogo/v11_mural_interlagos (prompts beside them) and writes, to the contract the wall reads:
  teste/assets/texturas/mural_interlagos_v1.webp    4096 x 2048, four rows of 512: row r (0 at the top) carries the strip from
                                                    r/4 to (r+1)/4, from the south end (left, seen from the track) to the north
  teste/assets/texturas/mural_interlagos_v1_p.webp  the same at half the size (levels baixo and medio, phones)
In each row the content fills x 16..4080 and y 8..504; around it the edge pixels stretched, and at the inner row ends the
strip's real neighbours, so the joins never show. Deterministic: the same pieces give the same files.
  python gerar_mural_interlagos.py [--conferir folder]"""
from pathlib import Path
import argparse
import numpy as np
from PIL import Image,ImageChops,ImageDraw,ImageFilter,ImageOps

HERE=Path(__file__).resolve().parent.parent
PIECES=HERE.parent/'geracoes_jogo'/'v11_mural_interlagos'
OUT=HERE/'teste'/'assets'/'texturas'
LENGTH,HEIGHT=225.0,8.17
ROW,ROWS,SIDE,EDGE=4064,4,16,8
# The strip is drawn with square pixels and squeezed to the row's 496 at the end.
W=ROW*ROWS;PX=W/LENGTH;H=round(HEIGHT*PX)

# The pieces from back to front, in metres from the south end. A portrait (P) is placed by its whole picture: where its left
# edge stands, its width, and how far its bottom edge is above the wall's foot (below it when negative: the faces are cut at
# the hair and the chin, as on the real wall). The city's pieces (C) are placed by what is drawn in them, so they stand on
# the ground. 'turn' leans it (degrees, to the left), 'flip' mirrors it, 'box' takes a part of it (fractions of the picture:
# left, top, right, bottom), 'tall' stretches its height, 'mound' lets it sink into the ground at its two ends (bushes: metres,
# left and right), 'leafy' ends it there, and at its foot, in single leaves (trees), 'less' takes a polygon out of it, 'far'
# fades it into the sky (0-1), 'colour' and 'light' keep that much of its colour and its light: the city stays quiet behind
# the people; 'tint' multiplies its red, green and blue.
P=lambda name,x,width,foot=0,**more:dict(name=name,x=x,width=width,foot=foot,**more)
C=lambda name,x,width,foot=0,**more:P(name,x,width,foot,drawn=True,**{'colour':.92,**more})
#
# The bank buries the wall's foot at the two ends (pit-lane.js, muralPlan: 5.9 m of it at 0, 3.3 at 13, 1.5 at 20, none from
# 22 to 197, 1 at 205, 2.4 at 211, 4.4 at 225). So the eight people stand between 20 and 200 m, whole, and the ends keep what
# can stand on a hill: the Pateo do Collegio, which the city did begin on, and the Oca with its park.
SCENE=[
 # the city's trees behind it all
 C('arvores3',-.8,6.4,3.9,leafy=(0,0,.5)),
 C('arvores4',5.6,4.3,2.7,box=(.44,0,1,1),less=[(0,0),(.17,0),(.17,.3),(.13,.335),(.11,.4),(.09,.43),(.01,.48),(.01,.505),(.12,.51),(.2,.565),(.3,.6),(.4,.62),(.41,1),(0,1)],leafy=(0,0,.5)),
 C('arvores',32.4,9.4,-1.6,flip=True,leafy=(1,1)),
 C('arvores2',50.8,7.2,-.5,box=(.3,0,1,1),flip=True),
 C('arvores4',74.0,5.0,-.3,box=(0,0,.53,1),less=[(.815,.5),(.8,.43),(.83,.415),(.845,.385),(.87,.392),(.885,.37),(.91,.375),(.92,.35),(.945,.353),(.95,.325),(1,.318),(1,1),(.815,1)]),
 C('arvores3',99.8,3.9,-.3,box=(.47,.36,.82,1),leafy=(0,.7)),
 C('arvores',125.4,8.0,-.6,box=(0,0,.62,1),leafy=(0,1)),
 C('arvores4',156.0,12.2,-.9,flip=True,far=.12),
 C('arvores3',179.0,7.2,-.5,box=(.47,.36,1,1),far=.06),
 C('palmeiras',211.8,8.4,2.4,leafy=(0,.4,.5)),
 # the landmarks
 C('pateo',10.5,8.8,2.3),
 C('se',53.7,10.8),
 C('pacaembu',76.8,10.9),
 C('masp',102.2,13.4),
 C('municipal',130.2,11.4,tint=(1.13,.99,.81)),
 C('bandeiras',158.5,11.9,.35),
 C('oca',200.9,10.6,1.9,leafy=(0,0,.25)),
 # bushes along the foot, in the gaps
 C('mata2',12.6,7.6,1.35,mound=(2,1.5),leafy=(0,0,.5)),
 C('mata',30.8,10.6,-1.4,mound=(2.5,2)),
 C('mata',50.6,7.0,-.1,flip=True,mound=(1,2)),
 C('mata2',99.6,5.2,-.3,mound=(1.5,1.8)),
 C('mata',152.4,8.4,-.35,flip=True,mound=(1,2.6)),
 C('mata2',161.8,9.4,-.75,mound=(3,1)),
 C('mata2',180.4,6.8,.25,flip=True,mound=(1,2.5)),
 C('mata2',207.6,7.4,1.5,flip=True,mound=(2,1.5),leafy=(0,0,.5)),
 C('mata2',215.8,8.0,2.5,mound=(2,3.4),leafy=(0,0,.5)),
 # the people
 P('wilson',20.2,13.7,-.9,light=.92),
 P('bandeira',33.8,7.9,2.0,turn=12),
 P('senna',39.6,14.9,-1.18),
 P('piquet',63.2,14.9,-1.18),
 P('emerson',87.2,14.9,-1.18),
 P('pace',115.0,14.9,-1.18,colour=1.14,light=1.05),
 P('barrichello',140.8,14.9,-1.18),
 P('massa',170.0,14.3,-.78),
 P('landi',186.2,13.3,-.12,less=[(0,.6),(.004,.68),(.012,.78),(.022,.9),(.03,1),(0,1)]),
 # and bushes over the edges where a shoulder leaves its picture, and under the names
 C('mata',58.8,7.2,-.05,mound=(2,2.4)),
 C('mata2',74.8,5.0,-.45,mound=(1.5,1.5)),
 C('mata2',183.8,4.6,-.1,mound=(1.6,1.4)),
 C('mata',194.6,11.0,-.6,flip=True,mound=(2,1.5)),
]
# The painted hills at the two ends, the bank going on up the wall: metres from the south end and height.
HILLS=[[(-1,5.7),(4,4.75),(9,3.75),(14,2.9),(18,2.45),(20.5,1.7),(24,.5),(27,-.3)],[(193,-.3),(196,.4),(199,1.3),(201.5,2.1),(206,2.35),(211,2.75),(216,3.3),(221,3.95),(226,4.7)]]
# The names, in metres: where each begins and how far its foot is above the wall's; the letters' height in metres. Each low at
# a corner of its portrait, on the dark of the bushes or the clothes, off the face, and high enough
# for the run-off's barrier not to hide it from a car close by.
NAMES=[
 ('WILSON',34.0,1.5,.46),('FITTIPALDI',34.2,.84,.46),
 ('SENNA',53.6,.95,.58),
 ('PIQUET',60.8,.95,.58),
 ('EMERSON',100.5,1.55,.46),('FITTIPALDI',100.7,.89,.46),
 ('PACE',116.0,.95,.6),
 ('BARRICHELLO',154.45,.95,.5),
 ('MASSA',182.5,.95,.56),
 ('CHICO LANDI',197.3,1.0,.56),
]
NAME_COLOUR=(238,231,212)

# The names' letters, the strokes of a flat brush: points in a box one high, y from the top, and how wide the letter is.
LETTERS={
 'A':(.72,[[(0,1),(.34,0)],[(.34,0),(.72,1)],[(.12,.66),(.6,.64)]]),
 'B':(.6,[[(.04,0),(.02,1)],[(.0,.02),(.38,.02),(.52,.14),(.5,.34),(.34,.46),(.05,.47)],[(.05,.47),(.42,.49),(.6,.64),(.57,.86),(.38,.99),(.0,.99)]]),
 'C':(.64,[[(.62,.14),(.46,.01),(.24,.02),(.06,.22),(0,.52),(.08,.82),(.27,.99),(.48,.98),(.64,.84)]]),
 'D':(.66,[[(.04,0),(.02,1)],[(-.02,.02),(.32,.03),(.56,.2),(.65,.5),(.56,.8),(.3,.98),(-.02,.99)]]),
 'E':(.54,[[(.05,0),(.02,1)],[(.0,.02),(.53,0)],[(.05,.48),(.44,.46)],[(.0,.99),(.54,.97)]]),
 'F':(.52,[[(.05,0),(.02,1.02)],[(.0,.02),(.52,0)],[(.05,.49),(.42,.47)]]),
 'H':(.66,[[(.04,0),(.02,1)],[(.64,-.01),(.62,1.01)],[(.03,.5),(.63,.47)]]),
 'I':(.1,[[(.06,0),(.04,1)]]),
 'L':(.5,[[(.05,0),(.02,.98)],[(.0,.98),(.5,.96)]]),
 'M':(.84,[[(.02,1),(.1,0)],[(.1,0),(.42,.74)],[(.42,.74),(.74,0)],[(.74,0),(.84,1)]]),
 'N':(.68,[[(.04,1),(.05,0)],[(.05,0),(.63,.99)],[(.63,1),(.65,0)]]),
 'O':(.74,[[(.4,0),(.16,.08),(.01,.36),(.03,.7),(.2,.95),(.42,.99),(.64,.86),(.74,.54),(.68,.22),(.5,.03),(.34,.01)]]),
 'P':(.56,[[(.05,0),(.02,1.02)],[(.0,.02),(.36,.02),(.55,.16),(.53,.38),(.34,.53),(.05,.54)]]),
 'Q':(.76,[[(.4,0),(.16,.08),(.01,.36),(.03,.7),(.2,.95),(.42,.99),(.64,.86),(.74,.54),(.68,.22),(.5,.03),(.34,.01)],[(.44,.7),(.8,1.08)]]),
 'R':(.62,[[(.05,0),(.02,1)],[(.0,.02),(.36,.02),(.54,.15),(.52,.35),(.34,.49),(.05,.5)],[(.28,.5),(.62,1)]]),
 'S':(.56,[[(.53,.12),(.38,0),(.18,.02),(.04,.16),(.06,.34),(.24,.46),(.42,.56),(.55,.72),(.5,.9),(.32,1),(.12,.97),(0,.85)]]),
 'T':(.62,[[(.0,.03),(.62,0)],[(.32,.02),(.3,1.02)]]),
 'U':(.64,[[(.03,0),(.02,.64),(.12,.9),(.32,.99),(.52,.9),(.62,.64),(.63,0)]]),
 'W':(.94,[[(0,0),(.22,1)],[(.22,1),(.46,.24)],[(.46,.24),(.7,1)],[(.7,1),(.94,-.01)]]),
}

def noise(rng,shape,cell):
    """Soft noise, -1 to 1, with spots of about cell pixels (or (across, down))."""
    cx,cy=cell if isinstance(cell,tuple) else (cell,cell);h,w=shape
    g=rng.random((max(2,int(h/cy)+2),max(2,int(w/cx)+2)),np.float32)*2-1
    return np.asarray(Image.fromarray(g).resize((w,h),Image.BICUBIC))

def piece(p,rng):
    """The cut-out at its size on the wall, with where it goes."""
    im=Image.open(PIECES/f"{p['name']}.jpg").convert('RGB');cut=Image.open(PIECES/f"{p['name']}_recorte.png").convert('L')
    if p.get('box'):
        l,t,r,b=p['box'];part=(round(l*im.width),round(t*im.height),round(r*im.width),round(b*im.height));im,cut=im.crop(part),cut.crop(part)
    if p.get('less'):
        # (a neighbour's branch out of the way, or the picture's straight edge made the outline of an arm)
        less=Image.new('L',cut.size,255);ImageDraw.Draw(less).polygon([(x*cut.width,y*cut.height) for x,y in p['less']],fill=0)
        cut=ImageChops.multiply(cut,less.filter(ImageFilter.GaussianBlur(1.5)))
    if p.get('drawn'):part=cut.point(lambda v:255 if v>60 else 0).getbbox();im,cut=im.crop(part),cut.crop(part)
    im.putalpha(cut)
    if p.get('flip'):im=ImageOps.mirror(im)
    size=(round(p['width']*PX),round(p['width']*PX*im.height/im.width*p.get('tall',1)))
    # (resized and turned with the colours weighed by the cut, so no edge brings in what was outside it)
    im=im.convert('RGBa').resize(size,Image.LANCZOS)
    x,y=p['x']*PX,H-p['foot']*PX-size[1]
    if p.get('mound'):
        # Its two ends sink column by column, so a clump of bushes ends round and not where its picture did.
        a=np.asarray(im).copy();n=a.shape[1];i=np.arange(n)
        for ends,m in ((i,p['mound'][0]),(n-1-i,p['mound'][1])):
            if not m:continue
            t=np.clip(ends/(m*PX),0,1);down=((1-np.sqrt(1-(1-t)**2))*a.shape[0]).round().astype(int)
            for c in np.nonzero(down)[0]:a[down[c]:,c]=a[:a.shape[0]-down[c],c];a[:down[c],c]=0
        im=Image.fromarray(a,'RGBa')
    if p.get('leafy'):
        a=np.asarray(im).astype(np.float32);n=a.shape[1];i=np.arange(n);leaves=noise(rng,a.shape[:2],PX*.55)*.62+noise(rng,a.shape[:2],PX*.16)*.5
        for ends,m in ((i,p['leafy'][0]),(n-1-i,p['leafy'][1]),(np.arange(a.shape[0]-1,-1,-1)[:,None],(*p['leafy'],0)[2])):
            if m:a*=np.clip((ends/(m*PX)*2.1-1.1+leaves)*7,0,1)[...,None]
        im=Image.fromarray(a.astype(np.uint8),'RGBa')
    if p.get('turn'):
        big=im.rotate(p['turn'],Image.BICUBIC,expand=True);x-=(big.width-size[0])/2;y-=(big.height-size[1])/2;im=big
    return im.convert('RGBA'),round(x),round(y)

def lettering(canvas,rng):
    """The surnames, by hand: every stroke a run of a flat brush held at a slant, uneven at its ends."""
    S=4
    for text,x,foot,high in NAMES:
        k=high*PX*S;pen=.23*k;gap=.27;lean=.1
        wide=sum(.3 if c==' ' else LETTERS[c][0]+gap for c in text)-gap
        pad=round(.7*k);size=(round(wide*k)+2*pad,round(k*1.3)+2*pad);sheet=Image.new('L',size,0);d=ImageDraw.Draw(sheet);at=0
        for c in text:
            if c==' ':at+=.3;continue
            w,strokes=LETTERS[c];lift,grow=rng.normal(0,.018),1+rng.normal(0,.02)
            for line in strokes:
                pts=np.array(line,np.float32)*grow+rng.normal(0,.012,(len(line),2))
                if len(pts)>2:
                    # (a round stroke: the corners of its points smoothed, Catmull-Rom)
                    q=np.vstack([2*pts[0]-pts[1],pts,2*pts[-1]-pts[-2]]);t=np.linspace(0,1,14)[:,None]
                    pts=np.vstack([.5*(2*q[i]+(q[i+1]-q[i-1])*t+(2*q[i-1]-5*q[i]+4*q[i+1]-q[i+2])*t*t+(3*q[i]-q[i-1]-3*q[i+1]+q[i+2])*t**3) for i in range(1,len(q)-2)])
                else:pts=pts[0]+(pts[1]-pts[0])*np.linspace(0,1,24)[:,None]
                n=len(pts);xy=[(pad+(at+px+(1-py)*lean)*k,pad+(py+lift)*k) for px,py in pts];a=np.deg2rad(-38+rng.normal(0,4));dx,dy=np.cos(a)*pen/2,np.sin(a)*pen/2
                for i in range(n-1):
                    f=.86+.14*np.sin(np.pi*min(1,i/n*1.6));(x0,y0),(x1,y1)=xy[i],xy[i+1];ux,uy=dx*f,dy*f
                    d.polygon([(x0-ux,y0-uy),(x0+ux,y0+uy),(x1+ux,y1+uy),(x1-ux,y1-uy)],fill=255);d.line((x0,y0,x1,y1),fill=255,width=max(1,round(pen*.7*f)))
                    d.ellipse((x1-pen*.35*f,y1-pen*.35*f,x1+pen*.35*f,y1+pen*.35*f),fill=255)
            at+=w+gap
        sheet=np.asarray(sheet.resize((size[0]//S,size[1]//S),Image.BOX)).astype(np.float32)/255
        dry=np.clip(.94+.35*noise(rng,sheet.shape,(7,3))+.12*noise(rng,sheet.shape,2),0,1)
        # First a breath of dark from the spray can, so the letters stand off the leaves.
        mist=np.asarray(Image.fromarray((sheet*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(.11*PX))).astype(np.float32)/255
        shade=Image.new('RGBA',(sheet.shape[1],sheet.shape[0]),(18,30,34,0));shade.putalpha(Image.fromarray((np.clip(mist*1.5,0,.62)*255).astype(np.uint8)))
        canvas.alpha_composite(shade,(round(x*PX)-pad//S,round(H-(foot+high)*PX)-pad//S))
        ink=Image.new('RGBA',(sheet.shape[1],sheet.shape[0]),NAME_COLOUR+(0,));ink.putalpha(Image.fromarray((sheet*dry*245).astype(np.uint8)))
        canvas.alpha_composite(ink,(round(x*PX)-pad//S,round(H-(foot+high)*PX)-pad//S))

def sky(rng):
    y=np.linspace(0,1,H,dtype=np.float32)[:,None,None]
    a=np.array([116,180,230],np.float32)*(1-y)+np.array([194,226,240],np.float32)*y
    a=np.repeat(a,W,1)
    # The painters' rollers: broad passes a shade apart, longer than tall.
    a+=(noise(rng,(H,W),(900,260))*5+noise(rng,(H,W),(260,70))*3)[...,None]*np.array([1,.8,.5],np.float32)
    return a

def hills(canvas,rng):
    """The grass of the two hills: short strokes of several greens, its top edge in blades."""
    x=np.arange(W,dtype=np.float32)/PX;up=(np.arange(H,0,-1,dtype=np.float32)/PX)[:,None]
    a=np.array([96,128,58],np.float32)+noise(rng,(H,W),(20,46))[...,None]*np.array([18,18,12],np.float32)+noise(rng,(H,W),(4,13))[...,None]*np.array([26,28,16],np.float32)+noise(rng,(H,W),(260,60))[...,None]*np.array([20,12,10],np.float32)
    for line in HILLS:
        top=np.interp(x,*zip(*line),left=-9,right=-9)+noise(rng,(1,W),(90,1))[0]*.14+noise(rng,(1,W),(4,1))[0]*.09
        ground=np.clip((top-up)*PX/2,0,1);lit=np.clip(1-(top-up)/.9,0,1)[...,None]
        canvas.alpha_composite(Image.fromarray(np.dstack([(a*(.86+.2*lit)).clip(0,255),ground*255]).astype(np.uint8),'RGBA'))

def grade(im,p):
    """A piece as paint beside the others: its colour kept or calmed, the far ones carrying some sky."""
    if not p.get('far') and not p.get('tint') and p.get('colour',1)==1 and p.get('light',1)==1:return im
    a=np.asarray(im).astype(np.float32);rgb=a[...,:3];grey=(rgb@np.array([.299,.587,.114],np.float32))[...,None]
    rgb=(grey+(rgb-grey)*p.get('colour',1))*p.get('light',1)*np.array(p.get('tint',(1,1,1)),np.float32);rgb+=(np.array([170,208,230],np.float32)-rgb)*p.get('far',0)
    return Image.fromarray(np.dstack([rgb.clip(0,255),a[...,3]]).astype(np.uint8),'RGBA')

def joints(rng):
    """The precast panels, 1.5 m, their edges notched into one another and each column half a panel higher than the last:
    how dark the joint is (0-1) at each pixel, and each panel's own shade."""
    S=2;pitch,notch,top=1.5,.11,.62;line=Image.new('L',(W*S,H*S),0);d=ImageDraw.Draw(line);shade=Image.new('L',(W,H),128);ds=ImageDraw.Draw(shade)
    n=round(LENGTH/pitch);pitch=LENGTH/n;k=PX*S;half=pitch/2;levels=int(HEIGHT/half)+2
    # (heights from the foot; column i's panels meet at whole pitches, the next column's half a panel above)
    edge=lambda i,j:i*pitch+(notch if (i+j)%2 else -notch)/2*(0 if i in (0,n) else 1)
    for i in range(n):
        for j in range(-1,levels,1):
            if (i+j)%2:continue
            box=[]
            for m in (j,j+1):box+=[(edge(i,m),m*half),(edge(i,m),(m+1)*half)]
            for m in (j+1,j):box+=[(edge(i+1,m),(m+1)*half),(edge(i+1,m),m*half)]
            ds.polygon([(x*PX,H-y*PX) for x,y in box],fill=int(128+rng.normal(0,34)))
    ink=lambda:int(rng.uniform(150,255))
    for i in range(1,n):
        path=[]
        for j in range(levels):path+=[(edge(i,j)*k,(HEIGHT-j*half)*k),(edge(i,j)*k,(HEIGHT-(j+1)*half)*k)]
        for a,b in zip(path,path[1:]):d.line((a,b),fill=ink(),width=3)
    for i in range(n):
        for j in range(levels):
            if (i+j)%2==0:y=(HEIGHT-j*half)*k;d.line((edge(i,j)*k,y,edge(i+1,j)*k,y),fill=ink(),width=3)
    # The cast coping along the top: no panel joints in it, one line under it.
    d.rectangle((0,0,W*S,top*k),fill=0);ds.rectangle((0,0,W,top*PX),fill=136)
    for i in range(0,n,2):d.line((i*pitch*k,top*k,(i+2)*pitch*k,top*k),fill=ink(),width=3)
    for i in range(2,n,4):d.line((i*pitch*k,0,i*pitch*k,top*k),fill=int(ink()*.7),width=3)
    ink=np.asarray(line.resize((W,H),Image.BOX)).astype(np.float32)/255
    return ink,(np.asarray(shade).astype(np.float32)-128)/128

def painted(strip,rng):
    """The drawing turned into paint on concrete outdoors: matt, never pure white or black, the panels' joints, the foot's dust."""
    a=np.asarray(strip.convert('RGB')).astype(np.float32);ink,shade=joints(rng)
    up=(np.arange(H,0,-1,dtype=np.float32)/PX)[:,None]
    # (lighter than a print: the sun, the shade and the game's own contrast come over it)
    a=20+214*(a/255)**.8;a+=(a@np.array([.299,.587,.114],np.float32)[:,None]-a)*.05
    a*=(1+shade*.035+noise(rng,(H,W),(420,300))*.025+noise(rng,(H,W),4)*.012)[...,None]
    # The paint went over the joints too: dark in the gap, a touch of light on the edge below it.
    a*=(1-ink*.55)[...,None];a+=(np.roll(ink,2,0)*(1-ink)*9)[...,None]
    dust=np.clip(1-up/(.55+.3*noise(rng,(H,W),(160,H))),0,1)**1.5*(.75+.25*noise(rng,(H,W),(30,12)))
    a+=(np.array([112,104,92],np.float32)-a)*(dust*.42)[...,None]
    runs=np.clip(noise(rng,(H,W),(9,H*2))-.55,0,1)*np.clip((up-HEIGHT+3.2+1.6*noise(rng,(H,W),(60,H)))/2.6,0,1)
    a*=(1-runs*.13)[...,None]
    return Image.fromarray(a.clip(8,235).astype(np.uint8))

def compose():
    rng=np.random.default_rng(1029);canvas=Image.fromarray(sky(rng).clip(0,255).astype(np.uint8)).convert('RGBA')
    back=next(i for i,p in enumerate(SCENE) if p['name']=='pateo')
    for i,p in enumerate(SCENE):
        # (the hills stand before the far trees and behind the landmarks)
        if i==back:hills(canvas,rng)
        im,x,y=piece(p,rng);im=grade(im,p);x0,y0=max(0,-x),max(0,-y);im=im.crop((x0,y0,min(im.width,W-x),min(im.height,H-y)))
        canvas.alpha_composite(im,(x+x0,y+y0))
    lettering(canvas,rng)
    return painted(canvas,rng)

def rows(strip):
    """The strip, W x 496, cut into the four rows with their gutters."""
    a=np.asarray(strip);a=np.pad(a,((EDGE,EDGE),(SIDE,SIDE),(0,0)),'edge')
    return Image.fromarray(np.concatenate([a[:,r*ROW:r*ROW+ROW+2*SIDE] for r in range(ROWS)]))

def write(strip):
    page=rows(strip);half=page.resize((2048,1024),Image.BOX)
    for im,name,most in ((page,'mural_interlagos_v1.webp',900),(half,'mural_interlagos_v1_p.webp',300)):
        # (the best quality within the size: KB)
        for q in range(88,40,-2):
            im.save(OUT/name,quality=q,method=6);kb=(OUT/name).stat().st_size/1024
            if kb<=most:break
        print(name,im.size,round(kb),'KB, quality',q)

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--conferir',type=Path,help='also writes there the strip to look at');args=ap.parse_args()
    square=compose();write(square.resize((W,496),Image.LANCZOS))
    if args.conferir:
        # To look at: the whole strip in four bands one above the other, and what the game's file really holds, at its size.
        args.conferir.mkdir(parents=True,exist_ok=True);small=square.resize((W//4,H//4),Image.LANCZOS)
        sheet=Image.new('RGB',(W//8,(H//4+8)*2));[sheet.paste(small.crop((k*W//8,0,(k+1)*W//8,H//4)),(0,k*(H//4+8))) for k in range(2)];sheet.save(args.conferir/'faixa.jpg',quality=90)
        square.save(args.conferir/'inteira.png')
if __name__=='__main__':main()
