const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

async function loadWardrobe() {
  const { current, items } = await window.nikki.portraits();
  const portraits = new Map();
  // 先解码整套立绘，换装时直接替换已就绪的图片，避免短暂空白。
  await Promise.all(items.map(async item => {
    const image = new Image();
    image.alt = '暖暖 · ' + item.name;
    image.draggable = false;
    image.src = item.url;
    await image.decode();
    const layer = document.createElement('div');
    layer.dataset.id = item.id;
    layer.style.setProperty('--portrait', 'url("' + image.src + '")');
    layer.append(image);
    portraits.set(item.id, layer);
  }));
  const stage = document.body;
  let visible = portraits.get(current);
  let incoming;
  let animation;
  stage.append(visible);

  function finish(image) {
    animation?.cancel();
    animation = null;
    incoming = null;
    visible = image;
    visible.className = '';
    stage.classList.remove('changing');
    stage.replaceChildren(visible);
    window.nikki.wearFinished(visible.dataset.id);
  }

  function wear(id) {
    const next = portraits.get(id);
    if (!next) return;
    if (reducedMotion.matches) return finish(next);
    // 反向切换时从当前帧折返，避免先跳到旧衣服或新衣服的完整画面。
    if (animation && (next === visible || next === incoming)) {
      if ((animation.playbackRate < 0) !== (next === visible)) animation.reverse();
      return;
    }
    if (animation) finish(incoming);
    if (next === visible) return;

    incoming = next;
    visible.className = 'outgoing';
    incoming.className = 'incoming';
    stage.append(incoming);
    stage.classList.add('changing');
    animation = stage.animate([
      { '--line': '-16%' },
      { '--line': '116%' }
    ], { duration: 760, easing: 'cubic-bezier(.3, .12, .42, 1)', fill: 'both' });
    const transition = animation;
    transition.onfinish = () => {
      if (animation === transition) finish(transition.playbackRate < 0 ? visible : incoming);
    };
  }

  window.nikki.onWear(wear);
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches && animation) finish(animation.playbackRate < 0 ? visible : incoming);
  });
  window.nikki.ready();
}

document.addEventListener('pointerdown', event => {
  if (event.button !== 0 || !event.isPrimary) return;
  // 换装结束会移除旧立绘，拖动期间由不变的容器保留指针捕获。
  document.body.setPointerCapture(event.pointerId);
  window.nikki.startDrag();
});
document.addEventListener('lostpointercapture', () => window.nikki.stopDrag());
loadWardrobe();
