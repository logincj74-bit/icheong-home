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
  } finally {await db.close();}
});
test('Frontend input rules reject unsafe links and retain 0 position',()=>{
  assert.equal(validateConfig(structuredClone(defaults)).background.x,50);
  for(const url of ['javascript:alert(1)','http://example.com/','https://u:p@example.com/','data:text/html,hello']) {
    const config=structuredClone(defaults);config.services[0].url=url;assert.throws(()=>validateConfig(config));
  }
  const config=structuredClone(defaults);config.background.x=0;assert.equal(validateConfig(config).background.x,0);
});
test('Server image signature, dimensions and metadata removal',()=>{
  // Minimal VP8 header for structural validation. Real decoding happens before upload.
  const bytes=new Uint8Array(30);bytes.set(Buffer.from('RIFF'));new DataView(bytes.buffer).setUint32(4,22,true);bytes.set(Buffer.from('WEBPVP8 '),8);new DataView(bytes.buffer).setUint32(16,10,true);bytes.set([0x9d,1,0x2a],23);new DataView(bytes.buffer).setUint16(26,12,true);new DataView(bytes.buffer).setUint16(28,10,true);
  assert.equal(cleanWebp(bytes,20).width,12);
  assert.throws(()=>cleanWebp(bytes,5));assert.throws(()=>cleanWebp(Buffer.from('<svg onload="alert(1)">'),2400));
  const tagged=new Uint8Array(42);tagged.set(bytes);tagged.set(Buffer.from('EXIF'),30);new DataView(tagged.buffer).setUint32(34,4,true);new DataView(tagged.buffer).setUint32(4,34,true);assert.equal(cleanWebp(tagged,20).bytes.length,30);
});
