# 리캡 선화 — 픽셀랩판(2026-12-23 시험, 김로빈). 프로필 사진(ph/<id>.jpg) → 408×512 도트 선화 → sk/<id>.png(4배) + px/<id>.webp(또렷한 알파 그림)
#   한 장 = 25회 차감 · 약 3분. 다음 = recap-sketch.py 로 획(json)을 뽑되, webp 는 px/ 것을 쓴다(recap-sketch.py 의 webp 는 도트가 뭉갠다).
import sys,json,base64,time,io,os,urllib.request as u
import numpy as np
from PIL import Image
A='https://api.pixellab.ai/v2';I=sys.argv[1]
P='Black pencil line drawing on pure white background of the man in the reference photo, realistic sports manga style: rough overlapping sketch strokes, hatching under the jaw and on the neck, bold brows, his own hairstyle in tapering strokes, basketball tank top. Same framing, position and face as the reference photo. Lines only, no colour, no gray, no text.'
def call(p,b=None):
    return json.load(u.urlopen(u.Request(A+p,data=json.dumps(b).encode() if b else None,headers={'Content-Type':'application/json','User-Agent':'curl/8'}),timeout=40))
b=io.BytesIO();Image.open(f'ph/{I}.jpg').convert('RGB').resize((408,512)).save(b,'PNG')
S={'width':408,'height':512}
j=call('/generate-image-v2',{'description':P,'image_size':S,'no_background':False,'reference_images':[{'image':{'type':'base64','base64':base64.b64encode(b.getvalue()).decode(),'format':'png'},'size':S}]})['background_job_id']
while True:
    time.sleep(8);q=call('/background-jobs/'+j)
    if q['status']!='processing':break
raw=base64.b64decode(q['last_response']['images'][0]['base64'].split(',')[-1])
im=Image.open(io.BytesIO(raw)).convert('RGBA') if raw[:4]==b'\x89PNG' else Image.frombytes('RGBA',(408,512),raw)
w=Image.new('RGBA',im.size,'white');w.alpha_composite(im);g=w.convert('L')
for d in('sk','px'):os.makedirs(d,exist_ok=True)
g.resize((1632,2048),0).save(f'sk/{I}.png')
a=np.array(g.resize((816,1024),0));o=np.zeros((*a.shape,4),np.uint8);o[...,:3]=(30,38,52);o[...,3]=np.where(a>235,0,255-a)
Image.fromarray(o).save(f'px/{I}.webp',lossless=True);print('ok',I,q.get('usage'))
