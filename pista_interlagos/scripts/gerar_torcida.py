"""The grandstands' photographic fans: cuts the 32 people of the four generated sheets (geracoes_jogo/v09_torcida, prompts
beside them) and packs them into one picture for the game's crowd (teste/crowd.js):
  teste/assets/texturas/torcida_v1.webp         the people, cut out; each shirt turned into its own shading in grey, for a
                                                colour of the game's choice; the colours carried past the edges (no halo)
  teste/assets/texturas/torcida_camisas_v1.webp where the shirts are
  teste/crowd-figures.js                        each person's place in the picture and size in metres
Deterministic: the same sheets give the same files.  python gerar_torcida.py [--conferir folder]"""
from pathlib import Path
import argparse,json
import numpy as np
from PIL import Image,ImageDraw,ImageFilter

HERE=Path(__file__).resolve().parent.parent
SHEETS=HERE.parent/'geracoes_jogo'/'v09_torcida'
OUT=HERE/'teste'/'assets'/'texturas'
SIZE=1024
# Every person of the sheets, left to right and top to bottom: what they do, their real height in metres from the shoes to
# the top of the picture (arms and cloths included), points on the shirt (in the sheet's pixels) and how far from the
# shirt's own colour still is shirt, in hue (reach) and in light (tone); 'above', 'below': the lines the shirt stays between
# (a collar near a face, a dark shirt over dark shorts); 'skip': a box left out (a phone).
P=lambda pose,height,points,reach=13,**more:dict(pose=pose,height=height,points=points,reach=reach,**more)
PEOPLE={
 'sentados_a':[P('sentado',1.30,[(228,176),(190,250)]),P('sentado',1.27,[(584,192),(584,232)],10,tone=26,below=300),P('sentado',1.31,[(944,176),(900,190)],below=288),P('sentado',1.25,[(1312,192)]),
  P('sentado',1.25,[(232,704),(232,756)],7,above=640,below=792,skip=(200,756,264,792)),P('sentado',1.28,[(584,668),(584,770)],9),P('sentado',1.26,[(900,704),(950,740)],tone=29),P('sentado',1.33,[(1312,690)],above=614)],
 'sentados_b':[P('sentado',1.22,[(160,160),(270,176),(196,108),(262,120)],9,tone=40,above=96,below=285),P('sentado',1.21,[(528,208),(648,176),(576,272),(612,256)],10,tone=30),P('sentado',1.24,[(960,224),(880,160),(900,140),(1058,150)],10,tone=36,above=112,below=285,skip=(966,160,1046,222)),P('sentado',1.18,[(1280,160),(1330,240)],below=284),
  P('sentado',1.22,[(256,704),(128,650)],tone=22),P('sentado',1.20,[(528,640),(656,672),(590,770)],10,tone=22,above=600),P('sentado',1.20,[(1024,656),(936,712),(885,672),(912,744)],9,tone=26,above=636),P('sentado',1.23,[(1280,672),(1408,672)])],
 'de_pe_a':[P('de_pe',1.77,[(200,176)],below=274),P('de_pe',1.65,[(584,160),(584,224)]),P('de_pe',1.78,[(944,192)]),P('de_pe',1.66,[(1344,208)]),
  P('de_pe',1.75,[(200,720),(170,660)],below=790),P('de_pe',1.66,[(596,690),(552,736)],11,tone=48),P('de_pe',1.80,[(952,672),(952,752)],above=626,below=800),P('de_pe',1.60,[(1336,704)])],
 'festa_a':[P('festa',2.08,[(224,192)]),P('festa',2.06,[(600,208)],9),P('festa',2.16,[(944,192),(904,144),(990,144)]),P('festa',1.72,[(1336,192),(1336,160)],tone=27,above=138,below=250),
  P('festa',2.10,[(224,704)]),P('festa',1.70,[(584,704),(541,682),(632,682)],above=640,below=770),P('festa',2.12,[(960,704)],below=776),P('festa',1.68,[(1336,752)],8,below=800)],
}
def lab(rgb):
    c=rgb/255;c=np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
    xyz=c@np.array([[.4124,.2126,.0193],[.3576,.7152,.1192],[.1805,.0722,.9505]])/np.array([.9505,1,1.089])
    f=np.where(xyz>.008856,np.cbrt(xyz),7.787*xyz+16/116)
    return np.stack([116*f[...,1]-16,500*(f[...,0]-f[...,1]),200*(f[...,1]-f[...,2])],-1)
linear=lambda c:np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
coded=lambda c:np.where(c<=.0031308,c*12.92,1.055*np.maximum(c,1e-9)**(1/2.4)-.055)

def shirt_of(rgb,alpha,person,box):
    """The shirt's mask (0-1): the pixels of its colour joined to the given points, the folds and small holes filled."""
    L=lab(np.asarray(Image.fromarray(rgb.astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.6))).astype(float));near=np.zeros(alpha.shape,bool);x0,y0,_,_=box
    # (the first point gives the colour; the others only where another piece of the shirt is)
    for x,y in person['points'][:1]:
        x-=x0;y-=y0;own=np.median(L[y-5:y+6,x-5:x+6].reshape(-1,3),0)
        near|=(np.hypot(L[...,1]-own[1],L[...,2]-own[2])<person['reach'])&(np.abs(L[...,0]-own[0])<person.get('tone',34))
    near&=alpha>60
    if 'below' in person:near[max(0,person['below']-y0):]=False
    if 'skip' in person:a,b,c,d=person['skip'];near[max(0,b-y0):d-y0,max(0,a-x0):c-x0]=False
    if 'above' in person:near[:max(0,person['above']-y0)]=False
    grid=Image.fromarray((near*255).astype(np.uint8)).filter(ImageFilter.MedianFilter(5));out=np.zeros(alpha.shape,bool)
    for x,y in person['points']:
        g=grid.copy();x-=x0;y-=y0
        # (the point may sit on a fold: the nearest shirt pixel)
        ys,xs=np.nonzero(np.asarray(g)>0);k=np.argmin((xs-x)**2+(ys-y)**2);ImageDraw.floodfill(g,(int(xs[k]),int(ys[k])),128);out|=np.asarray(g)==128
    m=Image.fromarray((out*255).astype(np.uint8)).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MinFilter(9)).filter(ImageFilter.GaussianBlur(1.2))
    return np.asarray(m)/255*(alpha>0)

def people():
    for sheet,row in PEOPLE.items():
        im=np.asarray(Image.open(SHEETS/f'{sheet}.png').convert('RGBA')).astype(float);h,w=im.shape[:2]
        for i,person in enumerate(row):
            # The cell, grown a little: some shoes end past it. The halves meet at the row's emptiest line.
            cx,cy=i%4,i//4;a=im[...,3];lines=(a[h//2-24:h//2+36]>40).sum(1);cut=h//2-24+int(np.argmin(lines))
            x0,x1=cx*w//4,(cx+1)*w//4;y0,y1=(0,cut) if cy==0 else (cut,h)
            cell=im[y0:y1,x0:x1].copy();solid=cell[...,3]>40
            # The person alone: the largest piece and whatever hangs together with it (stray specks of the sheet out).
            ys,xs=np.nonzero(solid);box=(x0+xs.min(),y0+ys.min(),x0+xs.max()+1,y0+ys.max()+1)
            yield sheet,i,person,im[box[1]:box[3],box[0]:box[2]].copy(),box

def cut(sheet,i,person,px,box):
    rgb,alpha=px[...,:3],np.clip((px[...,3]-24)/206,0,1)
    mask=shirt_of(rgb,px[...,3],person,box);light=linear(rgb/255)@np.array([.2126,.7152,.0722]);own=np.median(light[mask>.9])
    # The shirt as shading alone, its middle tone .4 (linear): the game multiplies it by the fan's colour / .4.
    grey=coded(np.clip(.4*(light/own)**.9,0,1))*255
    rgb=rgb*(1-mask[...,None])+grey[...,None]*mask[...,None]
    return rgb,alpha,mask

def box_blur(a,r):
    for axis in (0,1):
        n=a.shape[axis];t=np.concatenate([np.zeros_like(np.take(a,[0],axis)),np.cumsum(a,axis)],axis);i=np.arange(n)
        a=np.take(t,np.minimum(i+r+1,n),axis)-np.take(t,np.maximum(i-r,0),axis)
    return a/(2*r+1)**2

def spread(rgb,alpha,reach=64):
    """The colours carried outward from the solid pixels, so filtering and mipmaps never bring in the background."""
    solid=alpha>.85;w=solid.astype(float);c=rgb*w[...,None];out=c.copy();have=w.copy()
    for r in (1,2,4,8,16,32,64):
        if r>reach:break
        blur=lambda a:box_blur(a,r)
        W=blur(w);C=np.stack([blur(c[...,k]) for k in range(3)],-1);new=(have==0)&(W>1e-4);out[new]=(C/np.maximum(W,1e-6)[...,None])[new];have[new]=1
    return out

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--conferir',type=Path);args=ap.parse_args();cuts=[]
    for sheet,i,person,px,box in people():
        rgb,alpha,mask=cut(sheet,i,person,px,box);cuts.append(dict(name=f'{sheet}:{i}',person=person,rgb=rgb,alpha=alpha,mask=mask,original=px[...,:3]))
    if args.conferir:
        args.conferir.mkdir(parents=True,exist_ok=True);W=240;page=Image.new('RGB',(W*8*2//2,330*4),(70,90,110))
        for k,c in enumerate(cuts):
            a=c['alpha'][...,None];tint=np.array([(230,40,40),(40,90,230),(250,220,40),(30,160,70)][k%4],float)
            show=(c['original']*(1-c['mask'][...,None]*.0));painted=show*(1-c['mask'][...,None])+tint*c['mask'][...,None]*(c['rgb'][...,:1]/170)
            both=np.concatenate([show*a+np.array([70,90,110])*(1-a),np.clip(painted,0,255)*a+np.array([70,90,110])*(1-a)],1)
            t=Image.fromarray(np.clip(both,0,255).astype(np.uint8));t.thumbnail((W-6,322));page.paste(t,((k%8)*W,(k//8)*330))
        page.save(args.conferir/'camisas.jpg',quality=90)
    # One scale for everybody: the largest that fits.
    order=sorted(range(32),key=lambda k:-cuts[k]['person']['height'])
    def pack(scale):
        x=y=shelf=0;places={}
        for k in order:
            c=cuts[k];h=int(round(c['person']['height']*scale));w=int(round(c['alpha'].shape[1]*h/c['alpha'].shape[0]));W,H=w+10,h+10
            if x+W>SIZE:x=0;y+=shelf;shelf=0
            if y+H>SIZE:return None
            places[k]=(x+5,y+5,w,h);x+=W;shelf=max(shelf,H)
        return places
    scale=next(s for s in range(260,60,-1) if pack(s));places=pack(scale)
    rgb=np.zeros((SIZE,SIZE,3));alpha=np.zeros((SIZE,SIZE));mask=np.zeros((SIZE,SIZE));figures=[]
    for k,(x,y,w,h) in sorted(places.items()):
        c=cuts[k];a=c['alpha'];fit=lambda v:np.asarray(Image.fromarray(v.astype(np.float32)).resize((w,h),Image.LANCZOS))
        A=np.clip(fit(a),0,1);full=spread(c['rgb'],a,8);sl=np.s_[y:y+h,x:x+w]
        rgb[sl]=np.clip(np.stack([fit(full[...,j]) for j in range(3)],-1),0,255);alpha[sl]=A;mask[sl]=np.clip(fit(c['mask']),0,1)
        # Where the body stands in its box: the shoes' middle for those on their feet, the hips' for the seated.
        band=a[int(a.shape[0]*(.55 if c['person']['pose']=='sentado' else .9)):int(a.shape[0]*(.7 if c['person']['pose']=='sentado' else 1))]>.5;xs=np.nonzero(band)[1];middle=(xs.min()+xs.max())/2/a.shape[1]
        figures.append([c['person']['pose'],x,y,w,h,round(w/scale,3),round(h/scale,3),round(float(middle),3)])
    rgb=np.where((alpha>.85)[...,None],rgb,spread(rgb,alpha))
    OUT.mkdir(exist_ok=True)
    Image.fromarray(np.dstack([rgb,alpha*255]).round().astype(np.uint8)).save(OUT/'torcida_v1.webp',quality=86,alpha_quality=90,method=6,exact=True)
    Image.fromarray((mask*255).round().astype(np.uint8)).resize((SIZE//2,SIZE//2),Image.BOX).save(OUT/'torcida_camisas_v1.webp',quality=80,method=6)
    lines=',\n '.join(json.dumps(f,separators=(',',':')).replace('"',"'") for f in figures)
    (HERE/'teste'/'crowd-figures.js').write_text(f"""// Written by scripts/gerar_torcida.py: the people of torcida_v1.webp, one a line: what they do (seated, standing, cheering), the
// box in the picture (x, y, width, height in pixels of {SIZE}), its size in metres and where the body is across it (0-1).
export const ATLAS_SIZE={SIZE};
export const FIGURES=Object.freeze([
 {lines}
].map(([pose,x,y,w,h,width,height,middle])=>Object.freeze({{pose,x,y,w,h,width,height,middle}})));
""",encoding='utf-8',newline='\n')
    for f in ('torcida_v1.webp','torcida_camisas_v1.webp'):print(f,round((OUT/f).stat().st_size/1024),'KB')
    print('scale',scale,'px/m, filled',round(float((alpha>.5).mean()),3))
if __name__=='__main__':main()
