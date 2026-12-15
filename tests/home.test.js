import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {defaults,validateConfig} from '../home-config.js';
import {cleanWebp} from '../supabase/functions/home-image/webp.js';

test('Homepage schema, privilege checks, snapshots, conflict and image access', async()=>{
  const db=new PGlite();
  try {
    await db.exec(fs.readFileSync('supabase/tests/home_stub.sql','utf8'));
    await db.exec(fs.readFileSync('supabase/migrations/20261213001512_home_content_management.sql','utf8'));
    await db.exec(fs.readFileSync('supabase/migrations/20261213020000_home_safe_updates.sql','utf8'));
    await db.exec(fs.readFileSync('supabase/tests/home_test.sql','utf8'));
    await db.exec(fs.readFileSync('supabase/migrations/20261215060000_home_radio_service.sql','utf8'));
    await db.exec(fs.readFileSync('supabase/tests/home_radio_test.sql','utf8'));
    const before=(await db.query('select count(*)::int n from public.home_publications')).rows[0].n;
    await db.exec(fs.readFileSync('supabase/migrations/20261215060000_home_radio_service.sql','utf8'));
    assert.equal((await db.query('select count(*)::int n from public.home_publications')).rows[0].n,before);
    await db.exec(fs.readFileSync('supabase/migrations/20261215150000_home_radio_cloudflare_url.sql','utf8'));
    await db.exec(fs.readFileSync('supabase/tests/home_radio_url_test.sql','utf8'));
    const afterUrl=(await db.query('select count(*)::int n from public.home_publications')).rows[0].n;
    assert.equal(afterUrl,before+1);
    await db.exec(fs.readFileSync('supabase/migrations/20261215150000_home_radio_cloudflare_url.sql','utf8'));
    assert.equal((await db.query('select count(*)::int n from public.home_publications')).rows[0].n,afterUrl);
  } finally {await db.close();}
});
test('Frontend input rules reject unsafe links and retain 0 position',()=>{
  assert.equal(validateConfig(structuredClone(defaults)).background.x,50);
  for(const url of ['javascript:alert(1)','http://example.com/','https://u:p@example.com/','data:text/html,hello']) {
    const config=structuredClone(defaults);config.services[0].url=url;assert.throws(()=>validateConfig(config));
  }
  assert.deepEqual(defaults.services.map(s=>s.id),['edu','trip','radio']);
  const legacy=structuredClone(defaults);legacy.services=legacy.services.filter(s=>s.id!=='radio');assert.equal(validateConfig(legacy).services.length,2);
  const unknown=structuredClone(defaults);unknown.services[2].id='other';assert.throws(()=>validateConfig(unknown));
  const config=structuredClone(defaults);config.background.x=0;assert.equal(validateConfig(config).background.x,0);
});
test('Server image signature, dimensions and metadata removal',()=>{
  // Minimal VP8 header for structural validation. Real decoding happens before upload.
  const bytes=new Uint8Array(30);bytes.set(Buffer.from('RIFF'));new DataView(bytes.buffer).setUint32(4,22,true);bytes.set(Buffer.from('WEBPVP8 '),8);new DataView(bytes.buffer).setUint32(16,10,true);bytes.set([0x9d,1,0x2a],23);new DataView(bytes.buffer).setUint16(26,12,true);new DataView(bytes.buffer).setUint16(28,10,true);
  assert.equal(cleanWebp(bytes,20).width,12);
  assert.throws(()=>cleanWebp(bytes,5));assert.throws(()=>cleanWebp(Buffer.from('<svg onload="alert(1)">'),2400));
  const tagged=new Uint8Array(42);tagged.set(bytes);tagged.set(Buffer.from('EXIF'),30);new DataView(tagged.buffer).setUint32(34,4,true);new DataView(tagged.buffer).setUint32(4,34,true);assert.equal(cleanWebp(tagged,20).bytes.length,30);
});

import {cleanJpeg} from '../supabase/functions/home-image/jpeg.js';
test('JPEG fallback validates dimensions and removes metadata',()=>{
const bytes=Uint8Array.from([255,216,255,225,0,6,1,2,3,4,255,192,0,11,8,0,10,0,12,1,1,17,0,255,218,0,8,1,1,0,0,63,0,7,255,0,8,255,217]);
const result=cleanJpeg(bytes,20);assert.equal(result.width,12);assert.equal(result.height,10);assert.equal(result.bytes.length,bytes.length-8);assert.throws(()=>cleanJpeg(bytes,5));assert.throws(()=>cleanJpeg(bytes.slice(0,-2),20));assert.throws(()=>cleanJpeg(Uint8Array.from([1,2,3]),20));
});
