const $ = (id) => document.getElementById(id);
const canvas = $('preview');
const ctx = canvas.getContext('2d');
const state = { photos: [], current: null, portrait: false, grid: false, working: false };
const editDefaults = () => ({ zoom: 1, x: 0, y: 0, rotation: 0, flip: false });
const pad = (n) => String(n).padStart(2, '0');
const now = new Date();
$('stamp-date').value = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
$('stamp-time').value = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
let toastTimer;
let decoderPromise;

function toast(message, error = false) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').classList.toggle('error', error);
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, error ? 6500 : 3800);
}

function busy(active, text = '正在处理照片…') {
  state.working = active;
  $('busy-text').textContent = text;
  $('busy').hidden = !active;
  $('download-button').disabled = active || !state.current;
  $('file-input').disabled = active;
  $('upload-zone').setAttribute('aria-disabled', String(active));
  $('photo-list').setAttribute('aria-busy', String(active));
}

function decodeImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('浏览器无法解码这张图片')); };
    image.src = url;
  });
}

async function loadDecoder() {
  if (!decoderPromise) {
    decoderPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = './assets/heic-to.js';
      script.onload = () => typeof window.HeicTo === 'function' ? resolve(window.HeicTo) : reject(new Error('HEIC 解码器初始化失败'));
      script.onerror = () => reject(new Error('无法加载本地 HEIC 解码器，请检查项目文件是否完整'));
      document.head.appendChild(script);
    }).catch((error) => { decoderPromise = null; throw error; });
  }
  return decoderPromise;
}

async function isHeif(file) {
  if (/\.(heic|heif|hif)$/i.test(file.name) || /image\/(heic|heif)/i.test(file.type)) return true;
  const bytes = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  const signature = String.fromCharCode(...bytes);
  return signature.includes('ftyp') && /heic|heix|hevc|hevx|mif1|msf1/.test(signature);
}

async function openFiles(files) {
  if (state.working || !files.length) return;
  busy(true);
  let added = 0;
  const errors = [];
  try {
    // Sequential decoding limits memory use on phones.
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (file.size > 60 * 1024 * 1024) { errors.push(`${file.name} 超过 60 MB`); continue; }
      if (state.photos.length >= 30) { errors.push('最多同时添加 30 张照片'); break; }
      $('busy-text').textContent = files.length > 1 ? `正在载入照片 ${i + 1} / ${files.length}…` : '正在载入照片…';
      try {
        let image;
        try { image = await decodeImage(file); }
        catch (originalError) {
          if (!(await isHeif(file))) throw originalError;
          $('busy-text').textContent = '正在本地转换 HEIC，稍等片刻…';
          const convert = await loadDecoder();
          const blob = await convert({ blob: file, type: 'image/jpeg', quality: 1 });
          image = await decodeImage(blob);
        }
        if (image.naturalWidth * image.naturalHeight > 100_000_000) throw new Error('照片像素过大，请缩小到 1 亿像素以内');
        // Keep an edit-sized image. It covers the maximum 3960px export without
        // retaining huge phone panoramas in the browser's decoded-image cache.
        const maxSide = 6000;
        const sourceWidth = image.naturalWidth, sourceHeight = image.naturalHeight;
        const ratio = Math.min(1, maxSide / Math.max(sourceWidth, sourceHeight));
        const source = document.createElement('canvas');
        source.width = Math.round(sourceWidth * ratio);
        source.height = Math.round(sourceHeight * ratio);
        const sourceContext = source.getContext('2d');
        sourceContext.imageSmoothingQuality = 'high';
        sourceContext.drawImage(image, 0, 0, source.width, source.height);
        const thumb = document.createElement('canvas');
        thumb.width = 112; thumb.height = 84;
        const thumbContext = thumb.getContext('2d');
        const thumbScale = Math.max(112 / source.width, 84 / source.height);
        thumbContext.drawImage(source, (112 - source.width * thumbScale) / 2, (84 - source.height * thumbScale) / 2, source.width * thumbScale, source.height * thumbScale);
        const photo = { id: crypto.randomUUID(), name: file.name, image: source, width: source.width, height: source.height, sourceWidth, sourceHeight, thumbnail: thumb.toDataURL('image/jpeg', .75), edit: editDefaults(), demo: false };
        state.photos.push(photo);
        state.current = photo;
        added++;
      } catch (error) {
        console.warn('Photo decoding failed:', error.message);
        errors.push(`${file.name}：无法读取，文件可能损坏或编码不受支持`);
      }
      await new Promise(requestAnimationFrame);
    }
    refreshList();
    syncEditControls();
    render();
  } finally {
    busy(false);
    $('file-input').value = '';
  }
  if (errors.length) toast(`${added ? `已添加 ${added} 张。` : ''}${errors.slice(0, 2).join('；')}${errors.length > 2 ? `；另有 ${errors.length - 2} 项未能添加` : ''}`, true);
  else if (added) toast(`已添加 ${added} 张照片，拖动画面调整构图`);
}

function refreshList() {
  // Reconcile the list without replacing any user files or stored image data.
  $('photo-list').replaceChildren();
  $('photo-count').textContent = pad(state.photos.length);
  for (const photo of state.photos) {
    const button = document.createElement('button');
    button.className = `photo-item${photo === state.current ? ' selected' : ''}`;
    button.setAttribute('aria-pressed', String(photo === state.current));
    button.title = photo.name;
    const img = new Image(); img.src = photo.thumbnail; img.alt = '';
    const label = document.createElement('div');
    const name = document.createElement('strong'); name.textContent = photo.name;
    const details = document.createElement('small'); details.textContent = photo.demo ? '示例照片 · 试试拖动' : `${photo.sourceWidth} × ${photo.sourceHeight}`;
    label.append(name, details); button.append(img, label);
    if (photo === state.current) {
      const check = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      check.setAttribute('class', 'icon'); check.innerHTML = '<use href="#i-check"/>';
      button.append(check);
    }
    button.addEventListener('click', () => {
      if (state.working) return;
      state.current = photo; refreshList(); syncEditControls(); render();
    });
    $('photo-list').append(button);
  }
}

function dimensions(width = 1980) {
  const height = width * 62 / 99;
  return state.portrait ? [height, width] : [width, height];
}

function imageGeometry(width, height) {
  const photo = state.current;
  const rotated = photo.edit.rotation % 180 !== 0;
  const rw = rotated ? photo.height : photo.width;
  const rh = rotated ? photo.width : photo.height;
  const scale = Math.max(width / rw, height / rh) * photo.edit.zoom;
  return { scale, boundX: Math.max(0, (rw * scale / width - 1) / 2), boundY: Math.max(0, (rh * scale / height - 1) / 2) };
}

function constrain() {
  if (!state.current) return;
  const edit = state.current.edit;
  const [w, h] = dimensions();
  const { boundX, boundY } = imageGeometry(w, h);
  edit.x = Math.max(-boundX, Math.min(boundX, edit.x));
  edit.y = Math.max(-boundY, Math.min(boundY, edit.y));
}

function stampText() {
  const value = $('stamp-date').value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const [year, month, day] = value.split('-');
  let text;
  switch ($('stamp-format').value) {
    case 'YMD': text = `${year}.${month}.${day}`; break;
    case 'YMD2': text = `${year.slice(-2)}.${month}.${day}`; break;
    case 'MDY': text = `${month}/${day}/${year}`; break;
    default: text = `${day}/${month}/${year}`;
  }
  if ($('show-time').checked && $('stamp-time').value) text += ` ${$('stamp-time').value}`;
  return text;
}

// Seven-segment paths keep preview and exported date lettering identical on
// every OS, without depending on an installed or externally hosted font.
const segments = {
  a: [[.15,.03],[.76,.03],[.84,.10],[.75,.17],[.18,.17],[.10,.10]],
  b: [[.80,.12],[.88,.19],[.84,.45],[.76,.50],[.70,.44],[.74,.21]],
  c: [[.75,.53],[.83,.58],[.79,.87],[.70,.94],[.64,.86],[.68,.61]],
  d: [[.11,.86],[.63,.86],[.70,.94],[.62,1],[.08,1],[.02,.94]],
  e: [[.07,.53],[.14,.60],[.10,.84],[.02,.91],[-.03,.83],[.01,.60]],
  f: [[.13,.13],[.20,.20],[.16,.43],[.08,.49],[.02,.42],[.06,.20]],
  g: [[.15,.45],[.68,.45],[.76,.52],[.67,.59],[.13,.59],[.06,.52]],
};
const digits = { 0:'abcdef',1:'bc',2:'abged',3:'abgcd',4:'fgbc',5:'afgcd',6:'afgecd',7:'abc',8:'abcdefg',9:'abfgcd' };
const advance = (character) => /\d/.test(character) ? 1.05 : character === ' ' ? .55 : .55;
const textWidth = (text, height) => [...text].reduce((total, ch) => total + advance(ch), 0) * height * .62;

function drawLettering(context, text, x, y, height, glow = true) {
  context.save();
  context.fillStyle = '#ffac46';
  context.shadowColor = '#ff7526';
  context.shadowBlur = glow ? height * .105 : 0;
  const unit = height * .62;
  for (const ch of text) {
    if (digits[ch]) {
      for (const name of digits[ch]) {
        context.beginPath();
        segments[name].forEach(([px, py], index) => index ? context.lineTo(x + px * unit, y + py * height) : context.moveTo(x + px * unit, y + py * height));
        context.closePath(); context.fill();
      }
    } else if (ch === '/') {
      context.beginPath(); context.moveTo(x+.42*unit,y+.05*height); context.lineTo(x+.52*unit,y+.07*height); context.lineTo(x+.09*unit,y+.97*height); context.lineTo(x-.02*unit,y+.95*height); context.closePath(); context.fill();
    } else if (ch === '.' || ch === ':') {
      const dot = (dy) => { context.beginPath(); context.arc(x + unit*.18, y + dy*height, height*.065, 0, Math.PI*2); context.fill(); };
      if (ch === ':') { dot(.36); dot(.74); } else dot(.92);
    }
    x += advance(ch) * unit;
  }
  context.restore();
}

function compensationScale() {
  return $('bleed-enabled').checked ? Number($('bleed-scale').value) / 100 : 1;
}

function updateCompensationControls() {
  const enabled = $('bleed-enabled').checked;
  const percent = Number($('bleed-scale').value);
  $('bleed-options').disabled = !enabled;
  $('bleed-scale-value').value = `${percent.toFixed(1)}%`;
  $('bleed-margin-note').textContent = `四周每边留白约 ${((100 - percent) / 2).toFixed(2)}%`;
  updateExportNote();
  render();
}

function updateExportNote() {
  const framed = $('export-frame').checked;
  const compensated = $('bleed-enabled').checked;
  $('export-note').textContent = framed
    ? (compensated ? '含补偿与分享白边；打印时请关闭分享白边' : '包含相纸白边，适合收藏与分享')
    : (compensated ? `含出血补偿 · 照片尺寸 ${Number($('bleed-scale').value).toFixed(1)}%` : '仅导出成像区，不含预览白边');
}

function paintPhoto(context, width, height, withStamp = true) {
  // Scale the complete composition, including its date, into the unchanged
  // WIDE canvas. Clip after scaling so zoomed photos cannot cover the padding.
  const factor = compensationScale();
  context.save();
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.translate(width * (1 - factor) / 2, height * (1 - factor) / 2);
  context.scale(factor, factor);
  context.beginPath(); context.rect(0, 0, width, height); context.clip();
  paintComposition(context, width, height, withStamp);
  context.restore();
}

function paintComposition(context, width, height, withStamp = true) {
  context.save();
  context.fillStyle = '#fff'; context.fillRect(0, 0, width, height);
  const photo = state.current;
  if (photo) {
    const edit = photo.edit;
    const { scale } = imageGeometry(width, height);
    context.save();
    context.translate(width / 2 + edit.x * width, height / 2 + edit.y * height);
    context.scale(scale, scale);
    context.scale(edit.flip ? -1 : 1, 1);
    context.rotate(edit.rotation * Math.PI / 180);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(photo.image, -photo.width/2, -photo.height/2);
    context.restore();
  }
  if (withStamp && $('stamp-enabled').checked) {
    const text = stampText();
    const heightUnit = Math.min(width, height) * .035 * Number($('stamp-size').value);
    const fitted = Math.min(heightUnit, width * .78 / Math.max(1, textWidth(text, 1)));
    drawLettering(context, text, width * .953 - textWidth(text, fitted), height * .938 - fitted, fitted);
  }
  context.restore();
}

function render() {
  constrain();
  const [w, h] = dimensions(1188);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  paintPhoto(ctx, w, h);
  const inset = `${(1 - compensationScale()) * 50}%`;
  $('grid-overlay').style.inset = inset;
  const sample = $('stamp-sample');
  const sc = sample.getContext('2d'); sc.clearRect(0, 0, sample.width, sample.height);
  const text = stampText();
  const size = Math.min(29, 465 / Math.max(1, textWidth(text, 1)));
  drawLettering(sc, text, (sample.width - textWidth(text, size)) / 2, (sample.height - size) / 2, size);
  if (state.current) {
    const photo = state.current;
    $('file-info').textContent = `${photo.demo ? '示例照片' : photo.name} · ${photo.sourceWidth} × ${photo.sourceHeight} px`;
    const [ow, oh] = dimensions(Number($('export-size').value));
    const { scale } = imageGeometry(ow, oh);
    $('resolution-note').textContent = scale * compensationScale() > 1.02 ? '当前构图会放大原图像素' : '画面已就绪';
  }
}

function syncEditControls() {
  const edit = state.current?.edit || editDefaults();
  $('zoom').value = edit.zoom;
  $('zoom-value').value = `${Math.round(edit.zoom * 100)}%`;
  $('flip-button').setAttribute('aria-pressed', String(edit.flip));
  $('download-button').disabled = !state.current || state.working;
}

function zoomTo(value) {
  if (!state.current || state.working) return;
  const edit = state.current.edit;
  const previous = edit.zoom;
  edit.zoom = Math.max(1, Math.min(4, value));
  edit.x *= edit.zoom / previous; edit.y *= edit.zoom / previous;
  syncEditControls(); render();
}

function setOrientation(portrait) {
  state.portrait = portrait;
  $('landscape').classList.toggle('selected', !portrait);
  $('portrait').classList.toggle('selected', portrait);
  $('landscape').setAttribute('aria-pressed', String(!portrait));
  $('portrait').setAttribute('aria-pressed', String(portrait));
  $('film').classList.toggle('portrait', portrait);
  $('ratio-label').textContent = portrait ? 'WIDE / 62:99' : 'WIDE / 99:62';
  $('ratio-note').textContent = portrait ? '62 : 99 · 竖向构图，打印时旋转照片' : '99 : 62 · 适配 WIDE 相纸成像区';
  for (const option of $('export-size').options) {
    const width = Number(option.value), height = width * 62 / 99;
    option.textContent = portrait ? `${height} × ${width} px` : `${width} × ${height} px`;
  }
  render();
}

function validateStamp() {
  if (!$('stamp-enabled').checked) return true;
  if (!$('stamp-date').checkValidity() || !$('stamp-date').value) { $('stamp-date').reportValidity(); return false; }
  if ($('show-time').checked && !$('stamp-time').checkValidity()) { $('stamp-time').reportValidity(); return false; }
  return true;
}

async function downloadPhoto() {
  if (!state.current || state.working || !validateStamp()) return;
  busy(true, '正在生成照片…');
  try {
    await new Promise(requestAnimationFrame);
    const [width, height] = dimensions(Number($('export-size').value));
    const framed = $('export-frame').checked;
    const output = document.createElement('canvas');
    const margin = Math.round(Math.min(width, height) * 4.5 / 62);
    const lower = Math.round(Math.min(width, height) * 19.5 / 62);
    output.width = width + (framed ? margin * 2 : 0);
    output.height = height + (framed ? margin + lower : 0);
    const out = output.getContext('2d');
    out.fillStyle = '#fafaf5'; out.fillRect(0, 0, output.width, output.height);
    out.save();
    if (framed) out.translate(margin, margin);
    out.beginPath(); out.rect(0, 0, width, height); out.clip();
    paintPhoto(out, width, height);
    out.restore();
    const format = $('export-format').value;
    const blob = await new Promise((resolve) => output.toBlob(resolve, format, .98));
    if (!blob) throw new Error('无法生成图片，请尝试更小的输出尺寸');
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    const base = state.current.name.replace(/\.[^.]+$/, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 100);
    const bleedSuffix = $('bleed-enabled').checked ? `_bleed-${$('bleed-scale').value.replace('.', 'p')}` : '';
    link.href = url; link.download = `${base}_WIDE${bleedSuffix}${framed ? '_frame' : ''}_${output.width}x${output.height}.${format === 'image/png' ? 'png' : 'jpg'}`;
    document.body.append(link); link.click();
    // Keep the download URL alive long enough for Safari to start saving.
    setTimeout(() => { URL.revokeObjectURL(url); link.remove(); }, 60000);
    toast(`照片已生成 · ${output.width} × ${output.height} px`);
  } catch (error) { toast(error.message || '导出失败，请尝试较小尺寸', true); }
  finally { busy(false); }
}

$('file-input').addEventListener('change', (event) => openFiles([...event.target.files]));
$('upload-zone').addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); if (!state.working) $('file-input').click(); } });
window.addEventListener('dragover', (event) => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); $('upload-zone').classList.add('dragover'); } });
window.addEventListener('dragleave', (event) => { if (!event.relatedTarget) $('upload-zone').classList.remove('dragover'); });
window.addEventListener('drop', (event) => { event.preventDefault(); $('upload-zone').classList.remove('dragover'); openFiles([...event.dataTransfer.files]); });
$('zoom').addEventListener('input', (event) => zoomTo(Number(event.target.value)));
$('zoom-in').addEventListener('click', () => zoomTo((state.current?.edit.zoom || 1) + .1));
$('zoom-out').addEventListener('click', () => zoomTo((state.current?.edit.zoom || 1) - .1));
$('rotate-button').addEventListener('click', () => { if (state.current) { const edit = state.current.edit; edit.rotation = (edit.rotation + 90) % 360; edit.x = 0; edit.y = 0; render(); } });
$('flip-button').addEventListener('click', () => { if (state.current) { state.current.edit.flip = !state.current.edit.flip; syncEditControls(); render(); } });
$('reset-button').addEventListener('click', () => { if (state.current) { state.current.edit = editDefaults(); syncEditControls(); render(); toast('已重置当前照片构图'); } });
$('grid-button').addEventListener('click', () => { state.grid = !state.grid; $('grid-overlay').hidden = !state.grid; $('grid-button').setAttribute('aria-pressed', String(state.grid)); });
$('landscape').addEventListener('click', () => setOrientation(false));
$('portrait').addEventListener('click', () => setOrientation(true));
$('stamp-enabled').addEventListener('change', () => { $('stamp-options').disabled = !$('stamp-enabled').checked; render(); });
for (const id of ['stamp-date', 'stamp-time', 'stamp-format', 'stamp-size']) $(id).addEventListener('input', () => {
  $('stamp-size-value').value = Number($('stamp-size').value) === 1 ? '标准' : `${Math.round(Number($('stamp-size').value) * 100)}%`;
  render();
});
$('show-time').addEventListener('change', () => { $('stamp-time').hidden = !$('show-time').checked; render(); });
$('export-size').addEventListener('change', render);
$('export-frame').addEventListener('change', updateExportNote);
$('bleed-enabled').addEventListener('change', updateCompensationControls);
$('bleed-scale').addEventListener('input', updateCompensationControls);
$('bleed-preset').addEventListener('click', () => { $('bleed-scale').value = '88.5'; updateCompensationControls(); });
$('download-button').addEventListener('click', downloadPhoto);
$('help-button').addEventListener('click', () => $('help-dialog').showModal());
$('close-help').addEventListener('click', () => $('help-dialog').close());
$('help-dialog').addEventListener('click', (event) => { if (event.target === $('help-dialog')) { const rect = event.target.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) event.target.close(); } });

const pointers = new Map();
let gesture;
function startGesture() {
  if (!state.current) return;
  const points = [...pointers.values()];
  if (points.length === 1) gesture = { ...points[0], panX: state.current.edit.x, panY: state.current.edit.y };
  else if (points.length >= 2) gesture = { distance: Math.hypot(points[1].x-points[0].x, points[1].y-points[0].y), zoom: state.current.edit.zoom, panX: state.current.edit.x, panY: state.current.edit.y, x: (points[0].x+points[1].x)/2, y: (points[0].y+points[1].y)/2 };
}
canvas.addEventListener('pointerdown', (event) => { if (!state.current || state.working) return; canvas.setPointerCapture(event.pointerId); pointers.set(event.pointerId, {x:event.clientX,y:event.clientY}); startGesture(); });
canvas.addEventListener('pointermove', (event) => {
  if (!pointers.has(event.pointerId) || !state.current || !gesture) return;
  pointers.set(event.pointerId, {x:event.clientX,y:event.clientY});
  const rect = canvas.getBoundingClientRect();
  const factor = compensationScale();
  const points = [...pointers.values()];
  if (points.length >= 2 && gesture.distance) {
    const distance = Math.hypot(points[1].x-points[0].x,points[1].y-points[0].y);
    state.current.edit.zoom = Math.max(1,Math.min(4,gesture.zoom*distance/Math.max(gesture.distance,1)));
    state.current.edit.x = gesture.panX + ((points[0].x+points[1].x)/2-gesture.x)/(rect.width*factor);
    state.current.edit.y = gesture.panY + ((points[0].y+points[1].y)/2-gesture.y)/(rect.height*factor);
    syncEditControls();
  } else if (points.length === 1) {
    state.current.edit.x = gesture.panX+(event.clientX-gesture.x)/(rect.width*factor);
    state.current.edit.y = gesture.panY+(event.clientY-gesture.y)/(rect.height*factor);
  }
  render();
});
const endPointer = (event) => { pointers.delete(event.pointerId); gesture = null; if (pointers.size) startGesture(); };
canvas.addEventListener('pointerup',endPointer); canvas.addEventListener('pointercancel',endPointer); canvas.addEventListener('lostpointercapture',endPointer);
canvas.addEventListener('wheel', (event) => { if (!state.current) return; event.preventDefault(); zoomTo(state.current.edit.zoom * Math.exp(-event.deltaY*.001)); }, {passive:false});
canvas.addEventListener('keydown', (event) => {
  if (!state.current) return;
  const directions = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
  if (!directions[event.key]) return;
  event.preventDefault();
  const [x,y] = directions[event.key], amount = event.shiftKey ? .025 : .004;
  state.current.edit.x += x*amount; state.current.edit.y += y*amount; render();
});

async function init() {
  try {
    const response = await fetch('./assets/demo.jpg');
    if (!response.ok) throw new Error('示例照片无法载入');
    const image = await decodeImage(await response.blob());
    const photo = {id:'demo',name:'山湖之间',image,width:image.naturalWidth,height:image.naturalHeight,sourceWidth:image.naturalWidth,sourceHeight:image.naturalHeight,thumbnail:'./assets/demo.jpg',edit:editDefaults(),demo:true};
    state.photos.unshift(photo);
    if (!state.current) state.current = photo;
    refreshList(); syncEditControls(); render();
  } catch {
    $('file-info').textContent = '添加一张照片，开始创作'; render();
  }
}
render(); init();
