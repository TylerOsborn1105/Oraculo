from PIL import Image
import numpy as np, json, os, statistics
res=json.load(open('scripts/bands.json'))
hs=sorted(v['bottom']-v['top'] for v in res.values() if v); med=statistics.median(hs)
src='assets/cards/tarot'
out={}
for k,v in res.items():
    if not v: continue
    if v['bottom']-v['top']>0.095: v['top']=round(v['bottom']-med,4)
    im=Image.open(f'{src}/{k}.jpg').convert('RGB'); a=np.asarray(im).copy(); h,w,_=a.shape
    g=a.mean(axis=2)
    t,b=int(round(v['top']*h)),int(round(v['bottom']*h))-1
    # border thickness: dark rows at top/bottom of band
    dk=lambda y:(g[y,int(w*.12):int(w*.88)]<120).mean()
    ti=t
    while ti<b and dk(ti)>=0.5: ti+=1
    bi=b
    while bi>t and dk(bi)>=0.5: bi-=1
    mid=g[ti+2:bi-1]
    cols=(mid<110).mean(axis=0)
    left=next(x for x in range(w) if cols[x]>0.7); right=next(x for x in range(w-1,-1,-1) if cols[x]>0.7)
    while left+1<w and cols[left+1]>0.5: left+=1
    while right-1>0 and cols[right-1]>0.5: right-=1
    region=a[ti+1:bi, left+1:right]
    light=region.reshape(-1,3)[region.reshape(-1,3).mean(axis=1)>140]
    col=np.median(light,axis=0) if len(light) else np.array([200,195,185])
    rng=np.random.default_rng(1)
    fill=np.clip(col+rng.normal(0,3,(bi-ti-1,right-left-1,1)),0,255).astype(np.uint8)
    a[ti+1:bi, left+1:right]=fill
    Image.fromarray(a).save(f'{src}/{k}.jpg',quality=90)
    out[k]={'top':round((ti+1)/h,4),'bottom':round(bi/h,4),'left':round((left+1)/w,4),'right':round(right/w,4)}
json.dump(out,open('scripts/bands_final.json','w'))
print(len(out))
