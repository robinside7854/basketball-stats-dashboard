# 리캡 표지 선화 2단계 — 픽셀랩 얇은 스케치(2026-12-23 전원). 한 장 25회 · 약 3분 · 동시에 8장까지.
#   사진(ph/<id>.jpg) + 제미나이 선화(sk/<id>.png — recap-sketch-draw.py) + 선 굵기 본보기(recap-sketch-style.png = 어깨선 조각)
#   ⚠ 본보기에 얼굴을 넣지 말 것 — 모두 그 사람처럼 나온다. 선화가 틀렸으면(대머리에 머리카락) 선화부터 지우고 뽑는다.
#   쓰는 법: names.json([[id,이름],…]) 있는 폴더에서  recap-sketch-pixellab.py 1,2,3 all/fin line  → 다음 = recap-sketch-fit.py 1,2,3
import sys,json,base64,time,io,os,urllib.request as u,urllib.error
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
A='https://api.pixellab.ai/v2';L=json.load(open('names.json'))
HAIR='Hair drawn as an open outline with few thin flowing strands, not filled.'
BASE="Light unfinished pencil sketch on pure white background of the man in the reference photo, like the first loose drawing of an animator before inking. Very thin one-pixel lines in soft light graphite gray, delicate and sparse, lots of empty white paper, contour strokes gently doubled in places, no guide lines, no circles, no centre cross, only a little light hatching under the jaw. {H} Thin light brows made of a few strokes. {X}Plain tank top with thin double outline trims, not filled. Use the same fine line thickness and gray as the style image (a detail of a jersey). Take the face, hair, head size and position only from the reference photo. Strong likeness. Same framing, position, face and hairstyle as the reference photo. No black areas, no thick lines, no dithering, no shading, no colour, no text."
G='He wears {} exactly as in the photo: draw the frame clearly in the same gray as the face outline, eyes visible through clear empty lenses. '
X={'이대원':'He has a moustache and a small chin beard, drawn with a few thin strokes. ','박수정':G.format('thin round glasses'),'배봉규':G.format('clear-frame glasses'),'박광열':G.format('rectangular glasses'),'구범준':G.format('thin metal glasses'),'홍상진':G.format('white-frame sports glasses'),'유승원':G.format('large sports goggles')}
def call(p,b=None):
    return json.load(u.urlopen(u.Request(A+p,data=json.dumps(b).encode() if b else None,headers={'Content-Type':'application/json','User-Agent':'curl/8'}),timeout=60))
R=lambda im:{'image':{'type':'base64','base64':enc(im),'format':'png'},'size':{'width':im.width,'height':im.height}}
def enc(im):
    b=io.BytesIO();im.save(b,'PNG');return base64.b64encode(b.getvalue()).decode()
ST=Image.open(os.path.dirname(os.path.abspath(__file__))+'/recap-sketch-style.png').convert('RGB')
DIR=sys.argv[2];LINE=sys.argv[3]=='line'
def one(k):
    i,n=L[k-1];out=f'{DIR}/{k:02d}.png'
    if os.path.exists(out):return
    h='He is COMPLETELY BALD: a smooth clean round bare scalp outline, absolutely no hair, no strands, no stubble, no hairline on the head.' if n=='서동혁' else HAIR
    P=BASE.format(H=h,X=X.get(n,''))
    if n=='서동혁':P=P.replace(', face and hairstyle',', bald head and face')
    S={'width':408,'height':512};refs=[R(Image.open(f'ph/{i}.jpg').convert('RGB').resize((408,512)))]
    if LINE:refs.append(R(Image.open(f'sk/{i}.png').convert('RGB').resize((408,512),Image.LANCZOS)));P+=' The second reference is an accurate line drawing of the same person: follow its lines for likeness and position, but redraw them thinner, lighter and sparser.'
    body={'description':P[:2000],'image_size':S,'no_background':False,'reference_images':refs,'style_image':R(ST)}
    j=None
    for t in range(40):
        try:j=call('/generate-image-v2',body)['background_job_id'];break
        except urllib.error.HTTPError as e:
            m=e.read()[:160];print('wait',k,e.code,m,flush=True)
            if e.code not in(429,503,502):return
            time.sleep(15)
    open('jobs.txt','a').write(f'{k} {j}\n')
    for _ in range(120):
        time.sleep(8)
        try:q=call('/background-jobs/'+j)
        except Exception as e:continue
        if q['status']=='processing':continue
        if q['status']!='completed':print('FAIL',k,n,str(q)[:200],flush=True);return
        raw=base64.b64decode(q['last_response']['images'][0]['base64'].split(',')[-1])
        im=Image.open(io.BytesIO(raw)).convert('RGBA') if raw[:4]==b'\x89PNG' else Image.frombytes('RGBA',(408,512),raw)
        w=Image.new('RGBA',im.size,'white');w.alpha_composite(im);w.convert('L').save(out);print('ok',k,n,flush=True);return
ks=[int(x) for x in sys.argv[1].split(',')]
with ThreadPoolExecutor(8) as e:list(e.map(one,ks))
print('DONE',flush=True)
