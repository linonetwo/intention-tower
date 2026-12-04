import { cropRgba, alphaBounds } from './png-rgba.mjs';
const pixelRatio = 3;

export function isolated(image) {
  const { width, height, pixels } = image;
  const labels = new Int32Array(width * height);
  let label = 0, largest = 0, largestCount = 0;
  for (let start = 0; start < labels.length; start++) {
    if (labels[start] || pixels[start * 4 + 3] < 16) continue;
    const queue = [start]; labels[start] = ++label;
    for (let n = 0; n < queue.length; n++) {
      const i = queue[n], x = i % width, y = Math.floor(i / width);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, j = ny * width + nx;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height || labels[j] || pixels[j * 4 + 3] < 16) continue;
        labels[j] = label; queue.push(j);
      }
    }
    if (queue.length > largestCount) { largestCount = queue.length; largest = label; }
  }
  if (largestCount < 100) throw new Error('No substantial connected part in atlas cell');
  // Preserve low-alpha antialiasing within two pixels of the retained component.
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] === largest) continue;
    const x = i % width, y = Math.floor(i / width);
    let nearby = false;
    if (pixels[i * 4 + 3] < 16) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && nx < width && ny >= 0 && ny < height && labels[ny * width + nx] === largest) nearby = true;
    }
    if (!nearby) pixels.fill(0, i * 4, i * 4 + 4);
  }
  const b = alphaBounds(image);
  return { image: cropRgba(image, b.left, b.top, b.right - b.left + 1, b.bottom - b.top + 1), bounds: b, componentPixels: largestCount };
}

export function resize(image, width, height, preserveAspect) {
  const output = { width, height, pixels: Buffer.alloc(width * height * 4) };
  const padding = pixelRatio; // One skeleton unit, independent of texture resolution.
  const scale = Math.min((width - padding * 2) / image.width, (height - padding * 2) / image.height);
  const w = preserveAspect ? Math.max(1, Math.round(image.width * scale)) : width - padding * 2;
  const h = preserveAspect ? Math.max(1, Math.round(image.height * scale)) : height - padding * 2;
  const left = Math.floor((width - w) / 2), top = height - h - padding;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = (x + .5) * image.width / w - .5, sy = (y + .5) * image.height / h - .5;
    const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
    const sums = [0, 0, 0, 0];
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      const ix = Math.max(0, Math.min(image.width - 1, x0 + dx)), iy = Math.max(0, Math.min(image.height - 1, y0 + dy));
      const offset = (iy * image.width + ix) * 4, weight = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy), a = image.pixels[offset + 3] / 255;
      sums[3] += weight * a;
      for (let c = 0; c < 3; c++) sums[c] += weight * a * image.pixels[offset + c];
    }
    const offset = ((top + y) * width + left + x) * 4;
    for (let c = 0; c < 3; c++) output.pixels[offset + c] = sums[3] ? Math.round(sums[c] / sums[3]) : 0;
    output.pixels[offset + 3] = Math.round(sums[3] * 255);
  }
  return output;
}
