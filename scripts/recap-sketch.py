# 연필 선화 → 알파 그림(webp) + 그리는 순서(획) JSON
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
def run(i):
    g=cv2.imread(f'sk/{i}.png',0);g=cv2.resize(g,(W,H),interpolation=cv2.INTER_AREA).astype(np.float32)
    bg=cv2.medianBlur(cv2.morphologyEx(g.astype(np.uint8),cv2.MORPH_CLOSE,np.ones((15,15))),31).astype(np.float32)
    a=np.clip((bg-g-10)/110,0,1)**.8
    rgba=np.zeros((H,W,4),np.uint8);rgba[...,:3]=(52,38,30);rgba[...,3]=(a*255).astype(np.uint8)
    cv2.imwrite(f'out/{i}.webp',rgba,[cv2.IMWRITE_WEBP_QUALITY,72])
    b=cv2.GaussianBlur(a,(0,0),.8)>.17
    S=[s for s in trace(skeletonize(b)) if len(s)>=9]
    # 눈 — 가운데 위쪽에서 가장 까만 두 덩이
    e=cv2.GaussianBlur(a,(0,0),5);e[:200]=0;e[420:]=0;e[:,:200]=0;e[:,440:]=0
    y1,x1=np.unravel_index(e.argmax(),e.shape);e[:,max(0,x1-60):x1+60]=0;y2,x2=np.unravel_index(e.argmax(),e.shape)
    ey=(y1+y2)/2;ex=(x1+x2)/2;d=abs(x1-x2) or 110
    def zone(s):
        m=np.mean(s,0);y=(m[0]-ey)/d;x=(m[1]-ex)/d
        if abs(x)<1.0 and -.22<y<.25:return 5       # 눈
        if abs(x)<.95 and -.5<y<=-.22:return 4      # 눈썹
        if abs(x)<.62 and .25<=y<1.25:return 3      # 코·입
        if y>1.75:return 0                           # 목·유니폼
        if y>-.5:return 1                            # 얼굴선·귀
        return 2                                     # 머리
    Z=[[] for _ in range(6)]
    for s in S:Z[zone(s)].append(s)
    out=[]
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
    json.dump(out,open(f'out/{i}.json','w'),separators=(',',':'))
    print(i,len(out),os.path.getsize(f'out/{i}.json')//1024,os.path.getsize(f'out/{i}.webp')//1024,round(ey),round(d))
if __name__=='__main__':run(sys.argv[1])
