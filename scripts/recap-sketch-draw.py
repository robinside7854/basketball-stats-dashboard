# 리캡 선화 1단계 — 프로필 사진(ph/<id>.jpg) → 연필 선화(sk/<id>.png). 제미나이. 다음 = recap-sketch.py
import json,base64,sys,time,urllib.request
from concurrent.futures import ThreadPoolExecutor
M='gemini-3-pro-image'
P='''Redraw this exact photo as a hand-drawn pencil line sketch, like a manga artist's rough key drawing: confident black pencil lines on a pure white background. Keep EXACTLY the same framing, position, size and proportions as the photo so that the drawing can be laid over it: every feature (eyes, nose, mouth, ears, jaw, hair outline, neckline, shoulders) must sit at the same pixel position. Preserve the person's likeness. Draw: face contour, jaw, ears, eyebrows, eyes with pupils, nose, lips, a few expression lines, hair outline plus many flowing hair strands, neck, jersey neckline and arm trims, some light hatching for shadow under the jaw. Lines only: no solid black fills, no gray wash, no background, no text, no border, no signature.'''
# E안(2026-12-23 운영진 시험 · 김로빈) — 거칠게 겹친 만화 드로잉. 쓰려면 뒤에 manga 를 붙인다: recap-sketch-draw.py <id> manga
if sys.argv[2:]==['manga']:P='''Redraw the person in this photo in the drawing style of the Slam Dunk manga (Takehiko Inoue, later realistic volumes). He is a real person, NOT a Slam Dunk character: keep his own face, eye shape, face shape and his own short centre-parted hair so friends recognise him at once. Keep EXACTLY the same framing, position, size, head angle and proportions as the photo so the drawing can be laid over it (eyes, nose, mouth, ears, jaw, hair outline, neckline, shoulders at the same pixel position). Raw key-animation look: rough living pencil and pen strokes on blank paper, broken and overlapping contour lines, varied line weight, visible searching strokes, quick hatching for shadow under the jaw, neck and jersey folds, hair in clumped tapering strokes, bold brows of parallel strokes, focused determined eyes. Black on pure white background only, no gray wash, no large black fills, no text, no letters, no logo, no border, no signature.'''
def one(i):
    d=base64.b64encode(open(f'ph/{i}.jpg','rb').read()).decode()
    b={'contents':[{'parts':[{'inline_data':{'mime_type':'image/jpeg','data':d}},{'text':P}]}],'generationConfig':{'responseModalities':['IMAGE'],'imageConfig':{'aspectRatio':'4:5','imageSize':'1K'}}}
    for k in range(4):
        try:
            r=urllib.request.Request(f'https://generativelanguage.googleapis.com/v1beta/models/{M}:generateContent',data=json.dumps(b).encode(),headers={'Content-Type':'application/json','x-goog-api-key':'dummy'})
            j=json.load(urllib.request.urlopen(r,timeout=100))
            for p in j['candidates'][0]['content']['parts']:
                q=p.get('inlineData') or p.get('inline_data')
                if q: open(f'sk/{i}.png','wb').write(base64.b64decode(q['data']));print('ok',i,flush=True);return
            print('noimg',i,str(j)[:200],flush=True)
        except Exception as e:
            t=e.read()[:200] if hasattr(e,'read') else e;print('ERR',i,t,flush=True);time.sleep(4)
with ThreadPoolExecutor(6) as e: list(e.map(one,sys.argv[1].split(',')))
