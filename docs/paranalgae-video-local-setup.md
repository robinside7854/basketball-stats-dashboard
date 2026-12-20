# 파란날개 영상 제작 — 로컬 세션 준비 지시문 (2026-12-20)

아래 「붙여 넣을 지시문」을 내 PC 의 Claude Code 로컬 세션에 그대로 붙여 넣는다.

## 왜 로컬 세션인가
- 클라우드 세션에서 유튜브 영상을 내려받으면 「로봇 확인(로그인)」으로 막힌다(2026-12-20 실측).
- 레퍼런스 영상 **읽기**는 클라우드에서도 된다 — 제미나이 API 에 유튜브 주소를 직접 넘기면 된다(같은 날 실측 성공).
- 경기 장면을 **잘라 붙이기**는 영상 파일이 있어야 하므로 로컬 PC 에서 한다.

---

## 붙여 넣을 지시문

```text
파란날개(농구 동호회) 유튜브 영상을 만들 준비를 이 PC 에 해 줘.
모든 답은 한국어로, 비개발자가 알아듣게 짧게 써 줘.

[목표]
1) 영상을 내려받고 장면을 뽑는 프로그램 설치
2) watch 스킬 설치 (영상을 장면 그림 + 자막으로 읽는 도구)
3) 파란날개 경기 영상 10초를 실제로 내려받아 보는 시험

[0단계 — 설치 전에 먼저 읽기]
- https://github.com/bradautomates/claude-video 의 README 와 skills/watch 폴더를 먼저 읽어 줘.
- 이 도구가 하는 일, 컴퓨터에 설치하는 것, 바깥으로 보내는 정보를 세 줄로 알려 주고,
  이상한 점이 없으면 다음 단계로 가.

[1단계 — 프로그램 설치 (Windows)]
- 이미 있는지 먼저 확인: python --version, ffmpeg -version, yt-dlp --version, deno --version
- 없는 것만 설치:
  winget install --id Python.Python.3.12 --exact   (파이썬 3.10 이상이면 건너뜀)
  winget install --id Gyan.FFmpeg --exact
  winget install --id yt-dlp.yt-dlp --exact
  winget install --id DenoLand.Deno --exact
- yt-dlp 는 반드시 최신판이어야 한다 (유튜브가 자주 바뀜): yt-dlp -U
- 설치가 끝나면 새 터미널에서 네 프로그램 버전이 다 나오는지 확인해 줘.
  창을 다시 열어야 하면 나에게 말해 줘.

[2단계 — watch 스킬 설치]
- 이 세션에서 아래 두 줄을 차례로 실행해 줘:
  /plugin marketplace add bradautomates/claude-video
  /plugin install watch@claude-video
- 슬래시 명령이 안 되면 터미널에서:
  claude plugin marketplace add bradautomates/claude-video
  claude plugin install watch@claude-video
- 그래도 안 되면 데스크톱 앱 「Customize → Plugins → Add → Add marketplace →
  Add from a repository」에 https://github.com/bradautomates/claude-video 를 넣는 방법을
  단계별로 안내해 줘.
- 설치 뒤 스킬의 setup.py 로 빠진 것이 없는지 점검해 줘.
  설정에서 묻는 것은: 엔진 = local, 자세히 보기 = balanced, 음성 받아쓰기 = none.
- 제미나이 키는 지금 넣지 않는다. 나중에 넣게 되면 키를 채팅에 붙여 넣으라고 하지 말고,
  내가 직접 ~/.config/watch/.env 파일을 열어 넣게 안내해 줘.

[3단계 — 시험]
- 작업 폴더: %USERPROFILE%\Videos\paranalgae-shortform\test (없으면 만들기)
- 파란날개 경기 영상 30초~40초 부분만 내려받기:
  yt-dlp -f "bv*[height<=720]+ba/b[height<=720]" --download-sections "*0:30-0:40" -o test.mp4 https://www.youtube.com/watch?v=l8Xpo7O44kE
- 받은 test.mp4 에 watch 스킬을 써서 보이는 장면을 시간과 함께 요약해 줘.
- 「로봇 확인」 오류가 나면 yt-dlp --cookies-from-browser chrome 을 붙여 한 번 더 해 보고,
  그래도 안 되면 오류 글 그대로 알려 줘.

[하지 말 것]
- 유튜브 업로드는 하지 않는다 (업로드는 내가 직접 한다).
- 저장소(basketball-stats-dashboard)에 커밋·푸시하지 않는다.
- 데이터베이스(Supabase)에 쓰지 않는다. 미라클 자료는 건드리지 않는다.
- 내 허락 없이 다른 프로그램을 설치하지 않는다.

[끝나면 이 모양으로 알려 줘]
- 프로그램 4개: 설치됨/안 됨 (버전)
- watch 스킬: 설치됨/안 됨
- 10초 내려받기: 성공/실패 (파일 크기)
- watch 요약: 성공/실패 (요약 3줄)
- 막힌 것과 내가 해야 할 일
```

---

## 다음 단계 (장면을 모은 뒤)
- 파란날개 하이라이트에서 「숏폼에 담기」로 장면을 모은다(표 `team_game_marks`, 2026-12-20 기준 0건).
- 클라우드 세션이 담긴 장면 목록(경기 영상 주소 · 쿼터 · 영상 시각)을 뽑아 편집 순서표를 만든다.
- 로컬 세션이 그 표대로 장면을 내려받아 잘라 붙이고 자막·음악을 얹는다.
- 완성 파일은 사용자가 직접 유튜브에 올린다.
