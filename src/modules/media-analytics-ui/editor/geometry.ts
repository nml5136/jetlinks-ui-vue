import type { Area, Box, Point } from '../api/types'

export const unit = (v: number) => Math.min(1, Math.max(0, v))
export const corners = ([x, y, w, h]: Box): Area => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h]
]
export const boxBetween = ([x, y]: Point, [u, v]: Point): Box => [
  Math.min(x, u),
  Math.min(y, v),
  Math.abs(x - u),
  Math.abs(y - v)
]
export const convex = (area: Area) =>
  area.length === 4 &&
  area.every(([x, y], i) => {
    const [u, v] = area[(i + 1) % 4],
      [a, b] = area[(i + 2) % 4]
    return (u - x) * (b - y) - (v - y) * (a - x) > 1e-7
  })

// Map the rectified unit square to the four camera corners in TL, TR, BR, BL order.
export function projection(area: Area) {
  if (!convex(area)) throw new Error('请按左上、右上、右下、左下依次标定四个角')
  const [[x, y], [u, v], [p, q], [a, b]] = area
  const det = (u - p) * (b - q) - (v - q) * (a - p)
  const sx = x - u + p - a,
    sy = y - v + q - b
  const h = (sx * (b - q) - sy * (a - p)) / det,
    k = ((u - p) * sy - (v - q) * sx) / det
  return (i: number, j: number): Point => {
    const z = h * i + k * j + 1
    if (z < 1e-7) throw new Error('无法校正当前四边形')
    return [
      unit(((u - x + h * u) * i + (a - x + k * a) * j + x) / z),
      unit(((v - y + h * v) * i + (b - y + k * b) * j + y) / z)
    ]
  }
}

function plane(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('无法创建绘图画布')
  return ctx
}

export async function rectify(url: string, area: Area, width: number, height: number) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 32 ||
    height < 24 ||
    width > 1024 ||
    height > 1024
  )
    throw new Error('请检查校正尺寸')
  const map = projection(area)
  const image = new Image()
  image.src = url
  await image.decode()
  const iw = image.naturalWidth,
    ih = image.naturalHeight
  if (iw * ih > 33000000) throw new Error('参考图分辨率过大')
  const src = plane(iw, ih)
  src.drawImage(image, 0, 0)
  const data = src.getImageData(0, 0, iw, ih).data
  const out = plane(width, height)
  const frame = out.createImageData(width, height)
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const [a, b] = map(i / (width - 1), j / (height - 1))
      const x = a * (iw - 1),
        y = b * (ih - 1),
        x0 = Math.floor(x),
        y0 = Math.floor(y),
        x1 = Math.min(iw - 1, x0 + 1),
        y1 = Math.min(ih - 1, y0 + 1)
      const u = x - x0,
        v = y - y0,
        pos = 4 * (j * width + i)
      for (let c = 0; c < 3; c++)
        frame.data[pos + c] =
          (1 - v) * ((1 - u) * data[4 * (iw * y0 + x0) + c] + u * data[4 * (iw * y0 + x1) + c]) +
          v * ((1 - u) * data[4 * (iw * y1 + x0) + c] + u * data[4 * (iw * y1 + x1) + c])
      frame.data[pos + 3] = 255
    }
  out.putImageData(frame, 0, 0)
  return out.canvas
}

export function landmark(canvas: HTMLCanvasElement, box: Box) {
  const [x, y, w, h] = box
  const [left, top, right, bottom] = [
    Math.round(x * canvas.width),
    Math.round(y * canvas.height),
    Math.round((x + w) * canvas.width),
    Math.round((y + h) * canvas.height)
  ]
  if (right - left < 12 || bottom - top < 12) throw new Error('固定参照区至少为 12 × 12 像素')
  // Match the separable, area-weighted bilinear reduction in V4 tools/calibrate.py.
  // Canvas drawImage uses different downsampling kernels in different browsers.
  const width = right - left,
    height = bottom - top
  const bytes = canvas.getContext('2d')!.getImageData(left, top, width, height).data
  const gray = Uint8Array.from(
    { length: width * height },
    (_, i) => (19595 * bytes[4 * i] + 38470 * bytes[4 * i + 1] + 7471 * bytes[4 * i + 2] + 32768) >> 16
  )
  function reduce(get: (pos: number) => number, size: number, index: number) {
    const scale = size / 12,
      center = (index + 0.5) * scale
    let total = 0,
      weight = 0
    for (let i = Math.max(0, Math.floor(center - scale)); i < Math.min(size, Math.ceil(center + scale)); i++) {
      const k = Math.max(0, 1 - Math.abs((i + 0.5 - center) / scale))
      total += k * get(i)
      weight += k
    }
    return Math.round(total / weight)
  }
  const strip = Uint8Array.from({ length: height * 12 }, (_, i) =>
    reduce((j) => gray[width * Math.floor(i / 12) + j], width, i % 12)
  )
  const pixels = Array.from({ length: 144 }, (_, i) =>
    reduce((j) => strip[12 * j + (i % 12)], height, Math.floor(i / 12))
  )
  if (Math.max(...pixels) - Math.min(...pixels) < 30)
    throw new Error('参照区特征不足，请选择固定且有明显明暗差异的位置')
  const rect: Box = [
    left / canvas.width,
    top / canvas.height,
    (right - left) / canvas.width,
    (bottom - top) / canvas.height
  ]
  return { box: rect, pixels }
}
