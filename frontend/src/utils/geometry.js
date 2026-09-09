/** Bilinear interpolation of a quad ordered TL, TR, BR, BL. */
export function getPointAtUV(u, v, quad) {
  const [p0, p1, p2, p3] = quad
  const topX = p0.x * (1 - u) + p1.x * u
  const topY = p0.y * (1 - u) + p1.y * u
  const bottomX = p3.x * (1 - u) + p2.x * u
  const bottomY = p3.y * (1 - u) + p2.y * u
  return {
    x: topX * (1 - v) + bottomX * v,
    y: topY * (1 - v) + bottomY * v
  }
}

/** Convex hull in counterclockwise order, without changing the input array. */
export function convexHull(points) {
  if (points.length < 2) return [...points]
  const sorted = [...points].sort((a, b) => a.x === b.x ? a.y - b.y : a.x - b.x)
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const lower = [], upper = []
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop()
    lower.push(p)
  }
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop()
    upper.push(p)
  }
  lower.pop()
  upper.pop()
  return lower.concat(upper)
}

/** Fit an image into a print area using its aspect ratio on the mockup surface. */
export function fitImageToArea(imageAspect, surfaceAspect, area, verticalAlign = 'center', horizontalAlign = 'center') {
  let width, height, x, y
  if (imageAspect > surfaceAspect) {
    width = area.w
    height = area.h * surfaceAspect / imageAspect
    x = area.x
    y = area.y + (area.h - height) * (verticalAlign === 'top' ? 0 : verticalAlign === 'bottom' ? 1 : 0.5)
  } else {
    height = area.h
    width = area.w * imageAspect / surfaceAspect
    y = area.y
    x = area.x + (area.w - width) * (horizontalAlign === 'left' ? 0 : horizontalAlign === 'right' ? 1 : 0.5)
  }
  return { x, y, width, height }
}

/** Quadratic attenuation of displacement near the outer edges of a quad. */
export function getEdgeFactor(u, v) {
  const margin = 0.15
  const falloff = value => {
    if (value < margin) return Math.pow(value / margin, 2)
    if (value > 1 - margin) return Math.pow((1 - value) / margin, 2)
    return 1
  }
  return Math.min(falloff(u), falloff(v))
}

/** Apply each warp vector in order; later vectors use the displaced position. */
export function applyWarpVectors(x, y, vectors, width, height, edgeFactor) {
  for (const vector of vectors) {
    const startX = vector.start.x * width
    const startY = vector.start.y * height
    const dx = x - startX
    const dy = y - startY
    const distance = Math.sqrt(dx * dx + dy * dy)
    const radius = 100
    if (distance < radius) {
      const influence = (1 - distance / radius) ** 2 * edgeFactor
      x += (vector.end.x * width - startX) * influence
      y += (vector.end.y * height - startY) * influence
    }
  }
  return { x, y }
}
