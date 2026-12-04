// Separable Lanczos-3 in linear-light, premultiplied sRGB. Photo pixels are
// sampled directly into their final (possibly fractional) destination rectangle.
// A small row cache avoids a full floating-point intermediate image.
const linear = new Float32Array(256);
const encoded = new Uint8Array(65536);
for (let i = 0; i < 256; i++) {
  const v = i / 255;
  linear[i] = v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
}
for (let i = 0; i < encoded.length; i++) {
  const v = i / 65535;
  encoded[i] = Math.round(255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055));
}
const encode = (v) => encoded[Math.round(Math.max(0, Math.min(1, v)) * 65535)];
function lanczos(v) {
  v = Math.abs(v);
  if (v < 1e-8) return 1;
  if (v >= 3) return 0;
  return Math.sin(Math.PI * v) * Math.sin(Math.PI * v / 3) / (Math.PI * Math.PI * v * v / 3);
}
function axis(length, sourceLength, start, span, destinationStart, destinationSpan) {
  const scale = Math.max(1, span / destinationSpan);
  return Array.from({ length }, (_, pixel) => {
    const coverage = Math.max(0, Math.min(pixel + 1, destinationStart + destinationSpan) - Math.max(pixel, destinationStart));
    if (!coverage) return null;
    const center = start + (pixel + .5 - destinationStart) * span / destinationSpan - .5;
    const first = Math.ceil(center - 3 * scale), last = Math.floor(center + 3 * scale);
    const indices = [], weights = [];
    let sum = 0;
    for (let s = first; s <= last; s++) {
      const weight = lanczos((s - center) / scale);
      if (Math.abs(weight) < 1e-10) continue;
      indices.push(Math.max(0, Math.min(sourceLength - 1, s)));
      weights.push(weight); sum += weight;
    }
    return { indices, weights: weights.map(w => w / sum), coverage };
  });
}
self.onmessage = ({ data }) => {
  try {
    const { width, height, sourceWidth, sourceHeight, crop, destination } = data;
    const source = new Uint8ClampedArray(data.pixels);
    const output = new Uint8ClampedArray(width * height * 4);
    output.fill(255);
    const xs = axis(width, sourceWidth, crop.x, crop.width, destination.x, destination.width);
    const ys = axis(height, sourceHeight, crop.y, crop.height, destination.y, destination.height);
    const activeX = xs.flatMap((v, i) => v ? [i] : []);
    const cache = new Map();
    function horizontal(y) {
      if (cache.has(y)) return cache.get(y);
      const row = new Float32Array(width * 4);
      for (const x of activeX) {
        const taps = xs[x];
        let r = 0, g = 0, b = 0, a = 0;
        for (let k = 0; k < taps.indices.length; k++) {
          const index = (y * sourceWidth + taps.indices[k]) * 4;
          const alphaWeight = source[index + 3] / 255 * taps.weights[k];
          r += linear[source[index]] * alphaWeight;
          g += linear[source[index + 1]] * alphaWeight;
          b += linear[source[index + 2]] * alphaWeight;
          a += alphaWeight;
        }
        row[x * 4] = r; row[x * 4 + 1] = g; row[x * 4 + 2] = b; row[x * 4 + 3] = a;
      }
      cache.set(y, row);
      return row;
    }
    for (let y = 0; y < height; y++) {
      const taps = ys[y];
      if (!taps) continue;
      const needed = new Set(taps.indices);
      for (const key of cache.keys()) if (!needed.has(key)) cache.delete(key);
      const rows = taps.indices.map(horizontal);
      for (const x of activeX) {
        const i = x * 4;
        let r = 0, g = 0, b = 0, a = 0;
        for (let k = 0; k < rows.length; k++) {
          const row = rows[k], w = taps.weights[k];
          r += row[i] * w; g += row[i + 1] * w; b += row[i + 2] * w; a += row[i + 3] * w;
        }
        const coverage = xs[x].coverage * taps.coverage;
        const alpha = Math.max(0, Math.min(1, a));
        // Composite onto the same white background used by preview and PNG/JPG.
        const white = 1 - alpha * coverage;
        const target = (y * width + x) * 4;
        output[target] = encode(Math.max(0, Math.min(alpha, r)) * coverage + white);
        output[target + 1] = encode(Math.max(0, Math.min(alpha, g)) * coverage + white);
        output[target + 2] = encode(Math.max(0, Math.min(alpha, b)) * coverage + white);
      }
    }
    self.postMessage({ pixels: output.buffer, width, height }, [output.buffer]);
  } catch (error) { self.postMessage({ error: error.message || '照片重采样失败' }); }
};
