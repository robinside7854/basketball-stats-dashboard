#!/usr/bin/env python3
"""새 팀장 드래프트 캐릭터 만들기(2026-12-12) — 몸·동작은 기존 캐릭터 그대로, 피부색·머리색만 바꾼다.

쓰는 법(저장소 맨 위에서):
  python3 scripts/draft-character.py --body <기존 선수 id> --to <새 팀장 선수 id> [--skin light|medium|tan|#rrggbb] [--hair black|brown|gray|white|#rrggbb]
  → public/draft-show/p-<새 id>-<동작>.png 10장 + 확인용 그림 scratch(--preview 폴더)
  그다음 src/components/league/draftShowArt.tsx 의 PLAYER_ART 에 새 id 한 줄 + ART_VER 숫자 올리기.

어떻게: 칸(프레임)마다 얼굴(가장 큰 살색 덩어리, 그림 위쪽 절반)을 찾고,
  ① 살색 = 그림 전체의 살색 칸(손 포함) → 밝기를 지킨 채 새 피부색으로
  ② 머리 = 얼굴 칸 위·옆 가까이의 어두운 칸 → 밝기를 지킨 채 새 머리색으로.
  안경·수염·머리 모양은 못 바꾼다 — 그런 사람은 비슷한 몸(안경 낀 몸 등)을 고른다.
"""
import argparse, colorsys, os, sys
from PIL import Image

ART = os.path.join(os.path.dirname(__file__), '..', 'public', 'draft-show')
MOODS = ['arrive', 'walk', 'nervous', 'think', 'fold', 'point', 'cheer', 'clap', 'slump', 'clutch']
SKIN = {'light': (240, 196, 164), 'medium': (214, 160, 120), 'tan': (176, 118, 82)}
HAIR = {'black': (28, 24, 24), 'brown': (92, 58, 36), 'gray': (150, 148, 146), 'white': (214, 212, 208)}

def hexrgb(v, table):
    if v in table: return table[v]
    v = v.lstrip('#'); return tuple(int(v[i:i + 2], 16) for i in (0, 2, 4))

def is_skin(p):
    r, g, b, a = p
    if a == 0: return False
    h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
    return 0.02 <= h <= 0.11 and 0.18 <= s <= 0.62 and v >= 0.42 and r > g > b

def lum(p): return (0.3 * p[0] + 0.59 * p[1] + 0.11 * p[2]) / 255

def shade(target, ratio):
    return tuple(max(0, min(255, round(c * ratio))) for c in target)

def components(mask, w, h):
    seen = set(); out = []
    for (x, y) in mask:
        if (x, y) in seen: continue
        stack = [(x, y)]; seen.add((x, y)); comp = []
        while stack:
            cx, cy = stack.pop(); comp.append((cx, cy))
            for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                if (nx, ny) in mask and (nx, ny) not in seen: seen.add((nx, ny)); stack.append((nx, ny))
        out.append(comp)
    return out

def recolor_frame(px, x0, fw, fh, skin_to, hair_to, skin_ref):
    opaque = [(x, y) for y in range(fh) for x in range(x0, x0 + fw) if px[x, y][3] > 0]
    if not opaque: return
    top = min(y for _, y in opaque); bot = max(y for _, y in opaque)
    skin = {(x, y) for (x, y) in opaque if is_skin(px[x, y])}
    upper = {(x, y) for (x, y) in skin if y <= top + (bot - top) * 0.55}
    comps = sorted(components(upper, fw, fh), key=len, reverse=True)
    face = comps[0] if comps else []
    if skin_to:
        for (x, y) in skin:
            p = px[x, y]; px[x, y] = shade(skin_to, lum(p) / skin_ref) + (p[3],)
    if hair_to and face:
        fx0 = min(x for x, _ in face); fx1 = max(x for x, _ in face)
        fy0 = min(y for _, y in face); fy1 = max(y for _, y in face)
        fwid = fx1 - fx0 + 1; fhei = fy1 - fy0 + 1
        cy = fy0 + fhei * 0.45
        for y in range(max(0, int(fy0 - fhei * 0.6)), int(cy) + 1):
            for x in range(int(fx0 - fwid * 0.2), int(fx1 + fwid * 0.2) + 1):
                if not (x0 <= x < x0 + fw): continue
                p = px[x, y]
                if p[3] == 0 or (x, y) in skin: continue
                if lum(p) < 0.33:
                    # 머리 밝기 = 원래 칸 밝기의 상대값(어두운 테두리는 그대로 어둡게)
                    ratio = 0.55 + lum(p) * 1.6
                    px[x, y] = shade(hair_to, ratio) + (p[3],)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--body', required=True); ap.add_argument('--to', required=True)
    ap.add_argument('--skin'); ap.add_argument('--hair'); ap.add_argument('--preview')
    a = ap.parse_args()
    skin_to = hexrgb(a.skin, SKIN) if a.skin else None
    hair_to = hexrgb(a.hair, HAIR) if a.hair else None
    if not skin_to and not hair_to: sys.exit('--skin 이나 --hair 중 하나는 있어야 해요')
    made = []
    for m in MOODS:
        src = os.path.join(ART, f'p-{a.body}-{m}.png')
        if not os.path.exists(src): sys.exit(f'몸 그림이 없어요: {src}')
        im = Image.open(src).convert('RGBA'); w, h = im.size; fw = h  # 칸 = 정사각형
        px = im.load()
        sk = [lum(px[x, y]) for y in range(h) for x in range(w) if is_skin(px[x, y])]
        skin_ref = sorted(sk)[len(sk) * 3 // 4] if sk else 0.7
        for f in range(w // fw): recolor_frame(px, f * fw, fw, h, skin_to, hair_to, skin_ref)
        out = os.path.join(ART, f'p-{a.to}-{m}.png'); im.save(out, optimize=True); made.append((m, im, fw))
    if a.preview:
        os.makedirs(a.preview, exist_ok=True)
        sheet = Image.new('RGBA', (len(made) * 128, 128), (5, 6, 10, 255))
        for i, (m, im, fw) in enumerate(made):
            sheet.alpha_composite(im.crop((0, 0, fw, fw)).resize((128, 128), Image.NEAREST), (i * 128, 0))
        p = os.path.join(a.preview, f'{a.to}-preview.png'); sheet.resize((sheet.width * 2, 256), Image.NEAREST).save(p); print('확인용 그림:', p)
    print('만든 그림', len(made), '장 — 이제 draftShowArt.tsx PLAYER_ART 에 id 추가 · ART_VER 올리기')

if __name__ == '__main__': main()
