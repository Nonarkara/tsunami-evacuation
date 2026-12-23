import rasterio,numpy as np
c=np.load('cop30.npy').astype(float)
with rasterio.open('DeltaDTM_v1_1_N08E098.tif') as r: d=r.read(1).astype(float)
j0=round((9-8.95)*3600);i0=720;d=d[j0:j0+c.shape[0],i0:i0+c.shape[1]]
use=(d>-100)&(c>0)&(d<10)
print('bare ground on',use.sum(),'cells; trees and roofs removed, median m',np.median((c-d)[use]).round(2),'p90',np.percentile((c-d)[use],90).round(2))
z=np.where(use,d,c);np.savez('land.npz',z=np.hstack([np.zeros((z.shape[0],360)),z]),west=98.1,north=8.95)
