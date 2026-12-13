import {cleanWebp} from './webp.js';
import {cleanJpeg} from './jpeg.js';
async function clean(file: File, max: number) {const bytes=new Uint8Array(await file.arrayBuffer()); if(file.type==='image/jpeg')return {...cleanJpeg(bytes,max),mime:'image/jpeg',ext:'jpg'};if(file.type==='image/webp')return {...cleanWebp(bytes,max),mime:'image/webp',ext:'webp'};throw Error('지원하지 않는 사진 형식입니다.');}

const origins = new Set(['https://icheong.com', 'https://www.icheong.com']);
Deno.serve(async request => {
  const origin = request.headers.get('origin') || '';
  const headers = {'Access-Control-Allow-Origin': origins.has(origin) ? origin : 'https://icheong.com', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Vary': 'Origin', 'Content-Type': 'application/json'};
  const respond = (data: unknown, status = 200) => new Response(JSON.stringify(data), {headers, status});
  if (request.method === 'OPTIONS') return new Response(null, {headers});
  if (request.method !== 'POST') return respond({error: 'POST 요청만 지원합니다.'}, 405);
  const url = Deno.env.get('SUPABASE_URL')!;
  const key = Deno.env.get('SUPABASE_ANON_KEY')!;
  const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const authorization = request.headers.get('authorization') || '';
  if (!authorization.startsWith('Bearer ')) return respond({error: '로그인이 필요합니다.'}, 401);
  const admin = await fetch(url + '/rest/v1/rpc/home_admin_context', {method: 'POST', headers: {apikey: key, Authorization: authorization, 'Content-Type': 'application/json'}, body: '{}'});
  if (!admin.ok || !(await admin.json()).is_admin) return respond({error: '홈페이지 관리 권한이 없습니다.'}, 403);
  const userResponse = await fetch(url + '/auth/v1/user', {headers: {apikey: key, Authorization: authorization}});
  if (!userResponse.ok) return respond({error: '다시 로그인하세요.'}, 401);
  const user = await userResponse.json();
  const length = Number(request.headers.get('content-length'));
  if (length > 11000000) return respond({error: '사진은 10MB 이내로 선택하세요.'}, 413);
  const uploaded: string[] = [];
  const serviceHeaders = {apikey: secret, Authorization: `Bearer ${secret}`};
  try {
    const form = await request.formData();
    const desktopFile = form.get('desktop'), mobileFile = form.get('mobile');
    if (!(desktopFile instanceof File) || !(mobileFile instanceof File) || desktopFile.size + mobileFile.size > 10485760) throw new Error('사진 파일을 확인하세요.');
    const desktop = await clean(desktopFile,2400);
    const mobile = await clean(mobileFile,960);
    const id = crypto.randomUUID();
    const paths = [`${id}/desktop.${desktop.ext}`, `${id}/mobile.${mobile.ext}`];
    for (const [index, image] of [desktop, mobile].entries()) {
      const response = await fetch(`${url}/storage/v1/object/home-images/${paths[index]}`, {method: 'POST', headers: {...serviceHeaders, 'Content-Type': image.mime, 'Cache-Control': '3600', 'x-upsert': 'false'}, body: image.bytes});
      if (!response.ok) throw new Error('사진 저장에 실패했습니다. 다시 선택하세요.');
      uploaded.push(paths[index]);
    }
    const asset = {id, desktop_path: paths[0], mobile_path: paths[1], width: desktop.width, height: desktop.height, bytes: desktop.bytes.length + mobile.bytes.length, uploaded_by: user.id};
    const saved = await fetch(url + '/rest/v1/home_assets', {method: 'POST', headers: {...serviceHeaders, 'Content-Type': 'application/json'}, body: JSON.stringify(asset)});
    if (!saved.ok) throw new Error('사진 정보를 저장하지 못했습니다. 다시 선택하세요.');
    return respond({asset});
  } catch (error) {
    if (uploaded.length) await fetch(url + '/storage/v1/object/home-images', {method: 'DELETE', headers: {...serviceHeaders, 'Content-Type': 'application/json'}, body: JSON.stringify({prefixes: uploaded})});
    return respond({error: error instanceof Error ? error.message : '사진을 처리하지 못했습니다.'}, 400);
  }
});
