"""Read the vector layers of DDPM evacuation sheets PG_6 and PG_7 (GeoPDF) into lon/lat."""
import fitz,json,numpy as np
from shapely.geometry import Polygon,LineString,Point,mapping
from shapely.ops import unary_union
from rasterio.warp import transform
def sheet(c):
    d=fitz.open(f'ddpm/PG_{c}.pdf');p=d[0];H=p.rect.height
    import pypdf
    vp=pypdf.PdfReader(f'ddpm/PG_{c}.pdf').pages[0]['/VP'][0]
    x0,y0,x1,y1=[float(v) for v in vp['/BBox']];g=[float(v) for v in vp['/Measure']['/GPTS']]
    X,Y=transform('EPSG:4326','EPSG:32647',g[1::2],g[0::2])   # corners: SW NW NE SE
    src=np.array([[x0,H-y0,1],[x0,H-y1,1],[x1,H-y1,1],[x1,H-y0,1]])
    M,res,_,_=np.linalg.lstsq(src,np.array([X,Y]).T,rcond=None)
    err=np.abs(src@M-np.array([X,Y]).T).max()
    to=lambda pts:[tuple(v) for v in np.c_[np.array(pts,float),np.ones(len(pts))]@M]
    print('PG',c,'corner fit error m',round(err,2),'scale m/pt',round(abs(M[0,0]),3))
    return p,p.get_drawings(),to,(x0,H-y1,x1,H-y0)
def rings(x):
    out=[];cur=[]
    for it in x['items']:
        if it[0]=='l':
            if not cur or cur[-1]!=it[1]:
                if cur: out.append(cur)
                cur=[it[1]]
            cur.append(it[2])
        elif it[0]=='c':
            if not cur or cur[-1]!=it[1]:
                if cur: out.append(cur)
                cur=[it[1]]
            cur.append(it[4])
        elif it[0]=='re': r=it[1];out.append([r.tl,r.tr,r.br,r.bl,r.tl])
        elif it[0]=='qu': q=it[1];out.append([q.ul,q.ur,q.lr,q.ll,q.ul])
    if cur:out.append(cur)
    return [[(a.x,a.y) for a in r] for r in out]
risk={'high':[],'medium':[],'low':[]};arrows=[];roads=[];sites=[]
for c in (6,7):
    p,dr,to,box=sheet(c)
    for x in dr:
        L=x.get('layer')
        if L=='FinalRisk_PG':
            k={(1.,0.,0.):'high',(1.,.67,0.):'medium',(1.,1.,.31):'low'}[tuple(round(v,2) for v in x['fill'])]
            for r in rings(x):
                if len(r)>3: 
                    q=Polygon(to(r)).buffer(0)
                    if q.area>1:risk[k].append(q)
        elif L=='route_Phangnga' and x['type']=='s':
            a=rings(x)[0]; arrows.append((c,a,to(a)))
    heads=[np.mean(np.array(rings(x)[0]),0) for x in dr if x.get('layer')=='route_Phangnga' and x['type']=='f']
    n=len(heads); mine=arrows[-n:]
    for k,(cc,a,g) in enumerate(mine):
        if np.hypot(*(heads[k]-a[0]))<np.hypot(*(heads[k]-a[-1])): g=g[::-1]
        arrows[len(arrows)-n+k]=(cc,None,g)
for k in risk: risk[k]=unary_union([q.buffer(.3) for q in risk[k]]).buffer(-.3)
