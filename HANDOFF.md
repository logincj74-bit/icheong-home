## 2026-12-15 이청 Radio 새 주소 (Claude)

- 이청 Radio를 ChatGPT Sites에서 원장 Cloudflare 계정으로 옮김: https://icheong-radio.icheong.workers.dev/
- 화면 기본값(index.html 첫 화면 버튼·카드, home-config.js defaults)의 Radio 주소 교체.
- DB: `20261215150000_home_radio_cloudflare_url.sql` — 현재 공개본의 Radio 주소가 옛 주소일 때만 새 공개 이력('이청 Radio 새 주소 (Cloudflare)')을 만들고, 초안도 옛 주소일 때만 바꾼다. 다시 실행해도 변화 없음. 되돌리기는 관리 화면 변경 이력에서 이전 공개본 복원.
- 검사: 단위 4/4(PGlite에서 새 마이그레이션 적용·재실행 무변화), CI에 마이그레이션·`home_radio_url_test.sql` 추가.

# 2026-12-15 이청닷컴 세 갈래 메뉴 (Claude)

- 기준 main `172c02b`. 브랜치 `claude/home-three-services`.
- 원장 구상: 이청 Edu(교육) → 이청 Trip(일상·여행) → 이청 Radio(문화·콘텐츠). Radio 주소 https://cheongla-radio.logincj.chatgpt.site/ (ChatGPT 사이트, GitHub 저장소 없음).
- 화면: 첫 화면 버튼·서비스 카드에 Radio 추가, Edu를 맨 앞(주 버튼)으로. 카드와 버튼은 저장된 순서를 따르고, Radio가 없는 이전 이력은 Radio를 숨긴다. 관리자 서비스 편집에 '이청 Radio' 추가.
- DB: `20261215060000_home_radio_service.sql` — validate_config가 (edu,trip) 또는 (edu,radio,trip)을 허용. 현재 공개본을 Edu·Trip·Radio 순서로 바꾼 새 공개 이력 1건(메모 '메뉴 정리: 이청 Edu · 이청 Trip · 이청 Radio')을 추가하고 초안에도 Radio를 넣는다. 다시 실행해도 추가 공개 없음. 이전 상태는 변경 이력에서 복원 가능.
- 검사: 단위 4/4(PGlite 마이그레이션·재실행 포함), Chromium browser/background 통과. CI에 마이그레이션·`home_radio_test.sql` 추가.

# 이청닷컴 총괄 관리 v1 인계

기준일 2026-12-13 한국시간. 시작 main `0ea4ac2cbf1fda57e1ca521269568c8e363c5f80`. 원장 승인 설계에 따라 구현한다.

## 변경 범위

- 홈페이지 footer 관리자 진입, /admin/ 로그인·편집·미리보기·초안·공개·이력·복원·로그아웃.
- 배경 JPEG/PNG/WebP 10MB 입력, WebP 최적화·메타데이터 제거, 2400/960px 두 파일, 불변 경로.
- 기존 Edu 인증 계정 재사용, home_admins의 별도 UUID 권한 한 명. 브라우저 전용 키는 공개용 키다. 비밀 키는 Edge 환경에만 존재한다.
- home_ 테이블 다섯 개, home_private 내부 함수, 관리·공개 RPC, 비공개 home-images 버킷과 조회 정책. Edu·Trip 테이블·저장소 코드는 수정하지 않는다.
- 검색 태그와 사이트맵, 원본 겨울 사진, 서비스 연결을 보존한다.

## 검증 기록

- 로컬 PGlite에서 권한 차단, 초안 비공개, 저장·공개 버전 충돌, URL·위치 검증, 전체 스냅샷 복원, 공개 후 이미지 읽기 범위를 확인했다.
- WebP 서명·치수·메타데이터 제거, 잘못된 URL과 위치 0 입력 검사 통과.
- 로컬 브라우저 설치가 403으로 거절되어 GitHub Actions Chromium·WebKit 검사로 진행한다.
- 운영 DB 적용·원장 지정·Edge 배포·브라우저 실검증과 CI 결과는 통합 후 이 문서에 추가한다.

## 원장 사용 흐름

1. 홈페이지 하단 관리자 메뉴에서 기존 Edu 원장 이메일·비밀번호로 로그인한다.
2. 기본정보·배경·서비스 메뉴에서 수정한다.
3. 미리보기에서 휴대폰·태블릿·데스크톱 크기와 현재 공개본을 비교한다.
4. 초안 저장 후 공개 반영의 확인 창에서 공개를 확정한다.
5. 이전 상태가 필요하면 변경 이력에서 초안으로 복원하고 미리보기 후 공개한다.

회원가입·관리자 추가·예약 공개·이력 자동 삭제는 이번 범위 밖이다. 이전 사진은 복원에 쓰므로 보관한다. iPhone·iPad·Android 실기기 검증은 실제 수행 여부와 브라우저 에뮬레이션 결과를 구분해 기록한다.

## 새 로고와 뜻풀이 (2026-12-27)

- 한자 로고를 남색 바탕 '이청' 한글 로고로 바꿨다. '청'의 획과 색은 청라 브랜드 책자를 따랐다(남색 #142B3B, 초록 #2D6B5D, 밝은 초록 #74B9A5, 미색 #F7F5F0).
- 바뀐 파일: brand.svg, icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png. 새 그림을 바로 받도록 주소에 ?v=2를 붙였다. 다음에 그림을 바꾸면 이 숫자를 올린다.
- 이름(이청(以聽), 아이콘 이름 '이청')과 以聽得心 설명은 그대로다. index.html의 #about 아래에 '이청' 글자 뜻풀이를 넣었다.
- 데이터베이스와 관리자 화면은 바꾸지 않았다.

## 큰 휴대폰 사진 허용 (2026-12-28)

- 배경 사진 원본 제한을 10MB에서 50MB로 올렸다. 화면에서 가로·세로 최대 2400px로 줄여 보내므로 서버의 10MB 제한과 DB는 그대로다. 오류 문구에 형식과 용량을 나눠 적는다.
