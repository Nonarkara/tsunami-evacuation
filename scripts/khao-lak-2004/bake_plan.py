"""DDPM evacuation sheets PG_6 and PG_7 + OpenStreetMap -> public/data/khao-lak-plan.json
Run beside ddpm/PG_6.pdf, ddpm/PG_7.pdf and osm.json (OSM API 0.6 map call, bbox 98.233,8.635,98.27,8.713)."""
import sys,json,math,heapq,os,runpy
from rasterio.warp import transform
from shapely.geometry import Polygon
from shapely.ops import unary_union,linemerge
here=os.path.dirname(os.path.abspath(__file__));ns=runpy.run_path(here+'/read_ddpm_sheets.py');risk,arrows,sheet=ns['risk'],ns['arrows'],ns['sheet']
ll=lambda P:[[round(a,6),round(b,6)] for a,b in zip(*transform('EPSG:32647','EPSG:4326',[p[0] for p in P],[p[1] for p in P]))]
def m(a,b):return math.hypot((a[0]-b[0])*109990,(a[1]-b[1])*111195)
# Names as printed on the sheets, in the order the symbols are found; positions are the symbols' own.
NAMES={6:[('school','โรงเรียนบ้านบางเนียง','Ban Bang Niang School','site'),('temple','วัดพนัสนิคม','Wat Phanat Nikhom','site'),('building','อาคารหลบภัยเฉลิมพระเกียรติ','Chaloem Phra Kiat shelter building','building')],
 7:[('khomniyakhet','วัดคมนียเขต','Wat Khomniyakhet','site'),('shrine','ศาลเจ้าบุนเท่าก๋ง','Bun Thao Kong Shrine','site')]}
sites=[]
for c in(6,7):
    p,_,to,_=sheet(c);im=[i['bbox'] for i in p.get_image_info(xrefs=True) if i['width']==6667 and i['bbox'][0]>100];assert len(im)==len(NAMES[c])
    for b,(i,th,en,k) in zip(im,NAMES[c]): sites.append(dict(id=i,th=th,en=en,kind=k,sheet=f'PG_{c}',at=ll(to([((b[0]+b[2])/2,(b[1]+b[3])/2)]))[0]))
osm=json.load(open('osm.json'))['elements'];N={e['id']:(e['lon'],e['lat']) for e in osm if e['type']=='node'};G={}
hw=set('residential service unclassified tertiary secondary primary trunk path footway pedestrian living_street track steps trunk_link primary_link'.split())
for e in osm:
    t=e.get('tags',{})
    if e['type']!='way' or t.get('highway') not in hw or t.get('access') in('private','no') or t.get('foot') in('no','private'):continue
    ids=[n for n in e['nodes'] if n in N]
    for a,b in zip(ids,ids[1:]):
        k=max(1,math.ceil(m(N[a],N[b])/12));chain=[a]
        for q in range(1,k): n=(e['id'],a,b,q);N[n]=tuple(N[a][d]+(N[b][d]-N[a][d])*q/k for d in(0,1));chain.append(n)
        chain.append(b)
        for u,v in zip(chain,chain[1:]): d=m(N[u],N[v]);G.setdefault(u,[]).append((v,d));G.setdefault(v,[]).append((u,d))
seen=set();best=[]
for s in G:
    if s in seen:continue
    st=[s];seen.add(s);g=[]
    while st:
        a=st.pop();g.append(a)
        for b,_ in G[a]:
            if b not in seen:seen.add(b);st.append(b)
    if len(g)>len(best):best=g
near=lambda p:min(best,key=lambda n:m(N[n],p))
def walk(start,blocked):
    """Shortest path from start to the nearest site that never passes back through the arrow's tail."""
    ends={near(s['at']):s['id'] for s in sites};c={start:0};par={};q=[(0,0,start)];i=0
    while q:
        d,_,a=heapq.heappop(q)
        if d>c[a]:continue
        if a in ends:
            P=[a]
            while P[-1] in par:P.append(par[P[-1]])
            return d,ends[a],P[::-1]
        for b,l in G[a]:
            if b!=blocked and d+l<c.get(b,1e18):c[b]=d+l;par[b]=a;i+=1;heapq.heappush(q,(d+l,i,b))
for s in sites: s['roadGapM']=round(m(N[near(s['at'])],s['at']))
for final in(False,True):
  R=[]
  for c,_,g in arrows:
      a,b=ll([g[0],g[-1]]);t,h=near(a),near(b)
      # the arrow itself, along the road, then on to the nearest site
      q=[(0,0,t)];cc={t:0};par={};i=0
      while q:
          d,_,u=heapq.heappop(q)
          if u==h:break
          for v,l in G[u]:
              if d+l<cc.get(v,1e18):cc[v]=d+l;par[v]=u;i+=1;heapq.heappush(q,(d+l,i,v))
      if cc[h]>3*m(a,b):  # the arrow crosses a road the map has no crossing for: DDPM's arrow is the crossing
          d=m(N[t],N[h]);G[t].append((h,d));G[h].append((t,d));cc[h]=d;par[h]=t;print('arrow used as crossing',a,round(d))
      H=[h]
      while H[-1] in par:H.append(par[H[-1]])
      H=H[::-1];got=walk(h,H[-2] if len(H)>1 else None)
      if not got: print('no onward path',a);continue
      R.append(dict(arrow=[a,b],snap=round(m(N[t],a)),head=round(m(N[h],b)),along=round(cc[h]),site=got[1],m=round(cc[h]+got[0]),nodes=H+got[2][1:]))
keep=[r for i,r in enumerate(R) if r['m']>60 and not any(j!=i and q['site']==r['site'] and q['m']>r['m'] and min(m(N[r['nodes'][0]],N[n]) for n in q['nodes'])<30 for j,q in enumerate(R))]
def thin(P):
    o=[P[0]]
    for i in range(1,len(P)-1):
        a,b,c=o[-1],P[i],P[i+1];A=abs((b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]))*109990*111195
        if A>max(m(a,c),1)*1.5:o.append(b)
    return o+[P[-1]]
# An arrow that leads away from its nearest site is going somewhere we cannot read: keep the arrow, draw no line.
where={s['id']:s['at'] for s in sites};away=[r for r in keep if m(where[r['site']],r['arrow'][1])>m(where[r['site']],r['arrow'][0])];keep=[r for r in keep if r not in away]
print('arrows leading away, no line drawn',[(r['site'],r['arrow'],r['m']) for r in away])
routes=[dict(site=r['site'],lengthM=r['m'],path=[[round(v,6) for v in p] for p in thin([N[n] for n in r['nodes']])]) for r in keep]
# Outer edge of the published risk area. Edges made only by a sheet's frame are cut away: they are paper, not risk.
frames=[]
for c in(6,7):
    _,_,to,box=sheet(c);x0,y0,x1,y1=box;frames.append(Polygon(to([(x0,y0),(x1,y0),(x1,y1),(x0,y1)])).exterior.buffer(45))
zone=unary_union(list(risk.values())).buffer(6).buffer(-6);zone=unary_union([g for g in getattr(zone,'geoms',[zone]) if g.area>4e4])
edge=linemerge(zone.boundary.difference(unary_union(frames)).simplify(6));lines=[ll(list(g.coords)) for g in getattr(edge,'geoms',[edge]) if g.length>300]
import numpy as np
runs=[np.load(f) for f in sys.argv[2:4]]
for s in sites:
    j,i=int((s['at'][1]-8.63)*3600),int((s['at'][0]-98.222)*3600);s['groundM']=round(float(runs[0]['zD'][j-1:j+2,i-1:i+2].mean()),1)
    D=[np.where(r['maxD']>0,r['maxD']-r['zD'],0) for r in runs];s['waterM']=[round(float(d[j,i]),1) for d in D];s['within60M']=[round(float(d[j-2:j+3,i-2:i+3].max()),1) for d in D]
out=dict(ddpm=dict(agency='Department of Disaster Prevention and Mitigation, Thailand (DDPM)',sheets=['PG_6','PG_7'],created='2025-05-09',note='Zone, arrows and sites read from the vector layers of the published GeoPDF sheets; corner fit within 0.3 m.'),
 paths='From each DDPM arrow, in its direction, then the shortest mapped walk to the nearest DDPM site, on OpenStreetMap ways (ODbL). DDPM prints arrows, not these lines. Not surveyed.',
 sites=sites,arrows=[r['arrow'] for r in R],routes=routes,zone=lines)
json.dump(out,open(sys.argv[1],'w'),ensure_ascii=False,separators=(',',':'))
print('arrows',len(R),'snap max',max(r['snap'] for r in R),'head snap max',max(r['head'] for r in R),'along',[r['along'] for r in R]);[print(r['site'],r['lengthM'],r['path'][0],len(r['path'])) for r in routes];print([(s['id'],s['at'],s['roadGapM'],s['groundM'],s['waterM'],s['within60M']) for s in sites],os.path.getsize(sys.argv[1]),[len(l) for l in lines])
