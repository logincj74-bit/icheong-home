// ICHEONG ONE ID 자동 로그인(SSO) 발급 화면 (/sso/). 이청닷컴 관리자 세션으로 Edu·Trip 용 60초 일회용 코드를 받아
// 허용된 sso.html 주소로만 돌려보낸다. 공통 흐름·허용 주소는 /admin/icheong-sso.js, 서버 검사는 icheong_sso_issue.
import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';
import {apiUrl, publicKey} from '../home-config.js';

// 관리자 화면(admin.js)과 같은 저장 공간을 읽기만 한다. 주소창의 값으로 로그인하지 않는다.
const db = createClient(apiUrl, publicKey, {auth: {storageKey: 'icheong-home-auth', detectSessionInUrl: false}});
window.IcheongSso.issue(db).catch(error => {
  document.querySelector('[data-sso-status]').textContent = error?.message || '관리자 연결을 시작하지 못했어요.';
  document.querySelector('[data-sso-home]').hidden = false;
});
