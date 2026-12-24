# 연필 선화 → 알파 그림(webp) + 그리는 순서(획) JSON {g: 얼굴 부분마다 획 수, s: 획}
import cv2,numpy as np,glob,json,os,sys
from skimage.morphology import skeletonize
W,H=640,800
os.makedirs('out',exist_ok=True)
def trace(sk):
    P={tuple(p) for p in np.argwhere(sk)}
    N=[(0,1),(1,0),(0,-1),(-1,0),(1,1),(1,-1),(-1,1),(-1,-1)]
    nb=lambda p:[(p[0]+a,p[1]+b) for a,b in N if (p[0]+a,p[1]+b) in P]
    out=[]
    ends=[p for p in P if len(nb(p))==1]
    def walk(p):
        L=[p];P.discard(p);d=None
        while True:
            n=nb(L[-1])
            if not n:break
            if len(L)>4:
                d=np.subtract(L[-1],L[-5]);n.sort(key=lambda q:-np.dot(np.subtract(q,L[-1]),d)/np.hypot(*np.subtract(q,L[-1])))
                q=np.subtract(n[0],L[-1])
                if np.dot(q,d)<0:break
            L.append(n[0]);P.discard(n[0])
        return L
    for p in ends:
        if p in P: out.append(walk(p))
    while P: out.append(walk(next(iter(P))))
    return out
# 눈을 잘못 찾는 사람(짙은 눈썹 · 안경)만 눈 자리를 적어 둔다: 높이, 왼눈 x, 오른눈 x
EYES={'de588497':(290,257,383),'09f8bcea':(290,274,394),'79608fa4':(298,256,386),'82c13bbf':(302,280,396),'943a06a3':(292,270,386),'b1c70d2b':(292,258,390),'eaecfb92':(297,252,370)}
LIP={'fdf567f9':.92,'eaecfb92':.69}  # 코와 입 사이를 잘못 찾는 사람
# 거친 연필 화풍(E안) — 겹친 빗금을 뭉개지 않고 한 올씩 나눈다
ROUGH={'de588497'}
def run(i):
    g=cv2.imread(f'sk/{i}.png',0);g=cv2.resize(g,(W,H),interpolation=cv2.INTER_AREA).astype(np.float32)
    bg=cv2.medianBlur(cv2.morphologyEx(g.astype(np.uint8),cv2.MORPH_CLOSE,np.ones((15,15))),31).astype(np.float32)
    a=np.clip((bg-g-10)/110,0,1)**.8
    rgba=np.zeros((H,W,4),np.uint8);rgba[...,:3]=(52,38,30);rgba[...,3]=(a*255).astype(np.uint8)
    cv2.imwrite(f'out/{i}.webp',rgba,[cv2.IMWRITE_WEBP_QUALITY,72])
    b=cv2.GaussianBlur(a,(0,0),.6)>.34 if i[:8] in ROUGH else cv2.GaussianBlur(a,(0,0),.8)>.17
    S=[s for s in trace(skeletonize(b)) if len(s)>=9]
    # 눈 — 가운데 위쪽에서 가장 까만 두 덩이
    e=cv2.GaussianBlur(a,(0,0),5);e[:200]=0;e[420:]=0;e[:,:200]=0;e[:,440:]=0
    y1,x1=np.unravel_index(e.argmax(),e.shape);e[:,max(0,x1-60):x1+60]=0;y2,x2=np.unravel_index(e.argmax(),e.shape)
    ey=(y1+y2)/2;ex=(x1+x2)/2;d=abs(x1-x2) or 110
    if i[:8] in EYES:ey,x1,x2=EYES[i[:8]];ex=(x1+x2)/2;d=x2-x1
    # 코와 입 · 눈썹과 눈 사이 = 그 언저리에서 잉크가 가장 적은 줄(사람마다 비율이 다르다)
    def gap(lo,hi,half):
        r=a[int(ey+lo*d):int(ey+hi*d),int(ex-half*d):int(ex+half*d)].sum(1);r=np.convolve(r,np.ones(5)/5,'same')
        r[:3]=r[-3:]=1e9;return lo+r.argmin()/d
    brow=gap(-.38,-.1,.85);lip=LIP.get(i[:8]) or gap(.62,.95,.4)
    # 0 얼굴선·귀 1 목·유니폼 2 머리 3·4 눈썹(왼·오) 5·6 눈(왼·오) 7 코 8 입 — 화면(RecapSketch)이 이 차례로 하나씩 그린다
    def zone(s):
        m=np.mean(s,0);y=(m[0]-ey)/d;x=(m[1]-ex)/d;r=int(x>0);h,w=np.ptp(s,0)/d
        rim=.35<h<.9 and .27<=y<.6 and .25<abs(x)<.88     # 안경테 아래쪽 — 눈과 함께
        if rim:return 5+r
        if y>1.75:return 1                           # 목·유니폼
        if abs(x)<.3 and w<.45 and 1.3<=y<1.55:return 8   # 아랫입술 밑선
        if h>1 or w>1.6 or (h>.5 and y<brow):return 2 if y<-.3 else 0   # 긴 머리카락 · 턱선
        if abs(x)<.95 and brow<y<.27:return 5+r
        if abs(x)<.95 and -.55<y<=brow:return 3+r
        if abs(x)<.45 and .27<=y<lip:return 7
        if abs(x)<.62 and lip<=y<1.3:return 8
        if y>-.5:return 0
        return 2
    Z=[[] for _ in range(9)]
    for s in S:Z[zone(s)].append(s)
    out=[];G=[len(z) for z in Z]
    for z in Z:
        cur=None;big=sorted(z,key=len,reverse=True);k=max(1,len(big)//5)
        for part in(big[:k],big[k:]):              # 큰 선 먼저, 잔선은 나중
            part=list(part)
            while part:
                if cur is None:j,rev=0,False
                else:
                    c=[(min((abs(s[0][0]-cur[0])+abs(s[0][1]-cur[1]),0),(abs(s[-1][0]-cur[0])+abs(s[-1][1]-cur[1]),1)),n) for n,s in enumerate(part)]
                    (dd,r),j=min(c);rev=bool(r)
                s=part.pop(j)
                if rev:s=s[::-1]
                cur=s[-1];ap=cv2.approxPolyDP(np.array([[q[1],q[0]] for q in s],np.int32),1.1,False)[:,0]
                out.append(ap.flatten().tolist())
    json.dump({'g':G,'s':out},open(f'out/{i}.json','w'),separators=(',',':'))
    print(i,G,os.path.getsize(f'out/{i}.json')//1024,os.path.getsize(f'out/{i}.webp')//1024,round(ey),round(d))
if __name__=='__main__':run(sys.argv[1])
