# 리캡 표지 선화 3단계 — 픽셀랩 그림을 사진 자리에 맞추고(크기 · 위치) 진하기를 고르게 한 뒤 획까지 뽑는다 → all/w/NN/out/<id>.webp·.json, 확인판 v.png
#   「비용」이 1 을 넘으면 다른 얼굴로 나온 것이다 — 다시 뽑는다. 올린 뒤 RecapSketch 의 ART 번호를 올린다.
import cv2,numpy as np,json,sys,os,importlib.util,subprocess
from scipy.optimize import minimize
from multiprocessing import Pool
R=os.path.dirname(os.path.abspath(__file__))+'/'
sp=importlib.util.spec_from_file_location('rs',R+'recap-sketch.py');rs=importlib.util.module_from_spec(sp);sp.loader.exec_module(rs)
L=json.load(open('names.json'));W,H=640,800;ORIG=os.getcwd()
def old(i):
    g=cv2.resize(cv2.imread(f'{ORIG}/sk/{i}.png',0),(W,H),interpolation=cv2.INTER_AREA).astype(np.float32)
    bg=cv2.medianBlur(cv2.morphologyEx(g.astype(np.uint8),cv2.MORPH_CLOSE,np.ones((15,15))),31).astype(np.float32)
    return np.clip((bg-g-10)/110,0,1)**.8
def eyes(i,a):
    if i[:8] in rs.EYES and not i.startswith('de588497'):return rs.EYES[i[:8]]
    e=cv2.GaussianBlur(a,(0,0),5);e[:200]=0;e[420:]=0;e[:,:200]=0;e[:,440:]=0
    y1,x1=np.unravel_index(e.argmax(),e.shape);e[:,max(0,x1-60):x1+60]=0;y2,x2=np.unravel_index(e.argmax(),e.shape)
    return ((y1+y2)/2,min(x1,x2),max(x1,x2))
def go(k):
    os.chdir(ORIG);i,n=L[k-1];p=f'all/fin/{k:02d}.png'
    if not os.path.exists(p):return
    g=cv2.imread(p,0);a=old(i);E=eyes(i,a)
    d=255.-g;d[d<14]=0
    ink=d[d>0];d=np.clip(d*79/np.percentile(ink,80),0,110)
    # 자리 맞추기
    dt=cv2.distanceTransform((a<.25).astype(np.uint8),cv2.DIST_L2,5)
    q=np.argwhere(d>40)[:, ::-1].astype(float);q=q[(q[:,1]<350)];q[:,0]*=W/408;q[:,1]*=H/512
    c=np.array([320.,300.]);
    def cost(v):
        z=(q-c)*[v[0],v[1]]+c+[v[2],v[3]];x=np.clip(z,0,[W-1,H-1]).astype(int);s=np.minimum(dt[x[:,1],x[:,0]],25);s.sort();return s[:int(len(s)*.85)].mean()+30*abs(v[0]-v[1])
    b=min(((cost((s,s,tx,ty)),s,tx,ty) for s in np.arange(.88,1.2,.02) for tx in range(-24,25,6) for ty in range(-42,43,6)))
    r=minimize(cost,(b[1],b[1],b[2],b[3]),method='Nelder-Mead',options={'initial_simplex':[(b[1],b[1],b[2],b[3])]+[(b[1]+x,b[1]+y,b[2]+u,b[3]+w) for x,y,u,w in((.02,.02,0,0),(0,.02,0,0),(0,0,4,0),(0,0,0,4))]});v=r.x
    OW,OH=816,1024;K=OW/W
    M=np.array([[W/408*v[0]*K,0,(c[0]*(1-v[0])+v[2])*K],[0,H/512*v[1]*K,(c[1]*(1-v[1])+v[3])*K]])
    al=cv2.warpAffine(np.clip(d*1.6,0,190).astype(np.uint8),M,(OW,OH),flags=cv2.INTER_NEAREST)
    wd=f'{ORIG}/all/w/{k:02d}';os.makedirs(wd+'/sk',exist_ok=True);os.chdir(wd);os.makedirs('out',exist_ok=True)
    cv2.imwrite(f'sk/{i}.png',cv2.resize(255-al,None,fx=2,fy=2,interpolation=cv2.INTER_NEAREST))
    rs.EYES[i[:8]]=E;rs.ROUGH.add(i[:8]);rs.run(i)
    subprocess.run([sys.executable,R+'recap-sketch-split.py',f'out/{i}.json',str(int(E[0]+1.95*(E[2]-E[1])))],check=True)
    o=np.zeros((OH,OW,4),np.uint8);o[...,:3]=(52,38,30);o[...,3]=al;cv2.imwrite(f'out/{i}.webp',o,[cv2.IMWRITE_WEBP_QUALITY,101])
    # 확인판: 사진 위 겹침 | 획 차례 색 | 완성
    ph=cv2.resize(cv2.imread(f'{ORIG}/ph/{i}.jpg'),(W,H));m=cv2.resize(al,(W,H),interpolation=cv2.INTER_AREA)[...,None]/160.
    ov=(ph*(1-np.clip(m,0,1))+np.array([0,230,255])*np.clip(m,0,1)).astype(np.uint8)
    j=json.load(open(f'out/{i}.json'));pal=[(0,0,255),(160,160,160),(0,160,0),(255,0,0),(255,160,0),(200,0,200),(0,140,255),(0,0,0),(0,100,100)];c2=np.full((H,W,3),255,np.uint8);t=0
    for z,nn in enumerate(j['g']):
        for s in j['s'][t:t+nn]:cv2.polylines(c2,[np.array(s,np.int32).reshape(-1,1,2)],False,pal[z],2)
        t+=nn
    fi=cv2.cvtColor(cv2.resize(255-al,(W,H),interpolation=cv2.INTER_AREA),cv2.COLOR_GRAY2BGR)
    im=np.hstack([ov,c2,fi]);cv2.putText(im,str(k),(10,40),0,1.3,(0,255,255),3);cv2.imwrite('v.png',im)
    print(k,n,'비용',round(b[0],1),'->',round(r.fun,1),'배율',v.round(2),j['g'],flush=True)
if __name__=='__main__':
    ks=[int(x) for x in sys.argv[1].split(',')]
    with Pool(4) as p:p.map(go,ks,chunksize=1)
