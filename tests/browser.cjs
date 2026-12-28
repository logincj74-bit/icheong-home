const {chromium,webkit}=require('playwright');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');

(async()=>{
  const {defaults}=await import('../home-config.js');
  const clone=value=>structuredClone(value);
  let publication={version:1,config:clone(defaults),published_at:new Date().toISOString(),asset:null};
  let draft={version:1,config:clone(defaults),updated_at:new Date().toISOString(),asset:null};
  const history=[{id:1,...publication,administrator:'초기 홈페이지',memo:'기존 겨울 홈페이지 보존',changed:['initial'],current:true}];
  const state=()=>({...draft,publication});
  const stub=`export function createClient(){let role=new URLSearchParams(location.search).get('role')||'guest',callback;return {auth:{getUser:async()=>({data:{user:role==='guest'?null:{id:role}}}),getSession:async()=>({data:{session:{access_token:'test',user:role==='guest'?null:{id:role,email:role+'@example.invalid'}}}}),signInWithPassword:async()=>{role='owner';return{}},resetPasswordForEmail:async()=>({}),refreshSession:async()=>({data:{session:{access_token:'test-'+Date.now()}}}),onAuthStateChange:f=>{callback=f;return{}},signOut:async()=>{role='guest';callback?.('SIGNED_OUT');return{}}},rpc:async(name,args)=>{const response=await fetch('/mock/rpc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,args,role})});return response.json();}}}`;
  const ssoLogouts=[];let tripRevokes=0;
  const server=http.createServer(async(req,res)=>{
    if(req.url==='/mock/rpc'){
      let raw='';for await(const chunk of req)raw+=chunk;
      const {name,args,role}=JSON.parse(raw);let data,error;
      if(name==='home_admin_context')data={is_admin:role==='owner',name:'가상 원장'};
      else if(name==='icheong_central_session')data={user_id:role,one_id_admin:role==='owner',home_admin:role==='owner',edu_admin:role==='owner',display_name:role==='owner'?'가상 원장':null};
      else if(name==='icheong_sso_logout'){ssoLogouts.push(role);data={ok:true,ended:1};}
      else if(role!=='owner')error={code:'42501'};
      else if(name==='icheong_sso_issue')data={code:'c'.repeat(64),redirect_uri:args.p_redirect_uri,expires_in:60};
      else if(name==='home_admin_read')data=state();
      else if(name==='home_admin_history')data=history.slice().reverse().map(p=>({...p,current:p.id===publication.version}));
      else if(args.p_version!==draft.version)error={code:'40001'};
      else if(name==='home_admin_save'){draft={...draft,config:clone(args.p_config),version:draft.version+1};data=state();}
      else if(name==='home_admin_publish'){
        publication={...publication,version:publication.version+1,config:clone(draft.config)};
        history.push({...publication,id:publication.version,administrator:'가상 원장',memo:args.p_memo,changed:['brand','services']});draft.version++;data=state();
      }else if(name==='home_admin_restore'){draft.config=clone(history.find(p=>p.id===args.p_id).config);draft.version++;data=state();}
      res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({data,error}));
    }
    const name=req.url.split('?')[0];const filename=path.join(process.cwd(),name.endsWith('/')?name+'index.html':name);
    if(!filename.startsWith(process.cwd())||!fs.existsSync(filename)){res.statusCode=404;return res.end('not found');}
    res.setHeader('Content-Type',name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(filename));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
  try{
    const context=await browser.newContext();
    await context.route('https://cdn.jsdelivr.net/**',route=>route.fulfill({contentType:'text/javascript',body:stub}));
    const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'};
    await context.route('https://uuyqhqeautyfveprfjxb.supabase.co/**',route=>{if(route.request().method()==='POST')tripRevokes++;return route.fulfill({status:route.request().method()==='OPTIONS'?204:200,headers:cors,contentType:'application/json',body:'{"ok":true}'});});
    for(const target of ['https://logincj74-bit.github.io/**','https://trip.icheong.com/**'])await context.route(target,route=>route.fulfill({contentType:'text/html',body:'<p>target</p>'}));
    await context.route('https://atgduegsperebglquevq.supabase.co/**',route=>{
      const url=route.request().url();
      if(url.includes('/rpc/home_public_read'))return route.fulfill({contentType:'application/json',body:JSON.stringify(publication)});
      if(url.includes('/functions/'))return route.fulfill({status:400,contentType:'application/json',body:JSON.stringify({error:'검증용 업로드 실패'})});
      return route.fulfill({status:404,body:'not found'});
    });
    const member=await context.newPage();await member.goto(base+'/admin/?role=member');await member.getByText('홈페이지 관리 권한이 없습니다.',{exact:true}).waitFor();assert.equal(await member.locator('#workspace').isVisible(),false);assert.equal(await member.locator('#accountSettings').isVisible(),false);assert.equal(await member.locator('.one-id').count(),0);
    const page=await context.newPage();await page.goto(base+'/admin/?role=owner');await page.locator('#workspace').waitFor();
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    // ICHEONG ONE ID 계정 설정: 로그아웃 옆 버튼, 통합 관리자 정보·비밀번호 변경 입력, 다시 누르면 닫힘
    await page.getByRole('button',{name:'계정 설정',exact:true}).click();
    const oneId=page.locator('#oneIdHost .one-id');await oneId.getByText('ICHEONG ONE ID').waitFor();
    for(const part of ['가상 원장','owner@example.invalid','이청닷컴','이청 Edu','이청 Trip','현재 비밀번호','새 비밀번호 확인','비밀번호 변경','비밀번호 찾기','로그아웃'])assert.ok((await oneId.textContent()).includes(part),'ONE ID '+part);
    assert.equal(await page.getAttribute('#accountSettings','aria-expanded'),'true');
    await page.getByRole('button',{name:'계정 설정',exact:true}).click();assert.equal(await page.locator('#oneIdHost').isVisible(),false);
    await page.getByRole('button',{name:'배경 관리',exact:true}).click();
    await page.evaluate(()=>{const original=HTMLCanvasElement.prototype.toBlob;HTMLCanvasElement.prototype.toBlob=function(cb,type,q){return original.call(this,cb,type==='image/webp'?'image/png':type,q);};});
    const png=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=16;canvas.height=16;return canvas.toDataURL('image/png').split(',')[1];});
    // 휴대폰 원본처럼 10MB가 넘는 사진도 줄여서 보내고, 줄인 결과는 서버 제한 안에 든다.
    const large=Buffer.from(await page.evaluate(async()=>{const c=document.createElement('canvas');c.width=4032;c.height=3024;const x=c.getContext('2d'),d=x.createImageData(4032,3024);let n=7;for(let i=0;i<d.data.length;i++){n=(n*1103515245+12345)&0x7fffffff;d.data[i]=i%4===3?255:n>>16&255;}x.putImageData(d,0,0);const b=await new Promise(r=>c.toBlob(r,'image/jpeg',.95));return await new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result.split(',')[1]);f.readAsDataURL(b);});}),'base64');
    assert(large.length>10485760&&large.length<=52428800,'큰 시험 사진 '+large.length);
    let sent=null;await page.route('**/functions/v1/home-image',route=>{sent=route.request().postDataBuffer();return route.fulfill({status:400,contentType:'application/json',body:JSON.stringify({error:'큰 사진 도착'})});});
    await page.locator('#photo').setInputFiles({name:'large.jpg',mimeType:'image/jpeg',buffer:large});
    await page.locator('#photoStatus').filter({hasText:'큰 사진 도착'}).waitFor();
    if(sent)assert(sent.length<10485760,'줄인 사진 '+sent.length);console.log('큰 사진',large.length,'→',sent&&sent.length);
    await page.evaluate(()=>{const f=new File([new Uint8Array(52428801)],'huge.jpg',{type:'image/jpeg'}),t=new DataTransfer();t.items.add(f);const i=document.querySelector('#photo');i.files=t.files;i.dispatchEvent(new Event('change'));});
    await page.locator('#photoStatus').filter({hasText:'50MB 이내'}).waitFor();
    await page.unroute('**/functions/v1/home-image');
    let uploadBody='';await page.route('**/functions/v1/home-image',route=>{uploadBody=route.request().postData()||'';return route.fulfill({status:400,contentType:'application/json',body:JSON.stringify({error:'검증용 업로드 실패'})});});
    await page.locator('#photo').setInputFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await page.locator('#photoStatus').filter({hasText:'검증용 업로드 실패'}).waitFor();
    assert.match(uploadBody,/desktop\.jpg/);assert.match(uploadBody,/mobile\.jpg/);
    await page.locator('#photo').setInputFiles([]);
    page.on('dialog',dialog=>dialog.accept());
    await page.getByRole('button',{name:'기본정보',exact:true}).click();
    const brand=page.getByLabel('홈페이지 대표 명칭',{exact:true});
    const stale=await context.newPage();await stale.goto(base+'/admin/?role=owner');await stale.locator('#workspace').waitFor();
    await brand.fill('가상 제목 <script>alert(1)</script>');await page.getByRole('button',{name:'초안 저장',exact:true}).click();await page.getByText('초안을 서버에 저장했습니다.',{exact:true}).waitFor();
    assert.equal(publication.config.brand,defaults.brand);
    await stale.getByLabel('홈페이지 대표 명칭',{exact:true}).fill('오래된 화면의 원고');await stale.getByRole('button',{name:'초안 저장',exact:true}).click();await stale.getByText(/다른 기기에서 저장한 변경사항/).waitFor();assert.equal(await stale.getByLabel('홈페이지 대표 명칭',{exact:true}).inputValue(),'오래된 화면의 원고');
    await page.getByRole('button',{name:'미리보기',exact:true}).click();await page.frameLocator('#previewFrame').getByRole('heading',{name:/가상 제목 <script>/}).waitFor();assert.deepEqual(await page.frameLocator('#previewFrame').locator('script').evaluateAll(list=>list.map(s=>s.type==='module'?'module:'+s.getAttribute('src'):s.type||(s.textContent.includes('icheong-home-bg')?'bg-guard':'other'))),['application/ld+json','bg-guard','module:/home.js']); // JSON-LD, background guard and fixed module only.
    await page.getByRole('button',{name:'공개 반영',exact:true}).click();await page.getByText(/공개 반영했습니다/).waitFor();
    const visitor=await context.newPage();await visitor.goto(base+'/');await visitor.getByRole('heading',{name:/가상 제목 <script>/}).waitFor();
    assert.equal(await visitor.locator('.hero').evaluate(e=>getComputedStyle(e,'::before').content),'""');
    assert.equal(await visitor.locator('.hero').evaluate(e=>getComputedStyle(e,'::before').position),'absolute');
    await page.reload();await page.locator('#workspace').waitFor();assert.equal(await brand.inputValue(),'가상 제목 <script>alert(1)</script>');
    await page.getByRole('button',{name:'서비스 관리',exact:true}).click();await page.locator('input[name="edu-visible"]').uncheck();await page.getByRole('button',{name:'위로 이동',exact:true}).last().click();
    await page.getByRole('button',{name:'공개 반영',exact:true}).click();await page.getByText(/공개 반영했습니다/).waitFor();await visitor.reload();await visitor.locator('html[data-home-version="3"]').waitFor();assert.equal(await visitor.locator('[data-service="edu"]').isVisible(),false);
    await page.getByRole('button',{name:'변경 이력',exact:true}).click();await page.locator('.history-item').last().getByRole('button',{name:'이 설정으로 복원',exact:true}).click();await page.getByText(/이전 설정을 새 초안으로 복원/).waitFor();assert.equal(publication.config.brand,'가상 제목 <script>alert(1)</script>');assert.equal(draft.config.brand,defaults.brand);
    await page.getByRole('button',{name:'공개 반영',exact:true}).click();await page.getByText(/공개 반영했습니다/).waitFor();assert.deepEqual(publication.config,defaults);
    for(const width of [320,390,768,1280]){await page.setViewportSize({width,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await visitor.setViewportSize({width,height:900});assert.equal(await visitor.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);}
    await page.locator('#logout').click();await page.getByText('이 기기의 이청닷컴·이청 Edu·이청 Trip 관리자 로그인이 끝났습니다.',{exact:true}).waitFor();assert.equal(await page.locator('#workspace').isVisible(),false);assert.deepEqual(ssoLogouts,['owner']);assert.ok(tripRevokes>=1,'Trip 운영자 세션 폐기');
    // ICHEONG ONE ID 자동 로그인: 관리자 로그인 흔적이 있을 때만 Edu·Trip 버튼이 sso.html 로 간다
    const home=await context.newPage();await home.goto(base+'/');await home.evaluate(()=>localStorage.removeItem('icheong-home-auth'));
    await home.locator('[data-hero-service="edu"]').click();await home.waitForURL('https://logincj74-bit.github.io/icheong-edu/');
    await home.goto(base+'/');await home.evaluate(()=>localStorage.setItem('icheong-home-auth','x'));
    await home.locator('[data-service="trip"] a.btn').click();await home.waitForURL('https://logincj74-bit.github.io/travel-app/sso.html');
    await home.goto(base+'/');await home.locator('[data-hero-service="edu"]').click();await home.waitForURL('https://logincj74-bit.github.io/icheong-edu/sso.html');
    await home.goto(base+'/');await home.evaluate(()=>localStorage.removeItem('icheong-home-auth'));await home.close();
    // /sso/ 발급: 허용 주소로만 #code 를 돌려보내고, 목록 밖 주소로는 이동하지 않는다
    const sso=await context.newPage();const challenge='A'.repeat(43),state='state-0123456789abcdef';
    await sso.goto(base+'/sso/?role=owner&client=edu&redirect_uri='+encodeURIComponent('https://logincj74-bit.github.io/icheong-edu/sso.html')+'&state='+state+'&code_challenge='+challenge);
    await sso.waitForURL('https://logincj74-bit.github.io/icheong-edu/sso.html#code='+'c'.repeat(64)+'&state='+state);
    await sso.goto(base+'/sso/?role=owner&client=edu&redirect_uri='+encodeURIComponent('https://evil.example/sso.html')+'&state='+state+'&code_challenge='+challenge);
    await sso.locator('[data-sso-home]').waitFor();assert.ok(sso.url().startsWith(base),'열린 리디렉션 없음');
    await sso.goto(base+'/sso/?role=member&client=trip&redirect_uri='+encodeURIComponent('https://trip.icheong.com/sso.html')+'&state='+state+'&code_challenge='+challenge);
    await sso.waitForURL('https://trip.icheong.com/sso.html#error=issue&state='+state);await sso.close();
    await context.unroute('https://atgduegsperebglquevq.supabase.co/**');await context.route('https://atgduegsperebglquevq.supabase.co/**',route=>route.abort());await visitor.reload();await visitor.getByRole('heading',{name:/이청\(以聽\)/}).waitFor();
    assert.deepEqual(errors,[]);console.log('PASS owner/member, ICHEONG ONE ID account settings, draft, concurrent conflict, safe preview, publish, card hide/order, restore, integrated device logout, SSO link routing and issue page, responsive widths and static fallback');
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
