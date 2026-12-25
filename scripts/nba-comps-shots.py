#!/usr/bin/env python3
"""닮은 NBA 선수 1단계 — NBA 슛 기록(슛 하나 = 한 줄)을 우리 기록과 같은 네 종류로 센다.

자료: github.com/shufinskiy/nba_data 의 datasets/shotdetail_<시작 연도>.tar.xz (1996-97 시즌부터 · NBA 공식 슛 기록 모음, Apache 2.0)
  레이업 = 레이업·덩크·팁인·핑거롤 / 골밑 = 페인트존 안의 그 밖의 2점(훅·플로터·짧은 점프슛) / 미드 = 페인트존 밖 2점 / 3점
쓰는 법: python3 scripts/nba-comps-shots.py <tar.xz 폴더> <결과.json>
"""
import csv, glob, io, json, os, sys, tarfile
from concurrent.futures import ProcessPoolExecutor

RIM = ('layup', 'dunk', 'tip ', 'finger roll')

def one(path):
    out = {}
    with tarfile.open(path) as t:
        f = next(m for m in t.getmembers() if m.name.endswith('.csv'))
        for r in csv.DictReader(io.TextIOWrapper(t.extractfile(f), 'utf-8')):
            a = r['ACTION_TYPE'].lower()
            if r['SHOT_TYPE'].startswith('3'): k = 3
            elif any(w in a for w in RIM): k = 0
            elif 'Paint' in r['SHOT_ZONE_BASIC'] or 'Restricted' in r['SHOT_ZONE_BASIC']: k = 1
            else: k = 2
            v = out.setdefault(r['PLAYER_ID'], [0] * 8)
            v[k] += 1
            v[4 + k] += int(r['SHOT_MADE_FLAG'])
    return os.path.basename(path).split('.')[0].replace('shotdetail_', ''), out   # {선수 번호: [시도 레이업·골밑·미드·3점, 성공 같은 순서]}

if __name__ == '__main__':
    src, dst = sys.argv[1], sys.argv[2]
    with ProcessPoolExecutor(max_workers=max(1, min(4, (os.cpu_count() or 2) - 1))) as ex:
        res = dict(ex.map(one, sorted(glob.glob(os.path.join(src, '*.tar.xz')))))
    json.dump(res, open(dst, 'w'))
    print({y: len(p) for y, p in res.items()})
