import sys,json,numpy as np,math
r=np.load(sys.argv[1]);
g=lambda k:r['g_'+k]
ph=g('phuket');i=np.argmax(np.abs(ph[:,1])>.1);print('Ta Phao Noi gauge: first move (0.1 m)',round(ph[i,0]/60,1),'min, sign',np.sign(ph[i,1]),'| max',ph[:,1].max().round(2),'min',ph[:,1].min().round(2),'| observed 116 min, first motion down')
be=g('beach');m=be[:,1]
t0=be[np.argmax(np.abs(m)>.1),0]/60;print('Bang Niang nearshore: first move',round(t0,1),'min; lowest',m.min().round(2),'at',round(be[m.argmin(),0]/60,1),'; highest',m.max().round(2),'at',round(be[m.argmax(),0]/60,1))
obs=[x for x in json.load(open('runups.json'))['items'] if x['year']==2004 and 8.56<x.get('latitude',0)<8.94 and 98.2<x.get('longitude',0)<98.33 and x.get('runupHt') and x.get('doubtful')!='y']
def near(M,W,S,d,lo,la,km):
    n=M.shape;J,I=np.mgrid[:n[0],:n[1]];D=np.hypot((W+(I+.5)*d-lo)*110,(S+(J+.5)*d-la)*111.2);return M[(D<km)&(M>0)]
P=[]
for x in obs:
    lo,la=x['longitude'],x['latitude'];v=near(np.where(r['seaC'],0,r['maxC']),98.10,8.55,3/3600,lo,la,.35)
    w=near(np.where(r['seaD'],0,r['maxD']),98.222,8.63,1/3600,lo,la,.2) if 8.632<la<8.714 and lo<98.288 else []
    m=np.median(w) if len(w) else (np.median(v) if len(v) else np.nan)
    P.append((la,lo,x['typeMeasurementId'],x['runupHt'],m,'30m' if len(w) else '90m'))
P=[p for p in P if not np.isnan(p[4])];K=np.log([p[3]/p[4] for p in P])
print('sites',len(P),'of',len(obs),'| Aida K',round(math.exp(K.mean()),2),'kappa',round(math.exp(K.std()),2))
kl=[p for p in P if 8.6<p[0]<8.76];k=np.log([p[3]/p[4] for p in kl]);print('Khao Lak only',len(kl),'K',round(math.exp(k.mean()),2),'kappa',round(math.exp(k.std()),2))
for p in sorted(P): print('%.3f %.3f type%s obs %.1f model %.1f %s'%p)
wet=(r['maxD']>0)&~r['seaD'];J,I=np.nonzero(wet)
for la in(8.66,8.67,8.68,8.69,8.70): 
    j=int((la-8.63)*3600);w=np.nonzero(wet[j])[0];s=np.nonzero(r['seaD'][j])[0];print(la,'flooded to',round((w.max()-s.max())*30.6),'m inland; crest',r['maxD'][j][wet[j]].max().round(1)) if len(w) else print(la,'dry')
a=r['arrD'];print('land first wet',round(np.nanmin(a)/60,1),'min; median',round(np.nanmedian(a)/60,1),'| flooded land km2',round(wet.sum()*30.9*30.5/1e6,2),'| top speed p95',np.percentile(r['spdD'][wet],95).round(1))
