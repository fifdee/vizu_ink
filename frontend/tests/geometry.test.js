import test from 'node:test'
import assert from 'node:assert/strict'
import { getPointAtUV, convexHull, fitImageToArea, getEdgeFactor, applyWarpVectors } from '../src/utils/geometry.js'

const quad = [{ x: 10, y: 20 }, { x: 90, y: 10 }, { x: 100, y: 100 }, { x: 0, y: 80 }]

test('quad interpolation preserves corners and locates the center of a skewed surface', () => {
  for (const [u, v, corner] of [[0, 0, 0], [1, 0, 1], [1, 1, 2], [0, 1, 3]]) {
    assert.deepEqual(getPointAtUV(u, v, quad), quad[corner])
  }
  assert.deepEqual(getPointAtUV(0.5, 0.5, quad), { x: 50, y: 52.5 })
})

test('convex hull removes interior and collinear points without changing the mask samples', () => {
  const points = [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 0, y: 2 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 0 }, { x: 2, y: 0 }]
  const before = structuredClone(points)
  assert.deepEqual(convexHull(points), [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }])
  assert.deepEqual(points, before)
  assert.deepEqual(convexHull([]), [])
  assert.deepEqual(convexHull([{ x: 1, y: 2 }]), [{ x: 1, y: 2 }])
})

test('image fitting respects vertical and horizontal alignment in a print area', () => {
  const area = { x: 10, y: 20, w: 200, h: 100 }
  assert.deepEqual(fitImageToArea(4, 2, area), { x: 10, y: 45, width: 200, height: 50 })
  assert.deepEqual(fitImageToArea(4, 2, area, 'top'), { x: 10, y: 20, width: 200, height: 50 })
  assert.deepEqual(fitImageToArea(4, 2, area, 'bottom'), { x: 10, y: 70, width: 200, height: 50 })
  assert.deepEqual(fitImageToArea(1, 2, area, 'center', 'left'), { x: 10, y: 20, width: 100, height: 100 })
  assert.deepEqual(fitImageToArea(1, 2, area, 'center', 'right'), { x: 110, y: 20, width: 100, height: 100 })
  assert.deepEqual(fitImageToArea(2, 2, area), { x: 10, y: 20, width: 200, height: 100 })
})

test('displacement fades at the edges and leaves distant points untouched', () => {
  assert.equal(getEdgeFactor(0, 0.5), 0)
  assert.equal(getEdgeFactor(0.075, 0.5), 0.25)
  assert.equal(getEdgeFactor(0.5, 0.5), 1)
  const vectors = [{ start: { x: 0.5, y: 0.5 }, end: { x: 0.6, y: 0.5 } }]
  assert.deepEqual(applyWarpVectors(500, 500, vectors, 1000, 1000, 1), { x: 600, y: 500 })
  assert.deepEqual(applyWarpVectors(500, 500, vectors, 1000, 1000, 0.25), { x: 525, y: 500 })
  assert.deepEqual(applyWarpVectors(0, 0, vectors, 1000, 1000, 1), { x: 0, y: 0 })
})

test('later warp vectors act on the position produced by earlier vectors', () => {
  const vectors = [
    { start: { x: 0.5, y: 0.5 }, end: { x: 0.6, y: 0.5 } },
    { start: { x: 0.6, y: 0.5 }, end: { x: 0.6, y: 0.6 } }
  ]
  assert.deepEqual(applyWarpVectors(500, 500, vectors, 1000, 1000, 1), { x: 600, y: 600 })
})
