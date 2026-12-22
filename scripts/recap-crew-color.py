# 리캡 픽셀 캐릭터 2단계 — 고른 후보의 초록 유니폼을 노랑(나)·남색(동료)으로 바꿔 public/recap/crew 에 저장 + src/lib/recap/crew.ts. 실행: crew.py <id앞4자>=<후보번호> …
import numpy as np,glob,os,sys,colorsys
from PIL import Image
ids=[l.split()[0] for l in open('ph/list.txt')]
pick={'6658':1,'232b':2,'12db':2,'4a39':3,'58b9':2,'624f':1,'82cf':3,'b1c7':2,'a4fa':3,'fd05':3,'7b8b':2,'8b9a':2,'060d':3}
for a in sys.argv[1:]:
    k,v=a.split('=');pick[k]=int(v)
O='public/recap/crew/'
YEL=[(110,72,8),(176,120,10),(232,170,20),(248,200,60)];NAVY=[(14,24,48),(27,42,74),(48,68,110),(74,98,146)]
def rec(a,P):
    r=a[...,:3].astype(float)/255;mx=r.max(2);mn=r.min(2);g=(r[...,1]>=mx-1e-6)&(r[...,1]>r[...,0]*1.12)&(r[...,1]>r[...,2]*1.12)&(mx>.16)&(a[...,3]>0)
    v=r[...,1][g]; o=a.copy()
    if v.size:
        top=np.percentile(v,60)  # 옷의 주된 밝기
        t=np.clip((v/top),0,1.25)
        xs=[.0,.55,1.0,1.25];Q=np.array([P[0],P[1],P[2],P[3]],float)
        for c in range(3):o[...,c][g]=np.interp(t,xs,Q[:,c])
    return o
n=0
for i in ids:
    f=f'px/{i}-{pick.get(i[:4],0)}.png'
    if not os.path.exists(f):print('없음',i);continue
    a=np.array(Image.open(f).convert('RGBA'));a[...,3]=np.where(a[...,3]>127,255,0)
    ys,xs=np.where(a[...,3]>0);cx=(np.percentile(xs,2)+np.percentile(xs,98))/2;b=ys.max()+1
    for suf,P in(('-me',YEL),('',NAVY)):
        im=Image.new('RGBA',(72,120));src=Image.fromarray(rec(a,P));im.paste(src,(round(36-cx),120-b));im.quantize(48,method=2).save(O+i+suf+'.png',optimize=True)
    n+=1
have=sorted({os.path.basename(f)[:36] for f in glob.glob(O+'*.png')})
open('src/lib/recap/crew.ts','w').write("// 픽셀 캐릭터가 있는 선수(public/recap/crew/<id>.png · 내 것은 <id>-me.png 노란 유니폼) — 2026-12-22 픽셀랩으로 프로필 사진에서 만듦.\n//   새 선수를 더하면 그림 두 장과 여기 한 줄.\nexport const CREW: ReadonlySet<string> = new Set([\n"+''.join(f"  '{x}',\n" for x in have)+"])\n")
print(n,len(have))
S=Image.new('RGB',(10*120,8*140),'#f5ead2')
for k,i in enumerate(ids):
    for r,suf in enumerate(('-me','')):
        try:m=Image.open(O+i+suf+'.png').convert('RGBA');S.paste(m,(k%10*120+10,(k//10*2+r)*140+10),m)
        except Exception:pass
S.resize((1800,1680),0).save('px/crew.png')
