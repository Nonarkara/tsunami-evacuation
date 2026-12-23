"""Terrarium height tiles z10-13 around Khao Lak: bare ground below 10 m, Copernicus above, model seabed near shore.
Outside the 30 m data each tile keeps the public Mapzen height it would otherwise have used."""
import sys,io,math,os,time,urllib.request,numpy as np
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
from scipy.ndimage import map_coordinates,gaussian_filter
land=np.load(sys.argv[1]);run=np.load(sys.argv[2]);out=sys.argv[3]
L=land['z'];W,N=float(land['west']),float(land['north'])
zD,sD=run['zD'],run['seaD']
def tile(z,x,y):
    u=f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
    for k in range(10):
        try: a=np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(u,timeout=12).read())).convert('RGB')).astype(float);break
        except Exception: time.sleep(1)
    old=a[...,0]*256+a[...,1]+a[...,2]/256-32768
    px=(np.arange(256)+.5)/256
    lon=(x+px)/2**z*360-180;lat=np.degrees(np.arctan(np.sinh(math.pi*(1-2*(y+px)/2**z))))
    LO,LA=np.meshgrid(lon,lat);res=360/2**z/256*3600
    s=max(res/2.5,0.01);G=gaussian_filter(L,s) if s>.6 else L
    h=map_coordinates(G,[(N-LA)*3600-.5,(LO-W)*3600-.5],order=1,mode='nearest')
    # weight 1 inside the 30 m data, fading to the public tile over its last 0.01 degree
    e=np.minimum.reduce([LO-98.12,98.335-LO,LA-8.555,8.945-LA])/.01;w=np.clip(e,0,1)
    h=np.where(h<=.1,0,h);new=np.maximum(old,0)*(1-w)+h*w
    # seabed inside the wave grid, faded out at its edges so no step shows
    J,I=(LA-8.63)*3600-.5,(LO-98.222)*3600-.5
    ee=np.clip(np.minimum.reduce([J,309-J,I,244-I])/14,0,1)
    zz=map_coordinates(gaussian_filter(zD,s*.6),[J,I],order=1,mode='nearest');new=np.where((ee>0),np.where(zz<.2,np.maximum(zz,-6)*ee+0*(1-ee),new),new)
    v=np.round((new+32768)*8)/8
    o=np.stack([v//256,v%256,(v%1)*256],-1).astype(np.uint8);os.makedirs(f'{out}/{z}/{x}',exist_ok=True)
    f=f'{out}/{z}/{x}/{y}.png';Image.fromarray(o).save(f,optimize=True);return os.path.getsize(f)
X=lambda lon,z:int((lon+180)/360*2**z);Y=lambda lat,z:int((1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*2**z)
jobs=[(z,x,y) for z in(10,11,12,13) for x in range(X(98.18,z),X(98.33,z)+1) for y in range(Y(8.78,z),Y(8.57,z)+1)]
with ThreadPoolExecutor(12) as p: s=list(p.map(lambda j:tile(*j),jobs))
print(len(jobs),'tiles',sum(s)//1024,'KB');print({z:[min(j[1] for j in jobs if j[0]==z),max(j[1] for j in jobs if j[0]==z),min(j[2] for j in jobs if j[0]==z),max(j[2] for j in jobs if j[0]==z)] for z in(10,11,12,13)})
