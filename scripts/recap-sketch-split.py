# 얇은 스케치 획 다듬기 — 목까지 이어진 턱선을 잘라 얼굴선이 먼저 그려지게 한다. 쓰는 법: recap-sketch-split.py out/<id>.json [턱 높이 456]
import json,math,sys
p=sys.argv[1];Y=int(sys.argv[2]) if len(sys.argv)>2 else 456
j=json.load(open(p));Z=[];i=0
for n in j['g']:Z.append(j['s'][i:i+n]);i+=n
pts=lambda s:list(zip(s[0::2],s[1::2]));fl=lambda q:[v for a in q for v in a]
ln=lambda q:sum(math.dist(a,b) for a,b in zip(q,q[1:]));mean=lambda q,k:sum(a[k] for a in q)/len(q)
face=[];neck=[]
for s in Z[1]:
    q=pts(s);cur=[q[0]];runs=[]
    for a,b in zip(q,q[1:]):
        if (a[1]<Y)!=(b[1]<Y):
            m=(round(a[0]+(b[0]-a[0])*(Y-a[1])/(b[1]-a[1])),Y);cur.append(m);runs.append(cur);cur=[m]
        cur.append(b)
    for r in runs+[cur]:
        if len(r)>1:(face if mean(r,1)<Y else neck).append(r)
for s in Z[0]:                                   # 턱 밑 빗금은 목 차례로
    q=pts(s);(neck if mean(q,1)>Y+6 and ln(q)<60 and mean(q,0)<330 else face).append(q)
face=[q if q[0][1]<=q[-1][1] else q[::-1] for q in face]
face.sort(key=lambda q:(-min(3,int(ln(q)//50)),q[0][0]))
Z[0]=[fl(q) for q in face];Z[1]=[fl(q) for q in neck]
json.dump({'g':[len(z) for z in Z],'s':sum(Z,[])},open(p,'w'),separators=(',',':'))
