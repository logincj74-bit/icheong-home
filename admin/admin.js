import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';
import {apiUrl, publicKey, defaults, imageUrls, validateConfig} from '../home-config.js';
import {renderHome} from '../home-render.js';

const db = createClient(apiUrl, publicKey, {auth: {storageKey: 'icheong-home-auth'}});
const el = id => document.getElementById(id);
const editor = el('editor');
let state, config, asset, currentImages, draftImages, owner, dirty = false, busy = false, generation = 0;
let history = [], historyOffset = 0, historicalPreview = null, previewGeneration = 0;
const say = text => {el('status').textContent = text; const local=el('photoStatus'); if(local) local.textContent=el('photo').files.length && !el('workspace').hidden && !document.querySelector('[data-section="background"]').hidden ? text : '';};
const date = value => value ? new Date(value).toLocaleString('ko-KR', {timeZone: 'Asia/Seoul'}) : '없음';
const clone = value => structuredClone(value);
const warn = () => !dirty || confirm('저장하지 않은 변경사항이 있습니다. 계속하시겠습니까?');
const setDirty = value => {dirty = value; el('dirty').textContent = value ? '저장하지 않은 변경사항이 있습니다.' : '초안이 서버에 저장되어 있습니다.';};
const errorText = error => error.code === '40001' ? '다른 기기에서 저장한 변경사항이 있습니다. 최신 내용을 확인해 주세요. 작성 내용은 유지했습니다.' : error.code === '42501' ? '홈페이지 관리 권한이 없습니다.' : error.message || '처리하지 못했습니다. 연결 상태를 확인해 주세요.';

async function rpc(name, args) {
  const {data, error} = await db.rpc(name, args);
  if (error) throw error;
  return data;
}
async function action(work) {
  if (busy) return;
  busy = true;
  const revision = generation;
  editor.querySelectorAll('input,textarea,select,button').forEach(input => {input.disabled = true;});
  el('reload').disabled = el('logout').disabled = true;
  try {await work(revision);} catch (error) {if (revision === generation) say(errorText(error));}
  finally {
    busy = false;
    editor.querySelectorAll('input,textarea,select,button').forEach(input => {input.disabled = false;});
    el('reload').disabled = el('logout').disabled = false;
  }
}

function serviceEditor() {
  const container = el('serviceFields');
  container.replaceChildren();
  config.services.forEach((service, index) => {
    const fieldset = document.createElement('fieldset');
    fieldset.dataset.id = service.id;
    const legend = document.createElement('legend'); legend.textContent = {edu: '이청 Edu', trip: '이청 Trip', radio: '이청 Radio'}[service.id] || service.id; fieldset.append(legend);
    for (const [key, label, maximum] of [['name','서비스 이름',60],['description','서비스 소개 문구',500],['buttonLabel','연결 버튼 이름',40],['url','연결 주소',2000]]) {
      const wrapper = document.createElement('label'); wrapper.textContent = label;
      const input = document.createElement(key === 'description' ? 'textarea' : 'input');
      input.name = `${service.id}-${key}`; input.value = service[key]; input.maxLength = maximum;
      if (key !== 'description') input.required = true;
      wrapper.append(input); fieldset.append(wrapper);
    }
    const visibleLabel = document.createElement('label');
    const visible = document.createElement('input'); visible.type = 'checkbox'; visible.name = `${service.id}-visible`; visible.checked = service.visible;
    visibleLabel.append(visible, document.createTextNode(' 홈페이지에 표시')); fieldset.append(visibleLabel);
    const actions = document.createElement('div'); actions.className = 'actions';
    for (const [name, direction] of [['위로 이동',-1],['아래로 이동',1]]) {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = name; button.className = 'secondary';
      button.disabled = index + direction < 0 || index + direction >= config.services.length;
      button.onclick = () => {
        readForm(); const next = index + direction;
        if (next < 0 || next >= config.services.length) return;
        [config.services[index], config.services[next]] = [config.services[next], config.services[index]];
        serviceEditor(); setDirty(true);
      };
      actions.append(button);
    }
    const link = document.createElement('button'); link.type = 'button'; link.className = 'secondary'; link.textContent = '링크 확인';
    link.onclick = () => {
      try {readForm(); validateConfig(config); window.open(config.services.find(s => s.id === service.id).url, '_blank', 'noopener,noreferrer');}
      catch (error) {say(errorText(error));}
    };
    actions.append(link); fieldset.append(actions); container.append(fieldset);
  });
}
function fillForm() {
  for (const key of ['brand','introTitle','introBody']) editor.elements[key].value = config[key];
  editor.elements.contactEmail.value = config.email;
  for (const key of ['x','y','fit']) editor.elements[key].value = config.background[key];
  editor.elements.memo.value = '';
  serviceEditor(); positionImage();
}
function positionImage() {
  for (const key of ['x','y']) el(`${key}Value`).textContent = editor.elements[key].value + '%';
  el('draftImage').style.objectPosition = `${editor.elements.x.value}% ${editor.elements.y.value}%`;
  el('draftImage').style.objectFit = editor.elements.fit.value;
}
function readForm() {
  for (const key of ['brand','introTitle','introBody']) config[key] = editor.elements[key].value.trim();
  config.email = editor.elements.contactEmail.value.trim();
  for (const key of ['x','y']) config.background[key] = Number(editor.elements[key].value);
  config.background.fit = editor.elements.fit.value;
  config.services = config.services.map(service => ({...service,
    name: editor.elements[`${service.id}-name`].value.trim(),
    description: editor.elements[`${service.id}-description`].value.trim(),
    buttonLabel: editor.elements[`${service.id}-buttonLabel`].value.trim(),
    url: editor.elements[`${service.id}-url`].value.trim(),
    visible: editor.elements[`${service.id}-visible`].checked
  }));
  return config;
}
async function applyState(next, revision) {
  const {data: {session}} = await db.auth.getSession();
  const images = await imageUrls(next.asset, session?.access_token);
  const published = await imageUrls(next.publication.asset, session?.access_token);
  if (revision !== generation) return;
  state = next; config = clone(next.config); asset = next.asset;
  draftImages = images; currentImages = published;
  el('draftImage').src = images.desktop; el('publicImage').src = published.desktop;
  fillForm(); setDirty(false);
  el('timestamps').textContent = `현재 공개 버전 ${next.publication.version} · 최종 공개 ${date(next.publication.published_at)}\n초안 버전 ${next.version} · 초안 저장 ${date(next.updated_at)}`;
}
async function authenticate() {
  const revision = ++generation;
  el('workspace').hidden = true;
  state = config = asset = owner = undefined; history = []; setDirty(false);
  el('historyRows').replaceChildren(); editor.reset();
  el('previewPanel').hidden = true;
  // Remove previously rendered private preview and image URLs on account changes.
  el('previewFrame').src = '/?admin-preview=1';
  el('draftImage').removeAttribute('src'); el('publicImage').removeAttribute('src');
  el('oneIdHost').replaceChildren(); el('oneIdHost').hidden = true; el('accountSettings').setAttribute('aria-expanded', 'false');
  const {data: {user}} = await db.auth.getUser();
  if (revision !== generation) return;
  if (!el('recoveryHost').hidden) return;  // 비밀번호 찾기 링크로 들어온 경우 새 비밀번호 설정을 먼저
  el('loginPanel').hidden = !!user;
  if (!user) return;
  try {
    const context = await rpc('home_admin_context');
    if (revision !== generation) return;
    if (!context.is_admin) {
      say('홈페이지 관리 권한이 없습니다.'); el('loginPanel').hidden = false; return;
    }
    owner = user.id;
    const next = await rpc('home_admin_read');
    await applyState(next, revision);
    if (revision !== generation) return;
    el('identity').textContent = `${context.name} · 홈페이지 관리자`;
    el('workspace').hidden = false; say('홈페이지 초안을 불러왔습니다.');
  } catch (error) {if (revision === generation) say(errorText(error));}
}
el('loginForm').onsubmit = async event => {
  event.preventDefault(); if (busy) return;
  busy = true;
  try {
    const {error} = await db.auth.signInWithPassword({email: el('email').value.trim(), password: el('password').value});
    if (error) throw error;
    el('password').value = ''; await authenticate();
  } catch (error) {say(errorText(error));} finally {busy = false;}
};
el('eye').onclick = () => {
  const showing = el('password').type === 'password';
  el('password').type = showing ? 'text' : 'password'; el('eye').setAttribute('aria-pressed', String(showing));
  el('eye').setAttribute('aria-label', showing ? '비밀번호 숨기기' : '비밀번호 표시');
};
// ICHEONG ONE ID: 비밀번호 찾기 메일은 이 관리자 화면으로 돌아와 새 비밀번호를 정한다(세 서비스 공용 중앙 계정).
const adminUrl = location.origin + '/admin/';
el('recover').onclick = async () => {
  if (!el('email').reportValidity()) return;
  const {error} = await db.auth.resetPasswordForEmail(el('email').value.trim(), {redirectTo: adminUrl});
  say(error ? error.message : '등록된 관리자 계정이라면 비밀번호 재설정 메일을 보냈습니다. 메일의 링크에서 새 비밀번호를 정하면 이청닷컴·이청 Edu·이청 Trip 모두 적용됩니다.');
};
function showRecovery() {
  if (!window.IcheongOneId || !el('recoveryHost').hidden) return;
  el('loginPanel').hidden = true; el('workspace').hidden = true;
  el('recoveryHost').hidden = false; el('recoveryHost').replaceChildren();
  window.IcheongOneId.mountRecovery(el('recoveryHost'), {central: db, redirectTo: adminUrl});
  const done = document.createElement('button');
  done.type = 'button'; done.className = 'secondary'; done.textContent = '관리 화면으로 이동';
  done.onclick = () => location.replace(adminUrl);
  el('recoveryHost').append(done);
}
// ICHEONG ONE ID 계정 설정: 로그아웃 옆 버튼으로 열고 닫는다. 중앙 서버가 통합 관리자로 확인한 경우에만 내용을 그린다.
el('accountSettings').onclick = async () => {
  const host = el('oneIdHost'), open = host.hidden;
  host.hidden = !open; el('accountSettings').setAttribute('aria-expanded', String(open));
  if (!open || host.childElementCount || !window.IcheongOneId) return;
  const box = await window.IcheongOneId.mountAccount(host, {
    central: db, service: 'home', redirectTo: adminUrl,
    onLogout: async () => el('logout').click(),
    onLogoutAll: async () => {
      const steps = await window.IcheongSso.logoutAll(db);
      await authenticate();
      say(steps.central === 'failed' || steps.trip === 'failed' ? '로그아웃했지만 일부 서비스의 확인이 끝나지 않았습니다. 다시 시도해 주세요.' : '모든 기기의 관리자 로그인이 끝났습니다.');
    },
  }).catch(() => null);
  if (!box) { host.hidden = true; el('accountSettings').setAttribute('aria-expanded', 'false'); say('계정 설정을 불러오지 못했습니다. 다시 로그인해 주세요.'); }
  else box.scrollIntoView({block: 'nearest'});
};
// 이 기기에서 로그아웃: 이청닷컴 세션과 이 세션에서 자동 로그인(SSO)으로 연결한 Edu·Trip 관리자 세션을 서버에서 함께 끝낸다.
el('logout').onclick = () => action(async () => {
  if (!warn()) return;
  if (window.IcheongSso) {
    const steps = await window.IcheongSso.logoutDevice(db);
    await authenticate();
    say(steps.central === 'failed' || steps.trip === 'failed'
      ? '이 기기에서 로그아웃했습니다. 일부 서비스의 로그아웃 확인이 끝나지 않았습니다. 다시 로그인한 뒤 계정 설정에서 다시 시도해 주세요.'
      : '이 기기의 이청닷컴·이청 Edu·이청 Trip 관리자 로그인이 끝났습니다.');
    return;
  }
  const {error} = await db.auth.signOut({scope: 'local'});
  if (error) throw error;
  await authenticate(); say('로그아웃했습니다.');
});
el('reload').onclick = () => action(async revision => {
  if (!warn()) return;
  await applyState(await rpc('home_admin_read'), revision); say('최신 초안을 불러왔습니다.');
});
async function save(revision) {
  validateConfig(readForm());
  const next = await rpc('home_admin_save', {p_config: config, p_version: state.version});
  await applyState(next, revision); return next;
}
editor.onsubmit = event => {event.preventDefault(); return action(async revision => {await save(revision); say('초안을 서버에 저장했습니다.');});};
el('publish').onclick = () => action(async revision => {
  if (!editor.reportValidity()) return;
  validateConfig(readForm());
  if (!confirm('수정한 홈페이지를 공개하시겠습니까? 공개하면 모든 방문자에게 새로운 내용이 표시됩니다.\n확인을 누르면 공개가 확정됩니다.')) return;
  const memo = editor.elements.memo.value.trim();
  if (dirty) await save(revision);
  if (revision !== generation) return;
  const next = await rpc('home_admin_publish', {p_version: state.version, p_memo: memo});
  await applyState(next, revision); say('공개 반영했습니다. 방문자 화면은 새로고침 시, 열려 있는 화면은 1분 이내에 갱신됩니다.');
  historyOffset = 0; history = []; await loadHistory();
});
editor.addEventListener('input', () => {if (config) {setDirty(true); positionImage();}});
editor.addEventListener('change', () => {if (config) {setDirty(true); positionImage();}});
el('resetPosition').onclick = () => {editor.elements.x.value = 50; editor.elements.y.value = 57; positionImage(); setDirty(true);};
el('resetImage').onclick = () => {
  if (!confirm('수정 중인 배경을 최초 겨울 사진으로 되돌리시겠습니까?')) return;
  config.background.assetId = null; asset = null; draftImages = {desktop: '/hero-winter.webp',mobile: '/hero-winter.webp'};
  el('draftImage').src = draftImages.desktop; setDirty(true);
};

async function optimize(file, maximum) {
  let image;
  let objectUrl;
  try {
    if (typeof createImageBitmap !== 'function') throw new Error('bitmap unavailable');
    image = await createImageBitmap(file, {imageOrientation: 'from-image'});
  } catch {
    objectUrl = URL.createObjectURL(file);
    image = new Image();
    try { await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error('사진을 읽지 못했습니다.'));image.src=objectUrl;}); }
    catch(error) { URL.revokeObjectURL(objectUrl); throw error; }
  }
  try {
    if (image.width * image.height > 80000000) throw new Error('사진 크기가 너무 큽니다. 해상도를 줄인 뒤 선택하세요.');
    const scale = Math.min(1, maximum / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas'); canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale);
    const ctx=canvas.getContext('2d'); ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    let blob;
    try {blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.84));} catch {}
    if (!blob || blob.type !== 'image/webp') blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.85));
    if (!blob || !['image/webp','image/jpeg'].includes(blob.type)) throw new Error('사진 변환에 실패했습니다.');
    return blob;
  } finally {if (typeof image.close === 'function') image.close(); if (objectUrl) URL.revokeObjectURL(objectUrl);}
}
// 같은 사진을 다시 골라도 처리되도록 고르기 전에 비운다.
el('photo').onclick = () => {el('photo').value = '';};
el('photo').onchange = () => action(async revision => {
  const file = el('photo').files[0]; if (!file) return;
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('이 형식은 쓸 수 없습니다. JPEG·PNG·WebP 사진을 선택하세요.');
  // 원본은 아래에서 줄여 보내므로 큰 휴대폰 사진도 받는다. 서버의 10MB 제한은 줄인 사진에 적용된다.
  if (file.size > 52428800) throw new Error(`사진이 ${Math.ceil(file.size/1048576)}MB입니다. 50MB 이내로 선택하세요.`);
  say('사진을 최적화하고 저장하는 중입니다.');
  // 큰 사진을 두 번 동시에 펼치면 휴대폰 메모리가 모자랄 수 있어 차례로 줄인다.
  const desktop = await optimize(file,2400), mobile = await optimize(file,960);
  const {data: {session}} = await db.auth.getSession();
  if (!session || revision !== generation) return;
  const form = new FormData(); form.append('desktop',desktop,desktop.type==='image/jpeg'?'desktop.jpg':'desktop.webp'); form.append('mobile',mobile,mobile.type==='image/jpeg'?'mobile.jpg':'mobile.webp');
  const response = await fetch(`${apiUrl}/functions/v1/home-image`,{method:'POST',headers:{apikey:publicKey,Authorization:`Bearer ${session.access_token}`},body:form,signal:AbortSignal.timeout(60000)});
  const data = await response.json(); if (!response.ok) throw new Error(data.error || '사진 저장에 실패했습니다.');
  const images = await imageUrls(data.asset,session.access_token);
  if (revision !== generation) return;
  readForm(); asset=data.asset; config.background.assetId=asset.id; draftImages=images;
  el('draftImage').src=images.desktop; setDirty(true); say('사진을 저장했습니다. 미리보기 후 초안을 저장하거나 공개해 주세요.');
});
async function showPreview(record = null) {
  try {
    readForm(); validateConfig(config); historicalPreview = record;
    el('previewPanel').hidden = false;
    el('historyPreview').textContent = record ? `이전 공개 버전 ${record.id} 미리보기` : '';
    el('previewSource').disabled = !!record;
    await updatePreview(); el('previewPanel').scrollIntoView({behavior: 'smooth'});
  } catch (error) {say(errorText(error));}
}
async function updatePreview() {
  if (!owner || el('previewPanel').hidden) return;
  const attempt = ++previewGeneration;
  const source = historicalPreview || (el('previewSource').value === 'public' ? state.publication : {config: readForm(), asset});
  const {data: {session}} = await db.auth.getSession();
  const images = await imageUrls(source.asset, session?.access_token);
  if (attempt !== previewGeneration || !owner) return;
  const frame = el('previewFrame'); frame.style.width = el('previewSize').value + 'px';
  if (frame.contentDocument?.querySelector('[data-service="trip"]')) renderHome(frame.contentDocument, source.config, images);
}
el('preview').onclick = () => showPreview();
el('previewSize').onchange = el('previewSource').onchange = () => updatePreview().catch(error=>say(errorText(error)));
el('previewFrame').onload = () => updatePreview().catch(error=>say(errorText(error)));
el('continueEdit').onclick = () => {el('previewPanel').hidden = true; historicalPreview = null;};

async function loadHistory() {
  const revision = generation;
  const records = await rpc('home_admin_history',{p_offset:historyOffset});
  if (revision !== generation) return;
  history.push(...records); historyOffset += records.length;
  el('moreHistory').hidden = records.length < 20;
  const container = el('historyRows'); container.replaceChildren();
  for (const record of history) {
    const row = document.createElement('article'); row.className = 'history-item';
    const title = document.createElement('h3'); title.textContent = `공개 버전 ${record.id}${record.current ? ' · 현재 공개본' : ''}`;
    const detail = document.createElement('p');
    const labels = {brand:'대표 명칭',introTitle:'소개 제목',introBody:'소개 문구',email:'문의 이메일',background:'배경',services:'서비스',initial:'초기 홈페이지'};
    detail.textContent = `${date(record.published_at)} · ${record.administrator}\n변경 항목 ${record.changed.map(key=>labels[key] || key).join(', ') || '설정 동일'}\n${record.memo}`;
    const view = document.createElement('button'); view.type='button';view.className='secondary';view.textContent='이전 설정 보기 · 미리보기';view.onclick=()=>showPreview(record);
    const restore = document.createElement('button');restore.type='button';restore.textContent='이 설정으로 복원';restore.onclick=()=>action(async attempt=>{
      if (!confirm('저장된 초안을 이 공개본으로 바꾸시겠습니까? 복원 후 공개 반영을 눌러야 방문자에게 표시됩니다.')) return;
      await applyState(await rpc('home_admin_restore',{p_id:record.id,p_version:state.version}),attempt);
      el('previewPanel').hidden=true; say('이전 설정을 새 초안으로 복원했습니다. 미리보기 후 공개 반영을 선택하세요.');
    });
    row.append(title,detail,view,document.createTextNode(' '),restore);container.append(row);
  }
}
el('moreHistory').onclick=()=>action(loadHistory);
for (const button of document.querySelectorAll('[data-panel]')) button.onclick=async()=>{
  if (busy || !warn()) return;
  for (const section of document.querySelectorAll('[data-section]')) section.hidden=section.dataset.section!==button.dataset.panel;
  if (button.dataset.panel==='history') {history=[];historyOffset=0;await action(loadHistory);}
};
window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
document.querySelector('header a').onclick=event=>{if(!warn())event.preventDefault();};
db.auth.onAuthStateChange(event=>{if(event==='PASSWORD_RECOVERY')showRecovery();else if(['SIGNED_OUT','USER_DELETED'].includes(event))setTimeout(authenticate,0);});
authenticate();
