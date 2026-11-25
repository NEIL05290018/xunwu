import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {displayImage, isSampleImage} from '../src/main/resources/static/js/product-media.js';

const seed = JSON.parse(await readFile(new URL('../src/main/resources/demo-seed.json', import.meta.url), 'utf8'));

test('every legacy seed image resolves to an actual local photograph', async () => {
  for (const entry of seed.product_images) {
    const product = seed.products.find(p => p.product_id === entry.product_id);
    const path = displayImage(entry.image_url, product);
    assert.match(path, /^\/assets\/photos\/[a-z-]+\.jpg$/);
    const bytes = await readFile(new URL('../src/main/resources/static' + path, import.meta.url));
    assert.ok(bytes.length > 1000, path);
    assert.equal(bytes[0], 0xff, path);
    assert.equal(bytes[1], 0xd8, path);
    assert.ok(isSampleImage(entry.image_url, product));
  }
});

test('backpack and tote use different photographs despite the shared legacy path', () => {
  assert.equal(displayImage('/assets/bag.svg', {title: '双肩背包'}), '/assets/photos/backpack.jpg');
  assert.equal(displayImage('/assets/bag.svg', {title: '轻便帆布托特包'}), '/assets/photos/tote.jpg');
});

test('a newly published item without a photo has a neutral placeholder', () => {
  assert.equal(displayImage('/assets/bag.svg', {title: '新发布的台灯'}), '/assets/placeholder.svg');
  assert.equal(displayImage(null), '/assets/placeholder.svg');
});

test('uploaded image data is preserved exactly', () => {
  const uploaded = 'data:image/png;base64,iVBORw0KGgo=';
  assert.equal(displayImage(uploaded, {title: '双肩背包'}), uploaded);
  assert.equal(isSampleImage(uploaded), false);
  assert.equal(displayImage('/assets/my-upload.jpg'), '/assets/my-upload.jpg');
});

test('display and edit image values remain separate in the API store', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async path => new Response(JSON.stringify(
    path === '/api/auth/session'
      ? {role: 'USER', user_id: 1, nickname: '测试用户', csrf: 'test-token'}
      : structuredClone(seed)), {status: 200});
  try {
    const store = await import('../src/main/resources/static/js/store.js');
    await store.initialize();
    assert.deepEqual(store.editableImages(101), ['/assets/keyboard.svg', '/assets/keyboard-detail.svg']);
    assert.deepEqual(store.images(101), ['/assets/photos/keyboard.jpg', '/assets/photos/keyboard-detail.jpg']);
    assert.equal(store.sampleImage(101), true);
    assert.equal(store.image(999999), '/assets/placeholder.svg');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
