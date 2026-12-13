import {publicRpc, imageUrls} from './home-config.js';
import {renderHome} from './home-render.js';

// 배경 깜빡임 방지
// 1) 이 기기에서 마지막으로 본 공개 배경을 브라우저 저장소(IndexedDB)에 사진째 보관하고, 다음 방문 때 바로 보여 준다.
//    (Cache Storage 는 WebKit 에서 새로고침 뒤 비어 있는 경우가 있어 쓰지 않는다)
//    (서명 주소는 매번 바뀌어 브라우저가 재사용하지 못하므로 사진 자체를 보관한다)
// 2) 새 배경은 끝까지 내려받고 디코딩한 뒤에만 바꾼다. 같은 배경이면 바꾸지 않는다.
// index.html 머리의 짧은 스크립트가 보관된 배경이 있을 때 기본 겨울 사진을 잠시 가린다(html.bg-pending, 최대 2.5초).
const BG_KEY = 'icheong-home-bg';
// 사진은 { type, data: ArrayBuffer } 로 저장한다 (Blob 저장을 못 하는 오래된 WebKit 대비)
function openStore() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('icheong-home-bg', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('images');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function storeTx(mode, work) {
  const db = await openStore();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('images', mode), result = work(tx.objectStore('images'));
      tx.oncomplete = () => resolve(result.map ? result.map(r => r.result) : undefined);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}
const preview = window.parent && window.parent !== window && location.search.includes('admin-preview');
let shownKey = null;
const keyOf = asset => asset ? `${asset.desktop_path}|${asset.mobile_path}` : 'default';
const unveil = () => document.documentElement.classList.remove('bg-pending');

function applyBackground(desktop, mobile, background) {
  const root = document.documentElement.style;
  root.setProperty('--home-image', `url("${desktop}")`);
  root.setProperty('--home-mobile-image', `url("${mobile}")`);
  if (background) {
    root.setProperty('--home-position', `${background.x}% ${background.y}%`);
    root.setProperty('--home-fit', background.fit);
  }
}

async function showSaved() {
  try {
    const meta = JSON.parse(localStorage.getItem(BG_KEY) || 'null');
    if (!meta || !window.indexedDB) return;
    const [desktop, mobile] = await storeTx('readonly', store => [store.get('desktop'), store.get('mobile')]);
    if (!desktop?.data || !mobile?.data) return;
    const [d, m] = [desktop, mobile].map(x => new Blob([x.data], {type: x.type}));
    if (shownKey) return;  // 그 사이 서버의 최신 배경이 먼저 그려졌다
    applyBackground(URL.createObjectURL(d), URL.createObjectURL(m), meta.background);
    shownKey = meta.key;
  } catch {
    // 보관된 사진이 없으면 기본 화면 그대로
  } finally {
    unveil();
  }
}

// 사진을 끝까지 받아 디코딩까지 확인한 뒤 화면용 주소를 돌려준다. 가능하면 다음 방문용으로 보관한다.
async function loadImages(images, key, background) {
  const blobs = await Promise.all([images.desktop, images.mobile].map(async url => {
    const response = await fetch(url, {signal: AbortSignal.timeout(20000)});
    if (!response.ok) throw new Error('image');
    return response.blob();
  }));
  const urls = blobs.map(blob => URL.createObjectURL(blob));
  await Promise.all(urls.map(url => { const img = new Image(); img.src = url; return img.decode(); }));
  try {
    if (window.indexedDB) {
      const data = await Promise.all(blobs.map(async blob => ({type: blob.type || 'image/jpeg', data: await blob.arrayBuffer()})));
      await storeTx('readwrite', store => { store.put(data[0], 'desktop'); store.put(data[1], 'mobile'); return []; });
      localStorage.setItem(BG_KEY, JSON.stringify({key, background}));
    }
  } catch {
    // 보관 실패는 무시 (사생활 보호 모드 등)
  }
  return {desktop: urls[0], mobile: urls[1]};
}

let loading = false;
async function refresh() {
  if (loading || document.hidden) return;
  loading = true;
  try {
    const publication = await publicRpc('home_public_read');
    const key = keyOf(publication.asset);
    const root = document.documentElement.style;
    // 지금 보이는 배경과 같으면 사진은 그대로 두고 글·위치만 갱신한다.
    const current = {desktop: root.getPropertyValue('--home-image').slice(5, -2), mobile: root.getPropertyValue('--home-mobile-image').slice(5, -2)};
    let images;
    if (key === shownKey && current.desktop) images = current;
    else {
      const signed = await imageUrls(publication.asset);
      images = await loadImages(signed, key, publication.config.background).catch(() => signed);
    }
    // Resolve and validate the complete publication before changing the page.
    renderHome(document, publication.config, images);
    shownKey = key;
    document.documentElement.dataset.homeVersion = publication.version;
  } catch {
    // Initial static HTML and the last successful render remain available.
  } finally {
    loading = false;
    unveil();
  }
}
// Administrator previews import the same renderer without any public refresh.
if (!preview) {
  showSaved();
  refresh();
  setInterval(refresh, 60000);
  document.addEventListener('visibilitychange', refresh);
} else unveil();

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
