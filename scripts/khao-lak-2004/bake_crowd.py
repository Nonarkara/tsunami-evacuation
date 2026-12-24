"""Mapped buildings in the DDPM risk area + OpenStreetMap streets -> public/data/khao-lak-crowd.json
Run beside osm.json, ddpm/ and the baked plan: python3 bake_crowd.py <public/data> <out.json>

Every walk is the shortest mapped way to the nearest DDPM site, so the streets form trees: each node has
one next node. Nobody is counted here. A building only says where people can start and how large its
footprint is; the browser shares a chosen number of people between them.
FORMAT: nodes [lng, lat, next index or -1, site index]; width [m per node, for the link that leaves it];
starts [node index, footprint m2, metres from the building to the street]."""
import sys,json,math,heapq,glob,os,runpy
from rasterio.warp import transform
from shapely.geometry import Polygon,Point
from shapely.ops import unary_union,transform as reproject
from shapely.prepared import prep
data,out=sys.argv[1:3];here=os.path.dirname(os.path.abspath(__file__))
risk=runpy.run_path(here+'/read_ddpm_sheets.py')['risk'];zone=prep(unary_union(list(risk.values())).buffer(6))
utm=lambda P:list(zip(*transform('EPSG:4326','EPSG:32647',[p[0] for p in P],[p[1] for p in P])))
sites=json.load(open(data+'/khao-lak-plan.json'))['sites'];osm=json.load(open('osm.json'))['elements']
N={e['id']:(e['lon'],e['lat']) for e in osm if e['type']=='node'};G={}
def m(a,b):return math.hypot((a[0]-b[0])*109990,(a[1]-b[1])*111195)
# Assumed usable width, metres, by OpenStreetMap road class. Not surveyed.
WIDE=dict(trunk=8,trunk_link=6,primary=8,primary_link=6,secondary=6,tertiary=6,unclassified=4,residential=4,living_street=4,service=3,track=3,pedestrian=4,footway=2,path=1.5,steps=1.5)
for e in osm:
    t=e.get('tags',{});w=WIDE.get(t.get('highway'))
    if e['type']!='way' or not w or t.get('access') in('private','no') or t.get('foot') in('no','private'):continue
    ids=[n for n in e['nodes'] if n in N]
    for a,b in zip(ids,ids[1:]):
        k=max(1,math.ceil(m(N[a],N[b])/20));chain=[a]
        for q in range(1,k):n=(e['id'],a,b,q);N[n]=tuple(N[a][d]+(N[b][d]-N[a][d])*q/k for d in(0,1));chain.append(n)
        chain.append(b)
        for u,v in zip(chain,chain[1:]):
            d=m(N[u],N[v])
            if d:G.setdefault(u,[]).append((v,d,w));G.setdefault(v,[]).append((u,d,w))
seen=set();best=[]
for s in G:
    if s in seen:continue
    st=[s];seen.add(s);g=[]
    while st:
        a=st.pop();g.append(a)
        for b,_,_ in G[a]:
            if b not in seen:seen.add(b);st.append(b)
    if len(g)>len(best):best=g
near=lambda p:min(best,key=lambda n:m(N[n],p))
cost={};nxt={};site={};wid={};q=[]
for i,s in enumerate(sites):
    n=near(s['at']);cost[n]=0;site[n]=i;heapq.heappush(q,(0,i,n))
c=len(sites)
while q:
    d,_,a=heapq.heappop(q)
    if d>cost[a]:continue
    for b,l,w in G[a]:
        if d+l<cost.get(b,1e18):cost[b]=d+l;nxt[b]=a;site[b]=site[a];wid[b]=w;c+=1;heapq.heappush(q,(d+l,c,b))
starts={};far=used=0;gaps=[]
for f in sorted(glob.glob(data+'/buildings-khao-lak-*.json')):
    for b in json.load(open(f))['features']:
        R=b['geometry']['coordinates'][0];ll=Polygon(R).representative_point();P=Polygon(utm(R))
        if b['properties']['osm'] in starts or not(98.233<ll.x<98.27 and 8.635<ll.y<8.713) or not zone.contains(P.representative_point()):continue
        n=near((ll.x,ll.y));gap=m(N[n],(ll.x,ll.y))
        if gap>150:far+=1;continue
        starts[b['properties']['osm']]=(n,round(P.area),round(gap));gaps.append(gap)
keep={}
def add(n):
    path=[]
    while n not in keep:
        path.append(n);keep[n]=None
        if n not in nxt:break
        n=nxt[n]
for n,_,_ in starts.values():add(n)
order=sorted(keep,key=lambda n:cost[n]);at={n:i for i,n in enumerate(order)}
o=dict(note='Shortest mapped walk to the nearest DDPM site on OpenStreetMap ways. DDPM prints arrows, not these walks. Not surveyed.',license='ODbL, © OpenStreetMap contributors',
 nodes=[[round(N[n][0],6),round(N[n][1],6),at[nxt[n]] if n in nxt else -1,site[n]] for n in order],width=[wid.get(n,0) for n in order],starts=[[at[n],a,g] for n,a,g in starts.values()])
json.dump(o,open(out,'w'),ensure_ascii=False,separators=(',',':'))
C=sorted(cost[n] for n,_,_ in starts.values())
print('buildings',len(starts),'too far from a street',far,'nodes',len(order),'KB',os.path.getsize(out)//1024,'gap max',round(max(gaps)),'walk m median',round(C[len(C)//2]),'max',round(C[-1]),'per site',[sum(site[n]==i for n,_,_ in starts.values()) for i in range(len(sites))])
# Do the walks agree with the arrows DDPM printed?
plan=json.load(open(data+'/khao-lak-plan.json'));same=0;tot=0
for a,b in plan['arrows']:
    k=near(a)
    if k in nxt:
        v=N[nxt[k]];dot=(b[0]-a[0])*(v[0]-N[k][0])+(b[1]-a[1])*(v[1]-N[k][1]);tot+=1;same+=dot>0
print('arrows whose street the crowd walks the same way',same,'of',tot)
