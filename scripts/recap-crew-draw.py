# 리캡 픽셀 캐릭터 1단계 — 프로필 사진(ph/<id>.jpg) → 후보 네 장(px/<id>-0~3.png, 초록 유니폼). 픽셀랩 한 명 10회. 다음 = recap-crew-color.py
import json,base64,sys,time,os,io,urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
API='https://api.pixellab.ai/v2'
def call(m,p,b=None):
    for k in range(6):
        try:
            r=urllib.request.Request(API+p,method=m,data=json.dumps(b).encode() if b else None,headers={'Content-Type':'application/json','User-Agent':'curl/8'})
            return json.load(urllib.request.urlopen(r,timeout=90))
        except urllib.error.HTTPError as e:
            t=e.read()[:300]
            if e.code in(429,500,502,503): time.sleep(6);continue
            raise RuntimeError(str(e.code)+str(t))
def b64(im,f='PNG'):
    b=io.BytesIO();im.save(b,f);return base64.b64encode(b.getvalue()).decode()
def one(id,extra='',style=None):
    im=Image.open(f'ph/{id}.jpg').convert('RGB').crop((80,30,560,630)).resize((410,512))
    body={'description':f'cute chibi pixel art basketball player character with a very big head (head is 45% of the total height), detailed recognizable face, based on the man in the reference photo, same hairstyle, hair color, face shape and glasses if any{extra}. standing straight facing the viewer, both hands on hips, confident friendly smile, wearing a plain bright green sleeveless basketball jersey and bright green shorts, white socks, white sneakers. full body from head to shoes, centered, no text, no ball',
     'image_size':{'width':128,'height':128},'no_background':True,
     'reference_images':[{'image':{'type':'base64','base64':b64(im),'format':'png'},'size':{'width':410,'height':512},'usage_description':'the person: copy face, hair and glasses'}]}
    if style:
        s=Image.open(style);body['style_image']={'image':{'type':'base64','base64':b64(s),'format':'png'},'size':{'width':s.width,'height':s.height},'usage_description':'same pixel art style, pose, body proportions, size and outfit'}
        body['style_options']={'color_palette':False,'outline':True,'detail':True,'shading':True}
    j=call('POST','/generate-image-v2',body);jid=j.get('background_job_id') or j.get('id')
    for _ in range(80):
        time.sleep(5);r=call('GET',f'/background-jobs/{jid}')
        if r['status'] in('completed','failed'):break
    if r['status']!='completed': print(id,'FAIL',str(r)[:300]);return
    L=r['last_response'];im=L.get('images') or [L.get('image')]
    for i,x in enumerate(im):
        d=x['base64'].split(',')[-1];raw=base64.b64decode(d)
        try:o=Image.open(io.BytesIO(raw))
        except Exception:o=Image.frombytes('RGBA',(x.get('width',128),x.get('height',128)),raw)
        o.convert('RGBA').save(f'px/{id}-{i}.png')
    print(id,len(im),flush=True)
if __name__=='__main__':
    ids=sys.argv[1].split(',');st=sys.argv[2] if len(sys.argv)>2 else None
    with ThreadPoolExecutor(6) as e:
        for f in [e.submit(one,i,'',st) for i in ids]:
            try:f.result()
            except Exception as x:print('ERR',x)
