# 얇은 스케치 획 다듬기 — 목까지 이어진 턱선을 잘라 얼굴선이 먼저 그려지게 한다. 쓰는 법: recap-sketch-split.py out/<id>.json [턱 높이 — 눈 높이 + 두 눈 사이의 1.95배]
import json,math,sys
p=sys.argv[1];Y=int(sys.argv[2]) if len(sys.argv)>2 else 456
j=json.load(open(p));Z=[];i=0
for n in j['g']:Z.append(j['s'][i:i+n]);i+=n
pts=lambda s:list(zip(s[0::2],s[1::2]));fl=lambda q:[v for a in q for v in a]
ln=lambda q:sum(math.dist(a,b) for a,b in zip(q,q[1:]));mean=lambda q,k:sum(a[k] for a in q)/len(q)
face=[];neck=[]
for s in Z[0]+Z[1]:                              # 얼굴선 · 목 차례 모두 턱 높이에서 자른다
    q=pts(s);cur=[q[0]];runs=[]
    for a,b in zip(q,q[1:]):
        if (a[1]<Y)!=(b[1]<Y):
            m=(round(a[0]+(b[0]-a[0])*(Y-a[1])/(b[1]-a[1])),Y);cur.append(m);runs.append(cur);cur=[m]
        cur.append(b)
    for r in runs+[cur]:
        if len(r)>1:(face if mean(r,1)<Y else neck).append(r)
neck.sort(key=lambda q:-min(3,int(ln(q)//50)))
face=[q if q[0][1]<=q[-1][1] else q[::-1] for q in face]
face.sort(key=lambda q:(-min(3,int(ln(q)//50)),q[0][0]))
Z[0]=[fl(q) for q in face];Z[1]=[fl(q) for q in neck]
json.dump({'g':[len(z) for z in Z],'s':sum(Z,[])},open(p,'w'),separators=(',',':'))
