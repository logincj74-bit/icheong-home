export const apiUrl = 'https://atgduegsperebglquevq.supabase.co';
export const publicKey = 'sb_publishable_BVuacZ5YlxffqKvInerlbw_iAYWm9tC';
export const bucket = 'home-images';
export const defaults = {
  brand: '이청(以聽)',
  introTitle: '들음으로써 마음을 얻는다',
  introBody: '이청닷컴(icheong.com)은 이청 Edu·이청 Trip·이청 Radio를 만나는 이청의 공식 홈페이지입니다.\n이청은 이청득심(以聽得心)에서 왔습니다. 귀 기울여 들을 때 비로소 사람의 마음을 얻는다는 뜻입니다.\n함께 떠날 사람의 바람을 먼저 듣고, 배우는 사람의 질문을 먼저 듣습니다. 그렇게 들은 이야기를 차곡차곡 기록해 오래 남깁니다.',
  email: 'logincj74@gmail.com',
  background: {assetId: null, x: 50, y: 57, fit: 'cover'},
  services: [
    {id: 'edu', name: '이청 Edu', description: '대학 입시정보와 모의고사 기록을 한곳에서 관리하는 서비스입니다.', buttonLabel: '이청 Edu 열기 ›', url: 'https://logincj74-bit.github.io/icheong-edu/', visible: true},
    {id: 'trip', name: '이청 Trip', description: '함께 떠나고, 오래 남기는 여행 기록.', buttonLabel: '이청 Trip 열기 ›', url: 'https://logincj74-bit.github.io/travel-app/', visible: true},
    {id: 'radio', name: '이청 Radio', description: '문화와 콘텐츠를 전하는 이청의 라디오입니다.', buttonLabel: '이청 Radio 열기 ›', url: 'https://cheongla-radio.logincj.chatgpt.site/', visible: true}
  ]
};

export function validateConfig(config) {
  if (!config || typeof config !== 'object') throw new Error('설정 형식을 확인하세요.');
  const text = (value, minimum, maximum) => typeof value === 'string' && [...value.trim()].length >= minimum && [...value.trim()].length <= maximum;
  if (!text(config.brand, 1, 60) || !text(config.introTitle, 0, 120) || !text(config.introBody, 0, 2000)) throw new Error('대표 명칭과 소개 글자 수를 확인하세요.');
  if (!/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(config.email)) throw new Error('문의 이메일 형식을 확인하세요.');
  const bg = config.background;
  if (!bg || !['cover', 'contain'].includes(bg.fit) || ![bg.x, bg.y].every(n => Number.isFinite(n) && n >= 0 && n <= 100) || (bg.assetId !== null && !/^[0-9a-f-]{36}$/.test(bg.assetId))) throw new Error('배경 위치와 사진을 확인하세요.');
  if (!Array.isArray(config.services) || ![2, 3].includes(config.services.length) || !['edu,trip', 'edu,radio,trip'].includes([...new Set(config.services.map(s => s.id))].sort().join())) throw new Error('서비스 구성을 확인하세요.');
  for (const service of config.services) {
    if (!text(service.name, 1, 60) || !text(service.description, 0, 500) || !text(service.buttonLabel, 1, 40) || typeof service.visible !== 'boolean') throw new Error('서비스 이름·소개·버튼을 확인하세요.');
    const url = new URL(service.url);
    if (url.protocol !== 'https:' || url.username || url.password || /[\s\\]/.test(service.url)) throw new Error('연결 주소는 올바른 HTTPS 주소로 입력하세요.');
  }
  return config;
}

export async function publicRpc(name) {
  const response = await fetch(`${apiUrl}/rest/v1/rpc/${name}`, {
    method: 'POST', headers: {apikey: publicKey, 'Content-Type': 'application/json'},
    body: '{}', cache: 'no-store', signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error('공개 설정을 불러오지 못했습니다.');
  return response.json();
}

export async function imageUrls(asset, token = publicKey) {
  if (!asset) return {desktop: '/hero-winter.webp', mobile: '/hero-winter.webp'};
  const urls = await Promise.all([asset.desktop_path, asset.mobile_path].map(async path => {
    const response = await fetch(`${apiUrl}/storage/v1/object/sign/${bucket}/${path}`, {
      method: 'POST', headers: {apikey: publicKey, ...(token===publicKey?{}:{Authorization: `Bearer ${token}`}), 'Content-Type': 'application/json'},
      body: JSON.stringify({expiresIn: 3600}), signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error('배경 사진을 불러오지 못했습니다.');
    const data = await response.json();
    return new URL('/storage/v1' + data.signedURL, apiUrl).href;
  }));
  return {desktop: urls[0], mobile: urls[1]};
}
