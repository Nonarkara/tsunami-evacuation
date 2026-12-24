"""land.npz -> public/data/khao-lak-ground.bin (gzip): 30 m bare ground under the exercise's rising water.
FORMAT, little-endian after gunzip: int32 rows, cols; float64 west, south, step (degrees);
int16[rows*cols] decimetres above mean sea level, row 0 = south. Sea cells are -10."""
import sys,gzip,struct,numpy as np
from scipy.ndimage import label
l=np.load(sys.argv[1]);W,N=float(l['west']),float(l['north']);w,e,s,n=98.22,98.31,8.62,8.80
z=l['z'][round((N-n)*3600):round((N-s)*3600),round((w-W)*3600):round((e-W)*3600)][::-1]
lab,_=label(z<=.15);sea=lab==lab[z.shape[0]//2,0]
q=np.where(sea,-10,np.maximum(np.round(z*10),1)).astype('<i2')
b=gzip.compress(struct.pack('<ii',*q.shape)+struct.pack('<ddd',w,s,1/3600)+q.tobytes(),9,mtime=0)
open(sys.argv[2],'wb').write(b);print(q.shape,len(b)//1024,'KB sea share',sea.mean().round(2),'top m',z.max())
