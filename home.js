import {publicRpc, imageUrls} from './home-config.js';
import {renderHome} from './home-render.js';

let loading = false;
async function refresh() {
  if (loading || document.hidden) return;
  loading = true;
  try {
    const publication = await publicRpc('home_public_read');
    const images = await imageUrls(publication.asset);
    // Resolve and validate the complete publication before changing the page.
    renderHome(document, publication.config, images);
    document.documentElement.dataset.homeVersion = publication.version;
  } catch {
    // Initial static HTML and the last successful render remain available.
  } finally {
    loading = false;
  }
}
// Administrator previews import the same renderer without any public refresh.
if (!window.parent || window.parent === window || !location.search.includes('admin-preview')) {
  refresh();
  setInterval(refresh, 60000);
  document.addEventListener('visibilitychange', refresh);
}

// ICHEONG ONE ID 자동 로그인: 이 기기에서 이청닷컴 관리자로 로그인한 흔적이 있을 때만 Edu·Trip 버튼을 각 서비스의
// sso.html(관리자 연결)로 보낸다. 로그인 여부·권한은 sso.html → /sso/ 에서 서버가 다시 확인한다. 일반 방문자는 그대로 이동.
const SSO_BASES = ['https://logincj74-bit.github.io/icheong-edu/', 'https://edu.icheong.com/',
  'https://logincj74-bit.github.io/travel-app/', 'https://trip.icheong.com/'];
document.addEventListener('click', event => {
  const link = event.target.closest?.('[data-service] a.btn, a[data-hero-service]');
  if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (!SSO_BASES.includes(link.href)) return;
  let admin = false;
  try { admin = !!localStorage.getItem('icheong-home-auth'); } catch {}
  if (!admin) return;
  event.preventDefault();
  location.assign(link.href + 'sso.html');
});
