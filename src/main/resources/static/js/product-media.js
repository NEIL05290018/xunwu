// 旧示例数据继续保存原来的资源路径，在展示层映射到本地摄影素材。
// 用户上传的 Data URL 原样显示；编辑时仍提交原值，兼容后端图片校验。
const photos = Object.freeze({
  'keyboard.svg': 'keyboard.jpg', 'keyboard-detail.svg': 'keyboard-detail.jpg',
  'monitor.svg': 'monitor.jpg', 'book.svg': 'book.jpg',
  'headphones.svg': 'headphones.jpg', 'mouse.svg': 'mouse.jpg',
  'router.svg': 'router.jpg', 'camera.svg': 'camera.jpg',
  'lamp.svg': 'lamp.jpg', 'bike.svg': 'bike.jpg',
  'speaker.svg': 'speaker.jpg', 'coffee.svg': 'coffee.jpg'
});

export function displayImage(source, product = {}) {
  if (source === '/assets/bag.svg') {
    if (/背包|双肩/.test(product.title || '')) return '/assets/photos/backpack.jpg';
    if (/托特|帆布|手提/.test(product.title || '')) return '/assets/photos/tote.jpg';
    return '/assets/placeholder.svg';
  }
  const file = source?.startsWith('/assets/') && photos[source.slice(8)];
  return file ? `/assets/photos/${file}` : source || '/assets/placeholder.svg';
}

export function isSampleImage(source, product) {
  return displayImage(source, product).startsWith('/assets/photos/');
}
