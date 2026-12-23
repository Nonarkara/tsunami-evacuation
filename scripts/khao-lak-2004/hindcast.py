"""26 December 2004 at Khao Lak: earthquake, ocean, shelf, shore. Times are seconds after the earthquake."""
import sys,time,math,json,os,numpy as np,rasterio
from scipy.ndimage import distance_transform_edt,map_coordinates,label
from rasterio.windows import from_bounds
from swe import Grid,Nest,radiate
from okada import okada
# Grilli et al. (2007) as tabulated by Luger and Harris (2010), Table 1: middle of the upper edge,
# strike, L km, W km, slip m; dip 12, rake 90. Depth 25 km is taken at the centroid. Start times follow Grilli's rupture sequence.
EDGE=[(94.10,3.48,323,220,130,18,60),(93.33,5.10,348,150,130,23,272),(92.71,7.21,338,390,120,12,588),(92.17,9.68,356,150,95,12,913),(92.44,11.78,10,350,95,12,1273)]
SRC=[]
for lo,la,st,L,W,s,t0 in EDGE:
    r=W/2*math.cos(math.radians(12));az=math.radians(st+90)
    SRC.append((lo+r*math.sin(az)/111.2/math.cos(math.radians(la)),la+r*math.cos(az)/111.2,25,st,12,90,L,W,s,t0))
END=float(os.environ.get('END',4*3600))
def tif(f):
    with rasterio.open(f) as r: return r.read(1)[::-1].astype(float),r.bounds
a,ab=tif('A.tif');b,bb=tif('B.tif')
def shore(west,east,south,north,arc):
    """COP30/DeltaDTM land, ETOPO 2022 sea, on an arc-second grid."""
    n=round((east-west)*3600/arc);m=round((north-south)*3600/arc)
    lon=west+(np.arange(n)+.5)*arc/3600;lat=south+(np.arange(m)+.5)*arc/3600
    LO,LA=np.meshgrid(lon,lat)
    bz=map_coordinates(b,[(LA-bb.bottom)*240-.5,(LO-bb.left)*240-.5],order=1,mode='nearest')
    land=np.load('land.npz');h,w,nn=land['z'],float(land['west']),float(land['north'])
    pts=[(nn-LA)*3600-.5,(LO-w)*3600-.5]
    if arc>1:
        k=arc;h=h[:h.shape[0]//k*k,:h.shape[1]//k*k].reshape(h.shape[0]//k,k,-1,k).mean((1,3));pts=[(nn-LA)*3600/k-.5,(LO-w)*3600/k-.5]
    lz=map_coordinates(h,pts,order=1,mode='nearest')
    low=lz<=.15
    lab,_=label(low);sea=lab==lab[m//2,0]
    away=distance_transform_edt(sea)*arc*30.9
    z=np.where(sea,np.maximum(np.minimum(bz,-.3),-(.3+.02*away)),np.maximum(lz,.16))
    return z,sea
gA=Grid(88,0,1/60,np.where((a<0)&(a>-3),-3,a),.025)
B=Grid(97,7.4,1/240,np.where((b<0)&(b>-1),-1,b),.025)
zc,sc=shore(98.10,98.335,8.55,8.95,3);C=Grid(98.10,8.55,3/3600,zc,np.where(sc,.025,.04))
zd,sd=shore(98.222,98.29,8.63,8.716,1);D=Grid(98.222,8.63,1/3600,zd,np.where(sd,.025,.04))
nB,nC,nD=Nest(gA,B),Nest(B,C),Nest(C,D)
print('cells',[g.zb.shape for g in(gA,B,C,D)],'dtmax',[round(g.dtmax,2) for g in(gA,B,C,D)])
LON,LAT=np.meshgrid(gA.lon,gA.lat);lift=[]
for lo,la,dep,st,dip,rk,L,W,s,t0 in SRC:
    e=np.radians(LON-lo)*6371e3*np.cos(np.radians(LAT));n=np.radians(LAT-la)*6371e3
    lift.append((t0,okada(e,n,dep*1e3,st,dip,rk,L*1e3,W*1e3,s*float(os.environ.get("SLIP","1")))))
gauges={'yacht':(98.28,7.78),'phuket':(98.42,7.83),'beach':(98.2375,8.67)}
maxA=np.zeros_like(gA.eta);maxC=np.zeros_like(C.eta);maxD=np.zeros_like(D.eta);arrD=np.full(D.eta.shape,np.nan);spdD=np.zeros_like(D.eta)
log={k:[] for k in gauges};frames=[];ft=[];ao=[]
t=0.;dt=gA.dtmax;wall=time.time();done=set();nextf=0
def at(g,lo,la):
    j,i=int((la-g.south)/g.d),int((lo-g.west)/g.d)
    k=(slice(max(j-6,0),j+7),slice(max(i-6,0),i+7));J,I=np.nonzero(g.zb[k]<-2);m=np.argmin((J-6)**2+(I-6)**2);return g.eta[k][J[m],I[m]]
while t<END:
    for k,(t0,u) in enumerate(lift):
        if t>=t0 and k not in done:
            done.add(k);gA.eta+=np.where(gA.zb<0,u,0)
    gA.advance(dt,radiate)
    if t>1200: nB.advance(dt,())
    else: nB.now=nB.read()
    # C and D run inside B's step so that each boundary is read as it happens
    if t>4200:
        nC.advance(dt,())
        nD.advance(dt)
    else: nC.now=nC.read();nD.now=nD.read()
    t+=dt
    np.maximum(maxA,np.where(gA.zb<0,gA.eta,0),out=maxA);np.maximum(maxC,np.where(C.depth()>.05,C.eta,0),out=maxC)
    dd=D.depth();np.maximum(maxD,np.where(dd>.05,D.eta,0),out=maxD);arrD[np.isnan(arrD)&(dd>.1)&~sd]=t
    sp=np.hypot(.5*(D.u[:,1:]+D.u[:,:-1]),.5*(D.v[1:]+D.v[:-1]));np.maximum(spdD,np.where(dd>.3,sp,0),out=spdD)
    log['yacht'].append((t,at(B,*gauges['yacht'])));log['phuket'].append((t,at(B,*gauges['phuket'])));log['beach'].append((t,at(D,*gauges['beach'])))
    if t>=nextf and not os.environ.get("NOFRAMES"):
        if t>6500: frames.append(np.where(sd,D.eta,dd).astype(np.float32));ft.append(t)
        ao.append(gA.eta[::2,::2].astype(np.float32));nextf+=10 if 9120<=t<10500 else 30
print('wall',round(time.time()-wall),'s')
np.savez_compressed(sys.argv[1] if len(sys.argv)>1 else 'run.npz',maxA=maxA,maxC=maxC,maxD=maxD,arrD=arrD,spdD=spdD,frames=np.array(frames),ft=np.array(ft),zD=D.zb,seaD=sd,zC=C.zb,seaC=sc,ocean=np.array(ao)[::4],**{'g_'+k:np.array(v) for k,v in log.items()})
