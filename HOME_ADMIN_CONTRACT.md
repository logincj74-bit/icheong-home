# 이청닷컴 총괄 관리 v1

홈페이지 저장소와 화면은 Edu·Trip과 독립적이다. 비용과 계정 관리 편의를 위해 Edu Supabase 인증을 사용하되, `home_admins`의 활성 UUID 한 명만 홈페이지를 관리한다. Edu 관리자 지정만으로는 권한이 생기지 않는다. 로그인 세션은 홈페이지 origin과 별도 storageKey로 분리한다.

`home_drafts`에 전체 초안과 증가하는 버전을 저장한다. `home_publications`는 공개 설정의 불변 스냅샷, 변경 항목, 메모와 공개자를 보관한다. `home_current`는 현재 공개 ID만 가리킨다. `home_assets`는 최적화 사진의 불변 경로를 보관한다. 모두 RLS를 켜고 클라이언트 테이블 접근을 차단한다.

## RPC 계약

- `home_public_read()`는 공개 버전, 전체 config, published_at 및 배경 경로(asset)를 반환한다. 익명 실행 가능. 관리자 정보·초안·이력은 반환하지 않는다.
- `home_admin_context()`는 `{is_admin,name}`을 반환한다. 서버의 home_admins UUID로 확인한다.
- `home_admin_read()`는 `{version,config,updated_at,asset,publication}`을 반환한다.
- `home_admin_save(p_config jsonb,p_version bigint)`는 전체 config를 검증·정규화하고 초안만 저장한 뒤 최신 관리자 상태를 반환한다.
- `home_admin_publish(p_version bigint,p_memo text)`는 초안을 잠그고 새 공개 스냅샷·현재 포인터·사진 공개 여부를 한 트랜잭션에서 갱신한다. 처리 후 초안 버전도 증가한다.
- `home_admin_history(p_offset integer)`는 최신 순 최대 20개 공개본과 설정·메모·변경 항목을 반환한다.
- `home_admin_restore(p_id bigint,p_version bigint)`는 공개본 전체를 초안으로 가져오고 초안 버전을 증가시킨다. 공개 포인터는 다음 publish에서만 바뀐다.
- `home_image_readable(p_path text)`는 Storage 정책에서만 쓰는 좁은 읽기 판정이다. 원장 또는 과거에 공개된 배경 경로일 때 참이다.

공통 오류는 42501 home_admin_required, 40001 home_version_conflict, 23514 입력·이미지 오류, P0002 publication_not_found다. 화면은 충돌 시 작성 내용을 유지한다. save/publish/restore는 같은 singleton 초안 행을 잠그므로 두 기기의 오래된 요청은 덮어쓸 수 없다. 테이블 이름 변경 및 재사용을 통한 Edu 접근 확장은 없다.

## 이미지

비공개 `home-images` 버킷의 관리자 SELECT와 과거 공개 이미지 SELECT만 허용한다. 클라이언트 직접 업로드·덮어쓰기·삭제 권한은 없다. `home-image` Edge Function은 사용자 JWT와 홈페이지 권한을 확인하고 WebP 파일 구조·치수·용량을 검사해 EXIF/XMP/ICC를 제거한 후 서비스 권한으로 새 UUID 경로에 저장한다. 서비스 비밀 키는 함수 환경에서만 읽는다. gateway JWT 검사는 끄고 함수 내부 Auth/RPC 검사를 사용하므로 새 형식 JWT도 동일하게 검증한다.

원본 입력은 JPEG·PNG·WebP 최대 10MB다. 브라우저에서 실제 디코딩 후 2400px·960px WebP를 만들어 보낸다. 서버는 10MB 이하 최적화 사진만 허용한다. 최초 겨울 사진은 정적 원본을 그대로 보존한다. 사진 저장 도중 실패하면 이번 요청의 업로드만 정리하고 설정은 바꾸지 않는다. 별도 자동 삭제는 없다.

공개 이미지 URL은 최대 1시간 서명 URL로 제공한다. 공개를 취소하거나 이전 버전을 복원해도 이미 공개했던 이미지의 URL 접근은 허용한다. 초안 이미지와 공개 설정에 사용된 적이 없는 사진은 원장에게만 제공된다.

## 공개 화면과 검색

방문자 화면은 기존 HTML을 기본값으로 표시하고 공개 RPC가 성공하면 동일 디자인에 전체 설정을 적용한다. 첫 서버 장애에는 정적 화면, 이후 장애에는 마지막 성공 렌더링을 유지한다. 공개값은 재접속·새로고침 시 조회하고 열려 있는 페이지는 60초마다 재조회한다. 브라우저에 초안 캐시를 저장하지 않는다. 관리자 미리보기는 같은 렌더러를 같은 origin의 iframe에서 사용하며 초안은 공개 RPC에 포함되지 않는다.

검색용 title·description·canonical·구조화 데이터와 Google/Naver 인증 태그는 관리자 입력과 분리한다. 사이트맵과 서비스 앱 도메인·DB 설정은 편집하지 않는다.

## 배포 순서

1. PostgreSQL 17 및 Chromium·WebKit 검사를 통과한다.
2. DB에 home_ 테이블·home-images 버킷·동명 Edge Function이 없는지 확인한다.
3. 저장소 마이그레이션을 한 번 적용하고, 운영 트랜잭션 롤백 검사로 권한·공개·복원을 확인한다.
4. 확인된 기존 원장 인증 UUID를 home_admins에 한 번 지정한다. 계정 비밀번호는 저장소에 넣지 않는다.
5. home-image 함수를 배포하고 운영 이미지 업로드를 검증한다.
6. 화면을 배포하고 원장 로그인·비로그인 공개본을 확인한다.

DB 초기 공개본은 기존 겨울 홈페이지다. 운영 테스트에서 임의의 가상 소개를 방문자에게 공개하지 않는다. 정책·권한·설정의 제거를 통한 롤백보다 이전 정적 HTML 복원과 홈페이지 권한 비활성화를 우선한다.
