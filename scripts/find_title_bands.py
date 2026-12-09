from PIL import Image
import numpy as np, os, json
d='assets/cards/tarot'
expect=lambda k: k.startswith('major') or k.split('_')[1] in ('01','11','12','13','14')
res={}
for f in sorted(os.listdir(d)):
    k=f[:-4]
    if not expect(k): res[k]=None; continue
    a=np.asarray(Image.open(f'{d}/{f}').convert('L')).astype(int); h,w=a.shape
    x0,x1=int(w*0.12),int(w*0.88)
    dk=np.array([(a[y,x0:x1]<120).mean() for y in range(h)])
    bot=max(y for y in range(int(h*0.85),h) if dk[y]>=0.7)
    lo,hi=bot-int(h*0.10),bot-int(h*0.055)
    top=lo+int(np.argmax(dk[lo:hi]))
    while dk[top-1]>=0.6: top-=1
    while bot+1<h and dk[bot+1]>=0.6: bot+=1
    res[k]={'top':round(top/h,4),'bottom':round((bot+1)/h,4)}
json.dump(res,open('scripts/bands.json','w'))
hs=[v['bottom']-v['top'] for v in res.values() if v]; print(len(hs), round(min(hs),3), round(max(hs),3))
print({k:v for k,v in res.items() if v and (v['bottom']-v['top']<0.06 or v['bottom']-v['top']>0.1)})
