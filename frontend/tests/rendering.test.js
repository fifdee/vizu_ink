import test from 'node:test'
import assert from 'node:assert/strict'
import { drawSmartClipPath, calculateAverageLuminance } from '../src/services/renderingUtils.js'
import { loadImage } from '../src/utils/images.js'

test('polygon masks support each stored point format with the same canvas coordinates', () => {
  const formats = [[{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], [[0, 0], [1, 0], [1, 1]], [0, 0, 1, 0, 1, 1]]
  for (const points of formats) {
    const calls = []
    const ctx = Object.fromEntries(['beginPath', 'moveTo', 'lineTo', 'closePath'].map(name => [name, (...args) => calls.push([name, ...args])]))
    drawSmartClipPath(ctx, { mask: { points } }, 200, 100)
    assert.deepEqual(calls, [['beginPath'], ['moveTo', 0, 0], ['lineTo', 200, 0], ['lineTo', 200, 100], ['closePath']])
  }
})

test('bend masks retain quadratic control points', () => {
  const calls = []
  const ctx = Object.fromEntries(['beginPath', 'moveTo', 'lineTo', 'quadraticCurveTo', 'closePath'].map(name => [name, (...args) => calls.push([name, ...args])]))
  drawSmartClipPath(ctx, {
    mask: { points: [0, 0, 1, 0, 1, 1, 0, 1] },
    transform: { type: 'bend', bendConfig: {
      points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }],
      controlPoints: [{ x: 0.5, y: -0.2 }, null, null, null]
    } }
  }, 200, 100)
  assert.deepEqual(calls[2], ['quadraticCurveTo', 100, -20, 200, 0])
  assert.deepEqual(calls.at(-2), ['lineTo', 0, 0])
})

test('luminance uses the masked 75th percentile and follows edits to a canvas mask', t => {
  setGlobal(t, 'document', { createElement() {
    let pixels = new Uint8ClampedArray(16)
    return { getContext: () => ({
      drawImage: image => { pixels = image.pixels },
      getImageData: () => ({ data: pixels })
    }) }
  } })
  const base = { pixels: new Uint8ClampedArray([20, 20, 20, 255, 60, 60, 60, 255, 100, 100, 100, 255, 240, 240, 240, 255]) }
  const mask = { pixels: new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 0]) }
  assert.ok(Math.abs(calculateAverageLuminance(base, mask, {}) - 100) < 1e-10)
  mask.pixels.fill(0)
  assert.equal(calculateAverageLuminance(base, mask, {}), 128)
  mask.pixels[15] = 255
  assert.ok(Math.abs(calculateAverageLuminance(base, mask, {}) - 240) < 1e-10)
})

test('URL images enable CORS before loading and propagate loading errors', async t => {
  const instances = []
  setGlobal(t, 'Image', class {
    constructor() { instances.push(this) }
    set src(value) { this.url = value; assert.equal(this.crossOrigin, 'anonymous') }
  })
  const loaded = loadImage('/sample.webp')
  instances[0].onload()
  assert.equal(await loaded, instances[0])
  const failed = loadImage('/missing.webp')
  const error = new Error('missing')
  instances[1].onerror(error)
  await assert.rejects(failed, error)
})

function setGlobal(t, name, value) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name)
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, name, original)
    else delete globalThis[name]
  })
}
