// ⚠ 자동 생성 — 손으로 고치지 말 것. scripts/nba-comps-build.mjs (자료·계산법은 그 파일 머리말)
// 기록: 1996-97 ~ 2025-26 정규시즌 실제 NBA 기록 · 소속팀: 2026-12-25 팀별 명단
import type { NbaAxes, NbaShots } from './nbaComps'

/** team = 지금(명단에 없으면 마지막) 팀 · axes = 공격·수비·리바운드·슈팅·리딩·효율 · shots = 레이업·골밑·미드·3점 비중 · 줄 끝 = 영어 이름, 쓴 시즌 수 */
export const NBA_DATA: Readonly<Record<string, { team: string; active: boolean; axes: NbaAxes; shots: NbaShots | null }>> = {
  '스테판 커리': { team: 'GSW', active: true, axes: [93, 53, 37, 100, 86, 86], shots: [20, 8, 19, 53] }, // Stephen Curry · 16
  '르브론 제임스': { team: 'PHI', active: true, axes: [98, 80, 62, 60, 92, 77], shots: [38, 12, 26, 24] }, // LeBron James · 23
  '니콜라 요키치': { team: 'DEN', active: true, axes: [92, 85, 94, 62, 88, 86], shots: [34, 32, 13, 21] }, // Nikola Jokić · 11
  '야니스 아테토쿤보': { team: 'MIA', active: true, axes: [88, 84, 84, 26, 71, 75], shots: [57, 13, 16, 14] }, // Giannis Antetokounmpo · 13
  '루카 돈치치': { team: 'LAL', active: true, axes: [99, 58, 71, 79, 86, 55], shots: [20, 23, 14, 43] }, // Luka Dončić · 8
  '셰이 길저스알렉산더': { team: 'OKC', active: true, axes: [91, 85, 38, 68, 87, 54], shots: [37, 22, 19, 22] }, // Shai Gilgeous-Alexander · 8
  '조엘 엠비드': { team: 'PHI', active: true, axes: [100, 77, 92, 62, 48, 51], shots: [32, 21, 28, 19] }, // Joel Embiid · 9
  '케빈 듀란트': { team: 'HOU', active: true, axes: [98, 68, 53, 93, 62, 78], shots: [20, 18, 35, 27] }, // Kevin Durant · 18
  '제이슨 테이텀': { team: 'BOS', active: true, axes: [90, 60, 64, 85, 63, 49], shots: [33, 10, 17, 40] }, // Jayson Tatum · 8
  '앤서니 데이비스': { team: 'WAS', active: true, axes: [96, 96, 90, 45, 53, 64], shots: [40, 22, 29, 9] }, // Anthony Davis · 13
  '빅터 웸반야마': { team: 'SAS', active: true, axes: [98, 94, 92, 72, 40, 51], shots: [35, 12, 16, 37] }, // Victor Wembanyama · 3
  '데빈 부커': { team: 'PHX', active: true, axes: [95, 16, 23, 87, 74, 41], shots: [22, 18, 28, 32] }, // Devin Booker · 11
  '도노반 미첼': { team: 'CLE', active: true, axes: [97, 53, 30, 92, 79, 46], shots: [27, 17, 14, 42] }, // Donovan Mitchell · 9
  '제일런 브런슨': { team: 'NYK', active: true, axes: [84, 7, 14, 80, 96, 54], shots: [20, 30, 19, 31] }, // Jalen Brunson · 8
  '앤서니 에드워즈': { team: 'MIN', active: true, axes: [95, 72, 42, 77, 55, 41], shots: [33, 11, 14, 42] }, // Anthony Edwards · 6
  '카와이 레너드': { team: 'TOR', active: true, axes: [82, 89, 65, 87, 77, 77], shots: [22, 21, 28, 29] }, // Kawhi Leonard · 13
  '지미 버틀러': { team: 'GSW', active: true, axes: [78, 77, 54, 49, 92, 38], shots: [38, 16, 27, 19] }, // Jimmy Butler III · 14
  '데미안 릴라드': { team: 'POR', active: true, axes: [94, 20, 25, 96, 96, 53], shots: [29, 9, 17, 45] }, // Damian Lillard · 13
  '트레이 영': { team: 'WAS', active: true, axes: [96, 19, 14, 86, 85, 27], shots: [22, 24, 13, 41] }, // Trae Young · 7
  '자 모란트': { team: 'POR', active: true, axes: [95, 35, 41, 38, 86, 28], shots: [41, 28, 7, 24] }, // Ja Morant · 5
  '카이리 어빙': { team: 'DAL', active: true, axes: [95, 61, 29, 97, 95, 67], shots: [26, 16, 25, 33] }, // Kyrie Irving · 13
  '폴 조지': { team: 'BOS', active: true, axes: [86, 78, 56, 90, 58, 53], shots: [21, 11, 26, 42] }, // Paul George · 15
  '도만타스 사보니스': { team: 'SAC', active: true, axes: [74, 33, 93, 27, 61, 77], shots: [55, 21, 12, 12] }, // Domantas Sabonis · 9
  '뱀 아데바요': { team: 'MIA', active: true, axes: [75, 82, 88, 28, 56, 52], shots: [40, 36, 14, 10] }, // Bam Adebayo · 9
  '루디 고베어': { team: 'MIN', active: true, axes: [45, 66, 97, 3, 7, 98], shots: [89, 9, 2, 0] }, // Rudy Gobert · 12
  '칼앤서니 타운스': { team: 'NYK', active: true, axes: [92, 54, 93, 74, 40, 81], shots: [38, 21, 14, 27] }, // Karl-Anthony Towns · 11
  '드레이먼드 그린': { team: 'GSW', active: true, axes: [22, 93, 73, 19, 75, 43], shots: [41, 12, 8, 39] }, // Draymond Green · 14
  '크리스 폴': { team: 'LAC', active: false, axes: [75, 60, 35, 83, 98, 60], shots: [15, 21, 35, 29] }, // Chris Paul · 20
  '제임스 하든': { team: 'CLE', active: true, axes: [89, 76, 47, 85, 78, 55], shots: [28, 14, 11, 47] }, // James Harden · 17
  '러셀 웨스트브룩': { team: 'SAC', active: false, axes: [92, 67, 66, 50, 83, 19], shots: [39, 13, 26, 22] }, // Russell Westbrook · 18
  '클레이 탐슨': { team: 'MIA', active: true, axes: [80, 37, 18, 98, 55, 72], shots: [15, 9, 27, 49] }, // Klay Thompson · 13
  '즈루 할러데이': { team: 'POR', active: true, axes: [68, 75, 37, 70, 86, 51], shots: [31, 18, 19, 32] }, // Jrue Holiday · 17
  '마커스 스마트': { team: 'HOU', active: true, axes: [34, 78, 25, 44, 75, 20], shots: [22, 16, 9, 53] }, // Marcus Smart · 11
  '알 호포드': { team: 'GSW', active: true, axes: [46, 63, 80, 56, 78, 75], shots: [28, 21, 28, 23] }, // Al Horford · 18
  '제일런 브라운': { team: 'PHI', active: true, axes: [87, 46, 58, 63, 43, 53], shots: [37, 14, 15, 34] }, // Jaylen Brown · 10
  '자이언 윌리엄슨': { team: 'NOP', active: true, axes: [96, 68, 70, 9, 63, 82], shots: [80, 17, 1, 2] }, // Zion Williamson · 5
  '파올로 반케로': { team: 'ORL', active: true, axes: [92, 30, 68, 38, 62, 13], shots: [37, 16, 21, 26] }, // Paolo Banchero · 4
  '타이리스 할리버튼': { team: 'IND', active: true, axes: [66, 84, 18, 94, 95, 74], shots: [22, 15, 14, 49] }, // Tyrese Haliburton · 5
  '라멜로 볼': { team: 'MIN', active: true, axes: [90, 60, 60, 85, 88, 27], shots: [24, 17, 9, 50] }, // LaMelo Ball · 5
  '알페렌 셍귄': { team: 'HOU', active: true, axes: [84, 85, 88, 18, 63, 43], shots: [46, 36, 7, 11] }, // Alperen Sengun · 5
  '자렌 잭슨 주니어': { team: 'UTA', active: true, axes: [90, 92, 64, 52, 15, 46], shots: [30, 32, 3, 35] }, // Jaren Jackson Jr. · 7
  '에반 모블리': { team: 'CLE', active: true, axes: [74, 67, 86, 19, 45, 71], shots: [47, 28, 8, 17] }, // Evan Mobley · 5
  '스카티 반스': { team: 'TOR', active: true, axes: [73, 84, 74, 34, 76, 29], shots: [35, 26, 15, 24] }, // Scottie Barnes · 5
  '체트 홈그렌': { team: 'OKC', active: true, axes: [79, 63, 87, 53, 26, 83], shots: [41, 17, 8, 34] }, // Chet Holmgren · 3
  'OG 아누노비': { team: 'NYK', active: true, axes: [48, 83, 44, 53, 21, 69], shots: [38, 8, 7, 47] }, // OG Anunoby · 9
  '미칼 브리지스': { team: 'NYK', active: true, axes: [45, 61, 27, 65, 70, 66], shots: [26, 18, 14, 42] }, // Mikal Bridges · 8
  '조쉬 하트': { team: 'NYK', active: true, axes: [23, 45, 73, 31, 58, 61], shots: [39, 10, 7, 44] }, // Josh Hart · 9
  '스티븐 아담스': { team: 'HOU', active: true, axes: [34, 80, 86, 4, 14, 82], shots: [67, 30, 3, 0] }, // Steven Adams · 12
  '클린트 카펠라': { team: 'HOU', active: true, axes: [58, 73, 98, 1, 14, 87], shots: [81, 18, 1, 0] }, // Clint Capela · 11
  '브룩 로페즈': { team: 'LAC', active: true, axes: [70, 58, 65, 52, 27, 67], shots: [32, 26, 18, 24] }, // Brook Lopez · 15
  '데릭 화이트': { team: 'BOS', active: true, axes: [57, 72, 28, 72, 92, 49], shots: [22, 16, 9, 53] }, // Derrick White · 8
  '페이튼 프리차드': { team: 'BOS', active: true, axes: [51, 10, 34, 91, 90, 73], shots: [19, 10, 10, 61] }, // Payton Pritchard · 6
  '버디 힐드': { team: 'CHI', active: true, axes: [67, 42, 43, 92, 52, 64], shots: [20, 6, 14, 60] }, // Buddy Hield · 10
  '던컨 로빈슨': { team: 'DET', active: true, axes: [38, 7, 8, 80, 51, 82], shots: [12, 6, 2, 80] }, // Duncan Robinson · 7
  '알렉스 카루소': { team: 'OKC', active: true, axes: [17, 91, 34, 34, 63, 44], shots: [33, 10, 6, 51] }, // Alex Caruso · 9
  '니켈 알렉산더워커': { team: 'ATL', active: true, axes: [53, 62, 20, 72, 61, 46], shots: [28, 10, 8, 54] }, // Nickeil Alexander-Walker · 7
  '요나스 발란치우나스': { team: 'DEN', active: false, axes: [75, 40, 96, 34, 17, 83], shots: [44, 34, 14, 8] }, // Jonas Valančiūnas · 14
  '디애런 팍스': { team: 'SAS', active: true, axes: [90, 63, 22, 52, 88, 36], shots: [29, 25, 17, 29] }, // De'Aaron Fox · 9
  '카일 쿠즈마': { team: 'MIL', active: true, axes: [78, 21, 63, 49, 35, 39], shots: [30, 19, 11, 40] }, // Kyle Kuzma · 9
  '프란츠 바그너': { team: 'ORL', active: true, axes: [84, 35, 48, 47, 75, 36], shots: [43, 21, 6, 30] }, // Franz Wagner · 5
  '마이클 조던': { team: 'WAS', active: false, axes: [97, 79, 49, 86, 94, 42], shots: [18, 12, 62, 8] }, // Michael Jordan · 4
  '코비 브라이언트': { team: 'LAL', active: false, axes: [99, 70, 44, 83, 84, 49], shots: [23, 15, 41, 21] }, // Kobe Bryant · 19
  '매직 존슨': { team: '', active: false, axes: [73, 74, 56, 79, 89, 86], shots: null }, // Magic Johnson · 11
  '래리 버드': { team: '', active: false, axes: [91, 90, 75, 98, 90, 74], shots: null }, // Larry Bird · 9
  '샤킬 오닐': { team: 'BOS', active: false, axes: [96, 53, 94, 5, 53, 98], shots: [51, 39, 10, 0] }, // Shaquille O'Neal · 15
  '팀 던컨': { team: 'SAS', active: false, axes: [93, 68, 94, 39, 63, 68], shots: [32, 31, 36, 1] }, // Tim Duncan · 19
  '하킴 올라주원': { team: 'TOR', active: false, axes: [82, 99, 83, 50, 35, 62], shots: [28, 27, 44, 1] }, // Hakeem Olajuwon · 6
  '카림 압둘자바': { team: '', active: false, axes: [88, 66, 65, 22, 50, 92], shots: null }, // Kareem Abdul-Jabbar · 10
  '덕 노비츠키': { team: 'DAL', active: false, axes: [93, 48, 66, 95, 70, 69], shots: [14, 13, 51, 22] }, // Dirk Nowitzki · 21
  '케빈 가넷': { team: 'MIN', active: false, axes: [86, 92, 86, 74, 81, 66], shots: [23, 21, 53, 3] }, // Kevin Garnett · 20
  '앨런 아이버슨': { team: 'PHI', active: false, axes: [97, 59, 14, 67, 90, 27], shots: [30, 14, 39, 17] }, // Allen Iverson · 14
  '스티브 내시': { team: 'LAL', active: false, axes: [66, 5, 17, 96, 89, 91], shots: [20, 15, 34, 31] }, // Steve Nash · 16
  '제이슨 키드': { team: 'NYK', active: false, axes: [40, 78, 55, 66, 89, 40], shots: [21, 8, 33, 38] }, // Jason Kidd · 17
  '게리 페이튼': { team: 'MIA', active: false, axes: [74, 49, 28, 48, 97, 62], shots: [34, 17, 26, 23] }, // Gary Payton · 11
  '데니스 로드맨': { team: 'DAL', active: false, axes: [1, 7, 100, 6, 36, 25], shots: [72, 7, 14, 7] }, // Dennis Rodman · 1
  '스카티 피펜': { team: 'CHI', active: false, axes: [58, 89, 51, 59, 75, 67], shots: [30, 9, 31, 30] }, // Scottie Pippen · 7
  '찰스 바클리': { team: 'HOU', active: false, axes: [78, 40, 99, 35, 75, 74], shots: [44, 14, 26, 16] }, // Charles Barkley · 3
  '칼 말론': { team: 'LAL', active: false, axes: [96, 75, 77, 63, 77, 68], shots: [33, 11, 55, 1] }, // Karl Malone · 8
  '존 스탁턴': { team: 'UTA', active: false, axes: [57, 73, 15, 79, 91, 90], shots: [35, 11, 38, 16] }, // John Stockton · 7
  '드웨인 웨이드': { team: 'MIA', active: false, axes: [96, 90, 44, 50, 81, 51], shots: [36, 17, 36, 11] }, // Dwyane Wade · 16
  '크리스 웨버': { team: 'GSW', active: false, axes: [91, 93, 82, 53, 80, 51], shots: [29, 21, 44, 6] }, // Chris Webber · 10
  '파우 가솔': { team: 'MIL', active: false, axes: [85, 44, 84, 40, 67, 67], shots: [36, 31, 30, 3] }, // Pau Gasol · 17
  '토니 파커': { team: 'CHA', active: false, axes: [83, 11, 10, 51, 92, 62], shots: [37, 18, 35, 10] }, // Tony Parker · 18
  '마누 지노빌리': { team: 'SAS', active: false, axes: [82, 83, 41, 70, 77, 69], shots: [32, 12, 17, 39] }, // Manu Ginobili · 16
  '레이 앨런': { team: 'MIA', active: false, axes: [78, 25, 30, 97, 74, 83], shots: [19, 12, 30, 39] }, // Ray Allen · 18
  '레지 밀러': { team: 'IND', active: false, axes: [71, 10, 8, 97, 78, 90], shots: [13, 5, 39, 43] }, // Reggie Miller · 9
  '빈스 카터': { team: 'ATL', active: false, axes: [82, 69, 44, 83, 85, 51], shots: [24, 12, 35, 29] }, // Vince Carter · 22
  '트레이시 맥그레이디': { team: 'ATL', active: false, axes: [89, 82, 53, 70, 92, 40], shots: [26, 9, 44, 21] }, // Tracy McGrady · 15
  '폴 피어스': { team: 'LAC', active: false, axes: [89, 72, 49, 85, 64, 64], shots: [28, 10, 32, 30] }, // Paul Pierce · 18
  '크리스 보시': { team: 'MIA', active: false, axes: [87, 53, 77, 68, 43, 59], shots: [31, 16, 46, 7] }, // Chris Bosh · 13
  '드와이트 하워드': { team: 'LAL', active: false, axes: [74, 80, 98, 6, 8, 93], shots: [61, 31, 7, 1] }, // Dwight Howard · 17
  '벤 월러스': { team: 'DET', active: false, axes: [11, 98, 97, 3, 32, 52], shots: [69, 15, 15, 1] }, // Ben Wallace · 12
  '야오밍': { team: 'HOU', active: false, axes: [93, 45, 89, 50, 21, 81], shots: [34, 34, 32, 0] }, // Yao Ming · 7
  '패트릭 유잉': { team: 'ORL', active: false, axes: [84, 67, 86, 32, 17, 34], shots: [33, 28, 38, 1] }, // Patrick Ewing · 5
  '데이비드 로빈슨': { team: 'SAS', active: false, axes: [80, 94, 94, 28, 37, 73], shots: [45, 17, 38, 0] }, // David Robinson · 6
  '아이재아 토마스': { team: '', active: false, axes: [86, 67, 22, 78, 91, 36], shots: null }, // Isiah Thomas · 10
  '셰인 배티어': { team: 'MIA', active: false, axes: [15, 81, 42, 59, 59, 79], shots: [22, 12, 18, 48] }, // Shane Battier · 13
  '스티브 커': { team: 'SAS', active: false, axes: [20, 12, 2, 97, 87, 88], shots: [3, 7, 42, 48] }, // Steve Kerr · 4
  '로버트 오리': { team: 'SAS', active: false, axes: [12, 96, 66, 34, 52, 47], shots: [28, 10, 24, 38] }, // Robert Horry · 12
  '샘 카셀': { team: 'BOS', active: false, axes: [92, 28, 23, 90, 95, 52], shots: [14, 14, 58, 14] }, // Sam Cassell · 11
  '안드레이 키릴렌코': { team: 'BKN', active: false, axes: [53, 98, 60, 28, 50, 62], shots: [50, 8, 24, 18] }, // Andrei Kirilenko · 12
  '마커스 캠비': { team: 'NYK', active: false, axes: [37, 93, 93, 18, 45, 37], shots: [49, 14, 36, 1] }, // Marcus Camby · 16
  '채운시 빌럽스': { team: 'DET', active: false, axes: [74, 28, 12, 92, 91, 61], shots: [21, 7, 31, 41] }, // Chauncey Billups · 13
  '라쉬드 월러스': { team: 'NYK', active: false, axes: [70, 80, 64, 71, 50, 69], shots: [21, 17, 38, 24] }, // Rasheed Wallace · 14
  '아마레 스타더마이어': { team: 'MIA', active: false, axes: [92, 66, 81, 41, 17, 79], shots: [45, 26, 28, 1] }, // Amar'e Stoudemire · 13
  'T.J. 맥코넬': { team: 'IND', active: true, axes: [33, 68, 39, 45, 89, 53], shots: [33, 31, 25, 11] }, // T.J. McConnell · 11
  '타이어스 존스': { team: 'DEN', active: true, axes: [27, 42, 7, 58, 98, 39], shots: [16, 30, 13, 41] }, // Tyus Jones · 11
  '패트릭 베벌리': { team: 'MIL', active: false, axes: [16, 79, 49, 44, 80, 50], shots: [20, 18, 6, 56] }, // Patrick Beverley · 11
  '켄타비우스 콜드웰포프': { team: 'PHI', active: true, axes: [36, 53, 16, 73, 49, 48], shots: [22, 8, 21, 49] }, // Kentavious Caldwell-Pope · 13
  '게리 페이튼 2세': { team: 'GSW', active: true, axes: [36, 92, 69, 11, 44, 94], shots: [60, 7, 1, 32] }, // Gary Payton II · 4
  '제본 카터': { team: 'ORL', active: true, axes: [20, 72, 17, 86, 74, 37], shots: [11, 7, 19, 63] }, // Jevon Carter · 6
  '매튜 델라베도바': { team: 'SAC', active: false, axes: [12, 6, 11, 62, 83, 30], shots: [12, 25, 15, 48] }, // Matthew Dellavedova · 7
  '루크 케너드': { team: 'PHX', active: true, axes: [34, 10, 20, 95, 70, 84], shots: [12, 13, 17, 58] }, // Luke Kennard · 9
  '대니 그린': { team: 'CLE', active: false, axes: [21, 91, 39, 74, 40, 73], shots: [16, 7, 12, 65] }, // Danny Green · 11
  '카일 코버': { team: 'MIL', active: false, axes: [32, 36, 25, 97, 56, 91], shots: [6, 3, 29, 62] }, // Kyle Korver · 16
  'JJ 레딕': { team: 'DAL', active: false, axes: [67, 3, 4, 98, 68, 81], shots: [10, 6, 31, 53] }, // JJ Redick · 14
  '숀 리빙스턴': { team: 'GSW', active: false, axes: [24, 71, 32, 44, 75, 42], shots: [28, 28, 42, 2] }, // Shaun Livingston · 13
  'PJ 터커': { team: 'LAC', active: false, axes: [7, 59, 66, 34, 26, 53], shots: [28, 15, 11, 46] }, // P.J. Tucker · 9
  '도리안 피니스미스': { team: 'ATL', active: true, axes: [8, 50, 53, 31, 27, 57], shots: [30, 5, 3, 62] }, // Dorian Finney-Smith · 9
  '조 잉글스': { team: 'MIN', active: false, axes: [16, 34, 25, 67, 70, 85], shots: [20, 7, 7, 66] }, // Joe Ingles · 10
  '로버트 코빙턴': { team: 'PHI', active: false, axes: [38, 97, 63, 61, 17, 56], shots: [23, 7, 6, 64] }, // Robert Covington · 9
  '로이스 오닐': { team: 'CHA', active: true, axes: [7, 57, 55, 45, 52, 68], shots: [22, 6, 2, 70] }, // Royce O'Neale · 9
  '제이 크라우더': { team: 'SAC', active: false, axes: [36, 63, 52, 60, 56, 50], shots: [22, 5, 16, 57] }, // Jae Crowder · 11
  '안드레 이궈달라': { team: 'GSW', active: false, axes: [39, 84, 49, 33, 74, 63], shots: [32, 9, 29, 30] }, // Andre Iguodala · 17
  '허브 존스': { team: 'NOP', active: true, axes: [20, 94, 32, 34, 40, 46], shots: [45, 8, 6, 41] }, // Herbert Jones · 4
  '데릭 존스 주니어': { team: 'DEN', active: true, axes: [27, 81, 50, 15, 17, 73], shots: [54, 7, 2, 37] }, // Derrick Jones Jr. · 9
  '맥스 스트러스': { team: 'LAC', active: true, axes: [35, 13, 34, 66, 66, 61], shots: [21, 4, 2, 73] }, // Max Strus · 5
  '조 해리스': { team: 'DET', active: false, axes: [41, 8, 30, 76, 43, 93], shots: [29, 6, 6, 59] }, // Joe Harris · 6
  '바비 포티스': { team: 'MIA', active: true, axes: [73, 39, 90, 69, 34, 54], shots: [27, 20, 23, 30] }, // Bobby Portis · 11
  '타지 깁슨': { team: 'CHA', active: false, axes: [42, 61, 79, 24, 16, 61], shots: [48, 21, 28, 3] }, // Taj Gibson · 13
  '유도니스 하슬렘': { team: 'MIA', active: false, axes: [25, 17, 86, 38, 21, 52], shots: [36, 13, 51, 0] }, // Udonis Haslem · 11
  '케본 루니': { team: 'LAL', active: true, axes: [15, 69, 92, 11, 64, 79], shots: [79, 9, 10, 2] }, // Kevon Looney · 7
  '메이슨 플럼리': { team: 'SAC', active: false, axes: [42, 80, 90, 7, 45, 88], shots: [71, 22, 6, 1] }, // Mason Plumlee · 12
  '대니얼 개퍼드': { team: 'DAL', active: true, axes: [53, 74, 87, 5, 10, 99], shots: [83, 15, 2, 0] }, // Daniel Gafford · 7
  '아이재아 하르텐슈타인': { team: 'OKC', active: true, axes: [32, 91, 94, 12, 43, 81], shots: [58, 34, 3, 5] }, // Isaiah Hartenstein · 6
  '미첼 로빈슨': { team: 'BOS', active: true, axes: [21, 97, 91, 0, 6, 97], shots: [98, 2, 0, 0] }, // Mitchell Robinson · 7
  '나즈 리드': { team: 'CHA', active: true, axes: [74, 81, 76, 49, 27, 67], shots: [36, 18, 2, 44] }, // Naz Reid · 6
}

export const NBA_TEAMS: Readonly<Record<string, readonly [name: string, color: string]>> = {
  ATL: ['애틀랜타', '#E03A3E'],
  BOS: ['보스턴', '#007A33'],
  BKN: ['브루클린', '#000000'],
  CHA: ['샬럿', '#1D1160'],
  CHI: ['시카고', '#CE1141'],
  CLE: ['클리블랜드', '#860038'],
  DAL: ['댈러스', '#00538C'],
  DEN: ['덴버', '#0E2240'],
  DET: ['디트로이트', '#C8102E'],
  GSW: ['골든스테이트', '#1D428A'],
  HOU: ['휴스턴', '#CE1141'],
  IND: ['인디애나', '#002D62'],
  LAC: ['LA 클리퍼스', '#C8102E'],
  LAL: ['LA 레이커스', '#552583'],
  MEM: ['멤피스', '#5D76A9'],
  MIA: ['마이애미', '#98002E'],
  MIL: ['밀워키', '#00471B'],
  MIN: ['미네소타', '#0C2340'],
  NOP: ['뉴올리언스', '#0C2340'],
  NYK: ['뉴욕', '#F58426'],
  OKC: ['오클라호마시티', '#007AC1'],
  ORL: ['올랜도', '#0077C0'],
  PHI: ['필라델피아', '#006BB6'],
  PHX: ['피닉스', '#1D1160'],
  POR: ['포틀랜드', '#E03A3E'],
  SAC: ['새크라멘토', '#5A2D81'],
  SAS: ['샌안토니오', '#8A8D8F'],
  TOR: ['토론토', '#CE1141'],
  UTA: ['유타', '#002B5C'],
  WAS: ['워싱턴', '#002B5C'],
}
