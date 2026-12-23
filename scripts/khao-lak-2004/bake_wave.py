"""run.npz -> public/data/khao-lak-2004-wave.bin (gzip): the frames the browser plays.

FORMAT, little-endian after gunzip:
  int32 rows, cols, frames; float64 west, south, step (degrees)
  int32[frames] seconds after the earthquake
  int16[rows*cols] ground, decimetres above mean sea level, row 0 = south
  int8[frames*rows*cols] water surface, decimetres above mean sea level, each frame stored as the
  change (mod 256) from the one before; -128 means no water in that cell.
"""
import sys,gzip,struct,numpy as np
r=np.load(sys.argv[1]);F,t,z,sea=r['frames'],r['ft'],r['zD'],r['seaD']
eta=np.where(sea,F,F+z);wet=np.where(sea,F-z>.05,F>.05)
q=lambda a:a[...,:a.shape[-2]//2*2,:a.shape[-1]//2*2].reshape(*a.shape[:-2],a.shape[-2]//2,2,a.shape[-1]//2,2)
n=q(wet).sum((-3,-1));E=(q(np.where(wet,eta,0)).sum((-3,-1)))/np.maximum(n,1);Z=q(z).mean((1,3))
m=t/60;keep=[];
for i in range(len(t)):
    gap=10 if 152.2<=m[i]<172 else 30 if 148<=m[i]<184 else 60
    if 110<=m[i]<=210 and (not keep or t[i]-t[keep[-1]]>gap-6): keep.append(i)
O=np.where(n>=2,np.clip(np.round(E*10),-127,127),-128)[keep].astype(np.int8)
d=O.view(np.uint8).copy();d[1:]=d[1:]-O.view(np.uint8)[:-1]
b=struct.pack('<iii',*Z.shape,len(keep))+struct.pack('<ddd',98.222,8.63,2/3600)+np.round(t[keep]).astype('<i4').tobytes()+np.round(Z*10).astype('<i2').tobytes()+d.tobytes()
open(sys.argv[2],'wb').write(gzip.compress(b,9,mtime=0));print(Z.shape,len(keep),'frames',len(gzip.compress(b,9))//1024,'KB; clipped cells',int((np.abs(E[keep])>12.7).sum()),'max',E[keep][n[keep]>=2].max().round(1))
