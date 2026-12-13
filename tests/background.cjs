// 홈페이지 배경 깜빡임 방지 검사: 옛 기본 사진·빈 화면 없이 보관된 배경을 바로 보여 주고, 새 배경은 다 받은 뒤 바꾼다.
const {chromium,webkit}=require('playwright');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');

(async()=>{
  const {defaults}=await import('../home-config.js');
  const api='https://atgduegsperebglquevq.supabase.co';
  const photos={d1:'hero-720.jpg',m1:'hero-720.jpg',d2:'og.jpg',m2:'og.jpg'};
  let asset={desktop_path:'d1',mobile_path:'m1'},rpcDelay=0,downloads=0,signs=0;
  const server=http.createServer((req,res)=>{
    const name=req.url.split('?')[0];const file=path.join(process.cwd(),name.endsWith('/')?name+'index.html':name);
    if(!file.startsWith(process.cwd())||!fs.existsSync(file)){res.statusCode=404;return res.end();}
    res.setHeader('Content-Type',name.endsWith('.js')?'text/javascript':name.endsWith('.webp')?'image/webp':'text/html');res.end(fs.readFileSync(file));
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${server.address().port}`;
  const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch({executablePath:process.env.CHROME_PATH||undefined});
  try{
    const context=await browser.newContext({viewport:{width:390,height:844}});
    const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*'};
    await context.route(api+'/**',async route=>{
      const req=route.request(),url=new URL(req.url());
      if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
      if(url.pathname==='/rest/v1/rpc/home_public_read'){
        if(rpcDelay)await new Promise(r=>setTimeout(r,rpcDelay));
        return route.fulfill({headers:cors,contentType:'application/json',body:JSON.stringify({version:1,config:defaults,published_at:new Date().toISOString(),asset:{...asset}})});
      }
      if(url.pathname.startsWith('/storage/v1/object/sign/')&&req.method()==='POST'){signs++;
        const p=url.pathname.split('/').pop();return route.fulfill({headers:cors,contentType:'application/json',body:JSON.stringify({signedURL:`/object/sign/home-images/${p}?token=t${signs}`})});}
      if(url.pathname.startsWith('/storage/v1/object/sign/')){downloads++;
        return route.fulfill({headers:cors,contentType:'image/jpeg',body:fs.readFileSync(photos[url.pathname.split('/').pop()])});}
      return route.fulfill({status:404,headers:cors,body:''});
    });
    // 화면에 쓰인 배경 값을 모두 기록 (첫 화면의 bg-pending 여부 포함)
    await context.addInitScript(()=>{
      window.bgLog=[];
      document.addEventListener('DOMContentLoaded',()=>window.bgLog.push('pending:'+document.documentElement.classList.contains('bg-pending')));
      const set=CSSStyleDeclaration.prototype.setProperty;
      CSSStyleDeclaration.prototype.setProperty=function(name,value,...rest){if(name==='--home-mobile-image')window.bgLog.push(value);return set.call(this,name,value,...rest);};
    });
    const page=await context.newPage();const bg=()=>page.evaluate(()=>document.documentElement.style.getPropertyValue('--home-mobile-image'));
    // 첫 방문: 사진을 다 받은 뒤(blob) 한 번만 바꾼다. 서명 주소로 먼저 바꿔 빈 화면을 만들지 않는다.
    await page.goto(base+'/');await page.waitForFunction(()=>document.documentElement.style.getPropertyValue('--home-mobile-image').includes('blob:'));
    let log=await page.evaluate(()=>window.bgLog);
    assert.equal(log[0],'pending:false','처음엔 보관된 배경 없음');
    assert.ok(log.slice(1).every(v=>v.includes('blob:')),'다 받은 사진으로만 교체: '+log.join(' | '));
    assert.equal(downloads,2);console.log('PASS 첫 방문: 다 받은 뒤 한 번에 교체');
    // 재방문 + 느린 서버: 기본 겨울 사진 대신 보관된 배경을 바로 보여 주고, 같은 배경이면 다시 받지 않는다.
    rpcDelay=3000;const before=downloads;
    await page.reload();
    log=await page.evaluate(()=>window.bgLog);assert.equal(log[0],'pending:true','기본 겨울 사진 가림');
    await page.waitForFunction(()=>document.documentElement.style.getPropertyValue('--home-mobile-image').includes('blob:')&&!document.documentElement.classList.contains('bg-pending'),null,{timeout:1500})
      .catch(async e=>{console.log('DIAG',JSON.stringify(await page.evaluate(async()=>({log:window.bgLog,pending:document.documentElement.className,style:document.documentElement.getAttribute('style'),meta:localStorage.getItem('icheong-home-bg'),
        caches:!!window.caches,keys:window.caches?(await (await caches.open('icheong-home-bg-v1')).keys()).map(r=>r.url):null,secure:isSecureContext}))));throw e;});
    const saved=await bg();
    await page.waitForFunction(v=>document.documentElement.dataset.homeVersion==='1',null,{timeout:8000});
    assert.equal(await bg(),saved,'같은 배경이면 바꾸지 않음');assert.equal(downloads,before,'다시 받지 않음');
    console.log('PASS 재방문: 서버 응답 전 보관된 배경 즉시 표시, 같은 배경 재다운로드 없음');
    // 새 배경 공개: 보관된 배경 → 새 사진(다 받은 뒤)으로 한 번만 교체
    asset={desktop_path:'d2',mobile_path:'m2'};rpcDelay=0;
    await page.reload();
    await page.waitForFunction(()=>document.documentElement.dataset.homeVersion==='1',null,{timeout:8000});
    log=await page.evaluate(()=>window.bgLog);
    assert.ok(log.slice(1).every(v=>v.includes('blob:')),'중간 서명 주소 없음: '+log.join(' | '));
    assert.equal(downloads,before+2);assert.equal(log.at(-1),await bg(),'마지막 기록이 현재 배경');
    console.log('PASS 새 배경: 다 받은 뒤 교체, 중간 빈 화면 없음');
    // 관리자 미리보기는 가리지 않는다
    const preview=await context.newPage();await preview.goto(base+'/?admin-preview=1');
    assert.equal(await preview.evaluate(()=>document.documentElement.classList.contains('bg-pending')),false);
    console.log('PASS 관리자 미리보기 영향 없음');
  }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exit(1);});
