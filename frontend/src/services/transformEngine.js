/*
Transform engine for geometric transformations.
Uses Three.js for proper WebGL-based perspective transforms.
*/
import * as THREE from 'three'

// WebGL Renderer Pool to prevent "Too many active WebGL contexts"
class RendererPool {
  constructor(maxSize = 4) {
    this.maxSize = maxSize;
    this.pool = [];
    this.active = 0;
    this.queue = [];
  }

  async acquire(width, height) {
    // Try to get from pool
    if (this.pool.length > 0) {
      const renderer = this.pool.pop();
      // Only resize if significantly different to save overhead? 
      // Three.js setSize is relatively cheap if ignoring canvas resize which we want anyway.
      renderer.setSize(width, height, false);
      renderer.clear();
      return renderer;
    }

    // Try to create new
    if (this.active < this.maxSize) {
      this.active++;
      return this.createRenderer(width, height);
    }

    // Wait in queue with timeout
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        // Remove from queue
        const idx = this.queue.findIndex(q => q.resolve === resolve);
        if (idx >= 0) this.queue.splice(idx, 1);
        // Force create a new renderer (exceed pool limit temporarily)
        console.warn('RendererPool: Timeout waiting for renderer, creating emergency renderer');
        this.active++;
        resolve(this.createRenderer(width, height));
      }, 30000); // 30 second timeout

      this.queue.push({ width, height, resolve, timeout });
    });
  }

  release(renderer) {
    if (this.queue.length > 0) {
      // Hand over to next in queue
      const next = this.queue.shift();
      if (next.timeout) clearTimeout(next.timeout);
      renderer.setSize(next.width, next.height, false);
      renderer.clear();
      next.resolve(renderer);
    } else {
      // Return to pool
      this.pool.push(renderer);
    }
  }

  createRenderer(width, height) {
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      premultipliedAlpha: true
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setSize(width, height, false);
    renderer.setClearColor(0xffffff, 0);
    renderer.clear();
    return renderer;
  }
}

const globalRendererPool = new RendererPool(4);

// Helper to use the pool
async function withRenderer(width, height, callback) {
  const renderer = await globalRendererPool.acquire(width, height);
  try {
    return await callback(renderer);
  } finally {
    globalRendererPool.release(renderer);
  }
}

// Deprecated direct create
function createRenderer(width, height) {
  // This should not be used directly anymore
  // But we keep it as a fallback wrapper if needed, 
  // though we should migrate all calls to withRenderer or pool.acquire
  console.warn("Direct createRenderer call - bypassing pool!");
  const p = new RendererPool(1);
  return p.createRenderer(width, height);
}

// Cached WebGL Objects for Smoothing
let smoothingScene = null;
let smoothingCamera = null;
let smoothingMaterial = null;
let smoothingPlane = null;
let smoothingGeometry = null;

const createHTMLCanvas = (width, height) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

function calculatePerspectiveAspect(points) {
  const p0 = points[0]
  const p1 = points[1]
  const p2 = points[2]
  const p3 = points[3]

  const dist = (a, b) => Math.sqrt(Math.pow(a.x - b.x, 2) + Math.pow(a.y - b.y, 2))

  const w1 = dist(p0, p1)
  const w2 = dist(p3, p2)
  const h1 = dist(p0, p3)
  const h2 = dist(p1, p2)

  const avgWidth = (w1 + w2) / 2
  const avgHeight = (h1 + h2) / 2

  return avgWidth / avgHeight
}

function prepareImageForFitMode(image, quadAspect, verticalAlign = 'center', horizontalAlign = 'center', offsets = { x: 0, y: 0 }) {
  // Calculate dimensions to fit the image aspect ratio
  const imageAspect = image.width / image.height;

  // Calculate padding needed
  let paddedWidth, paddedHeight;

  if (imageAspect > quadAspect) {
    // Image is wider relative to quad - fits width, needs height padding (vertical bars)
    paddedWidth = image.width;
    paddedHeight = image.width / quadAspect;
  } else {
    // Image is taller relative to quad - fits height, needs width padding (horizontal bars)
    paddedWidth = image.height * quadAspect;
    paddedHeight = image.height;
  }

  // Calculate Offsets
  // Start with centered defaults
  let offsetX = (paddedWidth - image.width) / 2;
  let offsetY = (paddedHeight - image.height) / 2;

  // Apply alignment overrides
  // Note: We only override the axis where there is extra space. 
  // e.g. If image fits width perfectly, offsetX is 0 regardless of 'left'/'right'.

  if (verticalAlign === 'top') {
    offsetY = 0;
  } else if (verticalAlign === 'bottom') {
    offsetY = paddedHeight - image.height;
  }

  if (horizontalAlign === 'left') {
    offsetX = 0;
  } else if (horizontalAlign === 'right') {
    offsetX = paddedWidth - image.width;
  }

  // Apply manual offsets (normalized to padded dimensions)
  if (offsets) {
    offsetX += offsets.x * paddedWidth;
    offsetY += offsets.y * paddedHeight;
  }



  // Create padded canvas with transparent background
  const canvas = createHTMLCanvas(Math.ceil(paddedWidth), Math.ceil(paddedHeight));
  const ctx = canvas.getContext('2d');

  // Ensure transparent background
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Draw image with calculated offset
  ctx.drawImage(image, offsetX, offsetY);



  return canvas;
}

function getTextureUVs(imageAspect, quadAspect, fit, verticalAlign = 'center', horizontalAlign = 'center', offsets = { x: 0, y: 0 }) {
  let uv_x = 0, uv_y = 0, uv_w = 1, uv_h = 1;

  if (fit === 'cover') {
    // Crop image to fill entire quad (may crop edges)
    if (imageAspect > quadAspect) {
      // Image is wider than quad (Horizontal crop)
      uv_h = 1;
      uv_w = quadAspect / imageAspect;

      // Calculate Horizontal Offset (Crop alignment)
      if (horizontalAlign === 'left') {
        uv_x = 0;
      } else if (horizontalAlign === 'right') {
        uv_x = 1 - uv_w;
      } else {
        // Default Center
        uv_x = (1 - uv_w) / 2;
      }
    } else {
      // Image is taller than quad (Vertical crop)
      uv_w = 1;
      uv_h = imageAspect / quadAspect;

      // Calculate Vertical Offset (Crop alignment)
      // Note: In Three.js/WebGL texture coordinates, (0,0) varies by convention but usually V=0 is bottom 
      // and V=1 is top. However, typically with HTML Images/Canvas, data starts at Top.
      // With flipY=false, V=0 maps to Image Top.
      if (verticalAlign === 'top') {
        uv_y = 0; // Start at Top
      } else if (verticalAlign === 'bottom') {
        uv_y = 1 - uv_h; // Start lower down
      } else {
        // Default Center
        uv_y = (1 - uv_h) / 2;
      }
    }

    // Apply manual offsets
    // Moving image right (positive x) means moving UV window left (negative x)
    if (offsets) {
      uv_x -= offsets.x;
      uv_y -= offsets.y;
    }
  }
  // For 'fit' mode, the image is already padded to match the quad aspect ratio
  // so we sample the full texture (0,0,1,1).

  console.log('DEBUG_UV', { imageAspect, quadAspect, fit, verticalAlign, horizontalAlign, offsets, result: { uv_x, uv_y, uv_w, uv_h } });
  return { uv_x, uv_y, uv_w, uv_h };
}

export const transformEngine = {
  loadImage(file) {
    return new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = reject
      img.src = URL.createObjectURL(file)
    })
  },

  async applyMask(image, points) {
    const canvas = createHTMLCanvas(image.width, image.height)
    const ctx = canvas.getContext('2d')

    ctx.drawImage(image, 0, 0)

    if (points && points.length > 0) {
      ctx.globalCompositeOperation = 'destination-in'
      ctx.beginPath()
      ctx.moveTo(points[0].x, points[0].y)
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i].x, points[i].y)
      }
      ctx.closePath()
      ctx.fill()
      ctx.globalCompositeOperation = 'source-over'
    }

    return canvas
  },

  calculateImagePlacement(imageWidth, imageHeight, maskBounds, fit = 'cover', position = 'center') {
    // Legacy function support
    const { x: maskX, y: maskY, width: maskWidth, height: maskHeight } = maskBounds

    let scale
    if (fit === 'cover') {
      scale = Math.max(maskWidth / imageWidth, maskHeight / imageHeight)
    } else {
      scale = Math.min(maskWidth / imageWidth, maskHeight / imageHeight)
    }

    const scaledWidth = imageWidth * scale
    const scaledHeight = imageHeight * scale

    let x = maskX
    let y = maskY

    const horizontalPositions = ['left', 'top-left', 'bottom-left']
    const centerHorizontalPositions = ['center', 'top', 'bottom']
    const rightPositions = ['right', 'top-right', 'bottom-right']

    const verticalPositions = ['top', 'top-left', 'top-right']
    const centerVerticalPositions = ['center', 'left', 'right']
    const bottomPositions = ['bottom', 'bottom-left', 'bottom-right']

    if (horizontalPositions.includes(position)) {
      x = maskX
    } else if (centerHorizontalPositions.includes(position)) {
      x = maskX + (maskWidth - scaledWidth) / 2
    } else if (rightPositions.includes(position)) {
      x = maskX + maskWidth - scaledWidth
    }

    if (verticalPositions.includes(position)) {
      y = maskY
    } else if (centerVerticalPositions.includes(position)) {
      y = maskY + (maskHeight - scaledHeight) / 2
    } else if (bottomPositions.includes(position)) {
      y = maskY + maskHeight - scaledHeight
    }

    return {
      x: x,
      y: y,
      width: scaledWidth,
      height: scaledHeight,
      scale: scale
    }
  },

  detectTransparency(image) {
    const canvas = createHTMLCanvas(image.width, image.height)
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, 0, 0)
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const data = imageData.data
    let transparentPixels = 0
    const totalPixels = data.length / 4

    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 255) {
        transparentPixels++
      }
    }

    const percentage = (transparentPixels / totalPixels) * 100
    return percentage > 5
  },

  getPointAtUV(u, v, points) {
    const p0 = points[0]
    const p1 = points[1]
    const p2 = points[2]
    const p3 = points[3]
    const topX = p0.x + (p1.x - p0.x) * u
    const topY = p0.y + (p1.y - p0.y) * u
    const bottomX = p3.x + (p2.x - p3.x) * u
    const bottomY = p3.y + (p2.y - p3.y) * u
    const x = topX + (bottomX - topX) * v
    const y = topY + (bottomY - topY) * v
    return { x, y }
  },

  async applyTransform(image, transformConfig) {
    console.log('applyTransform', transformConfig?.type, transformConfig?.fit, transformConfig?.position);
    if (!transformConfig) {
      return image
    }

    let { type, targetPoints, bendConfig, warpVectors = [], fit = 'cover', position = 'center', verticalAlign, horizontalAlign, canvasWidth, canvasHeight, placement, offsets = { x: 0, y: 0 }, displacementMapMask } = transformConfig

    // Backward compatibility for position
    if (!verticalAlign) {
      if (position.includes('top')) verticalAlign = 'top'
      else if (position.includes('bottom')) verticalAlign = 'bottom'
      else verticalAlign = 'center'
    }
    if (!horizontalAlign) {
      if (position.includes('left')) horizontalAlign = 'left'
      else if (position.includes('right')) horizontalAlign = 'right'
      else horizontalAlign = 'center'
    }

    // Handle Auto Placement
    if (placement === 'auto') {
      const hasTransparency = this.detectTransparency(image)
      fit = hasTransparency ? 'fit' : 'cover'
    } else if (placement) {
      fit = placement
    }

    // Pre-process image for fit mode
    let imageToTransform = image;

    // Logic for Fit/Contain:
    // We create a new canvas that is padded to match the aspect ratio of the target quad.
    // The image is placed on this canvas according to 'position'.
    if (fit === 'fit' || fit === 'contain') {
      let quadAspect;
      if (type === 'perspective' && targetPoints) {
        // Calculate aspect ratio of the bounding box of the perspective quad
        const points = [];
        for (let i = 0; i < targetPoints.length; i += 2) {
          points.push({ x: targetPoints[i], y: targetPoints[i + 1] });
        }
        quadAspect = calculatePerspectiveAspect(points);
      } else if (type === 'bend' && bendConfig) {
        quadAspect = calculatePerspectiveAspect(bendConfig.points);
      } else {
        quadAspect = canvasWidth / canvasHeight;
      }

      // Perform the padding/positioning
      imageToTransform = prepareImageForFitMode(image, quadAspect, verticalAlign, horizontalAlign, offsets);
    }

    // Handle Print Area (unchanged)
    const { printArea } = transformConfig
    if (fit === 'fit' && printArea) {
      // ... existing print area logic ...
      // (Keeping concise for this file block, logic remains same as previous versions)
      const baseWidth = canvasWidth
      const baseHeight = canvasHeight
      const texCanvas = createHTMLCanvas(baseWidth, baseHeight)
      const texCtx = texCanvas.getContext('2d')

      const paX = printArea.x * baseWidth
      const paY = printArea.y * baseHeight
      const paW = printArea.w * baseWidth
      const paH = printArea.h * baseHeight

      let points = []
      if (type === 'perspective' && targetPoints) {
        for (let i = 0; i < targetPoints.length; i += 2) {
          points.push({ x: targetPoints[i], y: targetPoints[i + 1] })
        }
      } else if (type === 'bend' && bendConfig) {
        points = bendConfig.points
      } else {
        points = [{ x: 0, y: 0 }, { x: canvasWidth, y: 0 }, { x: canvasWidth, y: canvasHeight }, { x: 0, y: canvasHeight }]
      }

      const getPoint = (u, v) => this.getPointAtUV(u, v, points)

      const pTL = getPoint(printArea.x, printArea.y)
      const pTR = getPoint(printArea.x + printArea.w, printArea.y)
      const pBL = getPoint(printArea.x, printArea.y + printArea.h)
      const pBR = getPoint(printArea.x + printArea.w, printArea.y + printArea.h)

      const dist = (p1, p2) => Math.sqrt(Math.pow(p1.x - p2.x, 2) + Math.pow(p1.y - p2.y, 2))
      const avgWidth = (dist(pTL, pTR) + dist(pBL, pBR)) / 2
      const avgHeight = (dist(pTL, pBL) + dist(pTR, pBR)) / 2
      const screenAspect = (avgHeight > 0) ? avgWidth / avgHeight : 1
      const imgAspect = image.width / image.height

      let drawW, drawH, drawX, drawY

      if (imgAspect > screenAspect) {
        drawW = paW
        drawH = paH * screenAspect / imgAspect
        drawX = paX
        // Vertical Alignment
        if (verticalAlign === 'top') {
          drawY = paY
        } else if (verticalAlign === 'bottom') {
          drawY = paY + (paH - drawH)
        } else {
          drawY = paY + (paH - drawH) / 2
        }
      } else {
        drawH = paH
        drawW = paW * imgAspect / screenAspect
        drawY = paY
        // Horizontal Alignment
        if (horizontalAlign === 'left') {
          drawX = paX
        } else if (horizontalAlign === 'right') {
          drawX = paX + (paW - drawW)
        } else {
          drawX = paX + (paW - drawW) / 2
        }
      }

      // Apply Offsets
      if (offsets) {
        drawX += offsets.x * paW
        drawY += offsets.y * paH
      }

      texCtx.drawImage(image, drawX, drawY, drawW, drawH)
      imageToTransform = texCanvas
      fit = 'fill'
    }

    if (type === 'perspective' && targetPoints) {
      try {
        return await applyPerspectiveTransform(imageToTransform, targetPoints, fit, canvasWidth, canvasHeight, warpVectors, verticalAlign, horizontalAlign, transformConfig.displacementMap, transformConfig.displacementMapMask, transformConfig.displacementScale, transformConfig.debug, transformConfig.showGrid, transformConfig.edgeBuffer, offsets)
      } catch (error) {
        console.error('Error applying perspective transform:', error)
        return image
      }
    }

    if (type === 'bend' && bendConfig) {
      try {
        const configCopy = { ...transformConfig };
        configCopy.fit = fit;
        configCopy.canvasWidth = canvasWidth;
        configCopy.canvasHeight = canvasHeight;
        configCopy.verticalAlign = verticalAlign;
        configCopy.horizontalAlign = horizontalAlign;
        configCopy.offsets = offsets;
        return await this.applyBendTransform(imageToTransform, configCopy)
      } catch (error) {
        console.error('Error applying bend transform:', error)
        return image
      }
    }

    return image
  },



  async applyBendTransform(image, transformConfig) {
    const { bendConfig, warpVectors, warpBox, fit = 'cover', verticalAlign = 'center', horizontalAlign = 'center', canvasWidth, canvasHeight, displacementMap, displacementMapMask, displacementScale = 0, debug = false, showGrid = false, edgeBuffer = 0, offsets = { x: 0, y: 0 } } = transformConfig;
    console.log('applyBendTransform', { debug, showGrid, displacementScale, hasDisplacementMap: !!displacementMap, edgeBuffer, warpBox });
    const { points: maskQuadrilateral, controlPoints } = bendConfig;

    const width = canvasWidth;
    const height = canvasHeight;
    const renderer = createRenderer(width, height);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(0, width, 0, height, -1000, 1000);
    camera.position.z = 10;

    const getQuadraticBezierPoint = (p0, p1, p2, t) => {
      const x = (1 - t) * (1 - t) * p0.x + 2 * (1 - t) * t * p1.x + t * t * p2.x;
      const y = (1 - t) * (1 - t) * p0.y + 2 * (1 - t) * t * p1.y + t * t * p2.y;
      return { x, y };
    };

    // Warp box blend factor: 1 inside warp box, smooth falloff at edges, 0 outside
    const blendRadius = 0.08; // 8% falloff zone
    const getWarpBoxBlend = (u, v) => {
      if (!warpBox) return 1; // No warp box = full effect everywhere

      const wb = warpBox;

      // If warp box is full-size (covers entire quad), always return 1
      if (wb.x <= 0 && wb.y <= 0 && wb.x + wb.w >= 1 && wb.y + wb.h >= 1) {
        return 1;
      }

      // Check if inside warp box
      const insideX = u >= wb.x && u <= wb.x + wb.w;
      const insideY = v >= wb.y && v <= wb.y + wb.h;

      if (insideX && insideY) {
        // Inside warp box - calculate distance to edge for falloff
        const distLeft = u - wb.x;
        const distRight = (wb.x + wb.w) - u;
        const distTop = v - wb.y;
        const distBottom = (wb.y + wb.h) - v;
        const minDist = Math.min(distLeft, distRight, distTop, distBottom);

        if (minDist < blendRadius) {
          return minDist / blendRadius; // Smooth blend at edges
        }
        return 1; // Fully inside
      }

      // Outside warp box - check for falloff zone
      const distToBoxX = u < wb.x ? wb.x - u : (u > wb.x + wb.w ? u - (wb.x + wb.w) : 0);
      const distToBoxY = v < wb.y ? wb.y - v : (v > wb.y + wb.h ? v - (wb.y + wb.h) : 0);
      const distToBox = Math.sqrt(distToBoxX * distToBoxX + distToBoxY * distToBoxY);

      if (distToBox < blendRadius) {
        return 1 - (distToBox / blendRadius); // Falloff outside
      }

      return 0; // Outside warp box, no effect
    };

    // Dynamic Mesh Resolution: Target ~15px per segment for smooth curves, max 256 for performance.
    const segments = 32;
    const geometry = new THREE.BufferGeometry();
    const positions = [];
    const uvs = [];

    // Base perspective quad corners
    const p0 = maskQuadrilateral[0];
    const p1 = maskQuadrilateral[1];
    const p2 = maskQuadrilateral[2];
    const p3 = maskQuadrilateral[3];

    // Helper to interpolate point on perspective quad
    const getPointAtUV = (u, v) => {
      const top = { x: p0.x * (1 - u) + p1.x * u, y: p0.y * (1 - u) + p1.y * u };
      const bot = { x: p3.x * (1 - u) + p2.x * u, y: p3.y * (1 - u) + p2.y * u };
      return { x: top.x * (1 - v) + bot.x * v, y: top.y * (1 - v) + bot.y * v };
    };

    // Compute warp box corners (or use full quad if no warp box)
    let wb0, wb1, wb2, wb3; // TL, TR, BR, BL of warp region
    if (warpBox) {
      wb0 = getPointAtUV(warpBox.x, warpBox.y);
      wb1 = getPointAtUV(warpBox.x + warpBox.w, warpBox.y);
      wb2 = getPointAtUV(warpBox.x + warpBox.w, warpBox.y + warpBox.h);
      wb3 = getPointAtUV(warpBox.x, warpBox.y + warpBox.h);
    } else {
      wb0 = p0; wb1 = p1; wb2 = p2; wb3 = p3;
    }

    const cp0 = controlPoints[0];
    const cp1 = controlPoints[1];
    const cp2 = controlPoints[2];
    const cp3 = controlPoints[3];

    const minX = Math.min(p0.x, p1.x, p2.x, p3.x);
    const maxX = Math.max(p0.x, p1.x, p2.x, p3.x);
    const minY = Math.min(p0.y, p1.y, p2.y, p3.y);
    const maxY = Math.max(p0.y, p1.y, p2.y, p3.y);
    const quadAspect = calculatePerspectiveAspect(maskQuadrilateral);
    const imageAspect = image.width / image.height;

    // Edge Buffer Scaling Factors
    const rectWidth = maxX - minX;
    const rectHeight = maxY - minY;
    const scaleX = (edgeBuffer > 0 && rectWidth > 0) ? (rectWidth + edgeBuffer * 2) / rectWidth : 1;
    const scaleY = (edgeBuffer > 0 && rectHeight > 0) ? (rectHeight + edgeBuffer * 2) / rectHeight : 1;
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;

    // Use the position in UV calculation
    const { uv_x, uv_y, uv_w, uv_h } = getTextureUVs(imageAspect, quadAspect, fit, verticalAlign, horizontalAlign, offsets);

    // Pre-compute edge curves using WARP BOX corners (where control points are positioned)
    const edgeSamples = segments + 1;
    const topEdge = [];
    const bottomEdge = [];
    const leftEdge = [];
    const rightEdge = [];

    for (let i = 0; i < edgeSamples; i++) {
      const t = i / segments;
      // Use warp box corners for edge curves (control points are at warp box edge midpoints)
      topEdge.push(cp0 ? getQuadraticBezierPoint(wb0, cp0, wb1, t) : { x: wb0.x * (1 - t) + wb1.x * t, y: wb0.y * (1 - t) + wb1.y * t });
      bottomEdge.push(cp2 ? getQuadraticBezierPoint(wb3, cp2, wb2, t) : { x: wb3.x * (1 - t) + wb2.x * t, y: wb3.y * (1 - t) + wb2.y * t });
      const t_vert = 1 - t;
      leftEdge.push(cp3 ? getQuadraticBezierPoint(wb0, cp3, wb3, t_vert) : { x: wb0.x * (1 - t_vert) + wb3.x * t_vert, y: wb0.y * (1 - t_vert) + wb3.y * t_vert });
      rightEdge.push(cp1 ? getQuadraticBezierPoint(wb1, cp1, wb2, t_vert) : { x: wb1.x * (1 - t_vert) + wb2.x * t_vert, y: wb1.y * (1 - t_vert) + wb2.y * t_vert });
    }

    for (let j = 0; j <= segments; j++) {
      const v = j / segments;
      for (let i = 0; i <= segments; i++) {
        const u = i / segments;

        // Calculate base position on the full perspective quad (for final output)
        const perspTopX = p0.x * (1 - u) + p1.x * u;
        const perspTopY = p0.y * (1 - u) + p1.y * u;
        const perspBotX = p3.x * (1 - u) + p2.x * u;
        const perspBotY = p3.y * (1 - u) + p2.y * u;
        const perspX = (1 - v) * perspTopX + v * perspBotX;
        const perspY = (1 - v) * perspTopY + v * perspBotY;

        // Check if inside warp box region
        const wb = warpBox || { x: 0, y: 0, w: 1, h: 1 };
        const insideWarpBox = u >= wb.x && u <= wb.x + wb.w && v >= wb.y && v <= wb.y + wb.h;

        let x = perspX;
        let y = perspY;

        if (insideWarpBox) {
          // Compute warp-box-relative UV (0-1 within the warp box)
          const wbU = (u - wb.x) / wb.w;
          const wbV = (v - wb.y) / wb.h;

          // === Coons Patch: Combine all 4 edge curves ===

          // Horizontal curves (top and bottom) - sampled at wbU
          const topCurved = cp0
            ? getQuadraticBezierPoint(wb0, cp0, wb1, wbU)
            : { x: wb0.x * (1 - wbU) + wb1.x * wbU, y: wb0.y * (1 - wbU) + wb1.y * wbU };
          const bottomCurved = cp2
            ? getQuadraticBezierPoint(wb3, cp2, wb2, wbU)
            : { x: wb3.x * (1 - wbU) + wb2.x * wbU, y: wb3.y * (1 - wbU) + wb2.y * wbU };

          // Vertical curves (left and right) - sampled at wbV
          const leftCurved = cp3
            ? getQuadraticBezierPoint(wb0, cp3, wb3, wbV)
            : { x: wb0.x * (1 - wbV) + wb3.x * wbV, y: wb0.y * (1 - wbV) + wb3.y * wbV };
          const rightCurved = cp1
            ? getQuadraticBezierPoint(wb1, cp1, wb2, wbV)
            : { x: wb1.x * (1 - wbV) + wb2.x * wbV, y: wb1.y * (1 - wbV) + wb2.y * wbV };

          // Blend horizontal curves (ruled surface from top to bottom)
          const horizontalX = (1 - wbV) * topCurved.x + wbV * bottomCurved.x;
          const horizontalY = (1 - wbV) * topCurved.y + wbV * bottomCurved.y;

          // Blend vertical curves (ruled surface from left to right)
          const verticalX = (1 - wbU) * leftCurved.x + wbU * rightCurved.x;
          const verticalY = (1 - wbU) * leftCurved.y + wbU * rightCurved.y;

          // Bilinear blend of corners (to subtract, avoiding double-counting)
          const bilinearX = (1 - wbU) * (1 - wbV) * wb0.x + wbU * (1 - wbV) * wb1.x
            + (1 - wbU) * wbV * wb3.x + wbU * wbV * wb2.x;
          const bilinearY = (1 - wbU) * (1 - wbV) * wb0.y + wbU * (1 - wbV) * wb1.y
            + (1 - wbU) * wbV * wb3.y + wbU * wbV * wb2.y;

          // Coons patch: horizontal + vertical - bilinear
          const curvedX = horizontalX + verticalX - bilinearX;
          const curvedY = horizontalY + verticalY - bilinearY;

          // Compute warp box linear position (what it would be without curves)
          const wbLinearX = bilinearX;
          const wbLinearY = bilinearY;

          // The displacement from curve is relative to warp box linear position
          const curveDeltaX = curvedX - wbLinearX;
          const curveDeltaY = curvedY - wbLinearY;

          // Smooth falloff at warp box edges
          const blendRadius = 0.1;
          const distToEdge = Math.min(wbU, 1 - wbU, wbV, 1 - wbV);
          const edgeBlend = distToEdge < blendRadius ? distToEdge / blendRadius : 1;

          // Apply curve displacement to perspective position
          x = perspX + curveDeltaX * edgeBlend;
          y = perspY + curveDeltaY * edgeBlend;
        }

        // Calculate edge proximity factor (0 at edges, 1 in center)
        // Use a larger margin to completely prevent displacement near boundaries
        const edgeMargin = 0.15; // 15% margin from edges - more aggressive
        const edgeFalloff = (val) => {
          if (val < edgeMargin) return Math.pow(val / edgeMargin, 2); // Quadratic falloff
          if (val > 1 - edgeMargin) return Math.pow((1 - val) / edgeMargin, 2);
          return 1;
        };
        const edgeFactor = Math.min(edgeFalloff(u), edgeFalloff(v));

        // Skip all displacement effects if we're very close to the edge
        const isNearEdge = u < 0.02 || u > 0.98 || v < 0.02 || v > 0.98;

        // Apply Warp Vectors (Displacement) with edge attenuation
        if (!isNearEdge && warpVectors && warpVectors.length > 0) {
          warpVectors.forEach(vec => {
            const startX = vec.start.x * width;
            const startY = vec.start.y * height;
            const endX = vec.end.x * width;
            const endY = vec.end.y * height;

            const dx = x - startX;
            const dy = y - startY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const radius = 100; // Influence radius

            if (dist < radius) {
              const influence = (1 - dist / radius) ** 2 * edgeFactor;
              x += (endX - startX) * influence;
              y += (endY - startY) * influence;
            }
          });
        }

        // Apply Displacement Map (Luminance-based) with edge attenuation
        // Completely skip if near edge to prevent boundary artifacts
        if (!isNearEdge && displacementMap && displacementScale !== 0 && edgeFactor > 0.01) {
          if (u > 0.49 && u < 0.51 && v > 0.49 && v < 0.51 && j % 10 === 0) {
            console.log('Displacement Debug Center:', {
              hasMask: !!displacementMapMask,
              maskSize: displacementMapMask ? `${displacementMapMask.width}x${displacementMapMask.height}` : 'N/A'
            });

          }
          const mapX = Math.floor(x);
          const mapY = Math.floor(y);
          if (mapX >= 0 && mapX < displacementMap.width && mapY >= 0 && mapY < displacementMap.height) {
            const idx = (mapY * displacementMap.width + mapX) * 4;

            // Calculate Mask Safety Factor (Dead Zone + Smooth Fade)
            // Stricter logic: "Dead Zone" near edge has 0 displacement.
            let maskSafetyFactor = 1.0;
            if (displacementMapMask) {
              const deadZoneRadius = 4; // Pixels from edge with 0 displacement
              const fadeRadius = 12;    // Pixels over which to ramp up strength
              const maxCheckDist = deadZoneRadius + fadeRadius;

              let minDist = maxCheckDist; // Initialize with max distance

              const checkValid = (cx, cy) => {
                if (cx < 0 || cx >= displacementMapMask.width || cy < 0 || cy >= displacementMapMask.height) return false;
                // Check Alpha threshold (lowered to 20 to catch all visible pixels)
                return displacementMapMask.data[(cy * displacementMapMask.width + cx) * 4 + 3] >= 20;
              };

              // 1. Check Center
              if (!checkValid(mapX, mapY)) {
                maskSafetyFactor = 0.0;
              } else {
                // 2. Scan neighborhood to find distance to nearest invalid pixel
                // We use a box scan for efficiency, expanding in rings
                for (let r = 1; r <= maxCheckDist; r++) {
                  let ringValid = true;

                  // Top & Bottom edges of box ring
                  for (let dx = -r; dx <= r; dx++) {
                    if (!checkValid(mapX + dx, mapY - r) || !checkValid(mapX + dx, mapY + r)) {
                      ringValid = false; break;
                    }
                  }
                  if (!ringValid) { minDist = r; break; }

                  // Left & Right edges of box ring (excluding corners checked above)
                  for (let dy = -r + 1; dy <= r - 1; dy++) {
                    if (!checkValid(mapX - r, mapY + dy) || !checkValid(mapX + r, mapY + dy)) {
                      ringValid = false; break;
                    }
                  }
                  if (!ringValid) { minDist = r; break; }
                }

                // Calculate Factor based on Distance
                if (minDist <= deadZoneRadius) {
                  maskSafetyFactor = 0.0; // Strictly safe
                } else {
                  maskSafetyFactor = Math.min(1.0, (minDist - deadZoneRadius) / fadeRadius);
                }
              }
            }



            if (maskSafetyFactor > 0.01) {
              // Resolution-Aware Scaling: Baseline is 1000px width.
              const resolutionScale = width / 1000;

              // Helper for safe luminance sample (Integer Snapping)
              const getSafeLum = (sx, sy) => {
                const ix = Math.floor(sx);
                const iy = Math.floor(sy);
                if (ix < 0 || ix >= displacementMap.width || iy < 0 || iy >= displacementMap.height) return 128;
                const sIdx = (iy * displacementMap.width + ix) * 4;
                if (displacementMapMask && displacementMapMask.data[sIdx + 3] < 20) return 128; // Masked = Neutral
                return displacementMap.data[sIdx] * 0.299 + displacementMap.data[sIdx + 1] * 0.587 + displacementMap.data[sIdx + 2] * 0.114;
              };

              // Scale gradient sampling offset
              // Updated to 7.0 for stronger smoothing
              const offset = 7.0 * resolutionScale;

              const lumL = getSafeLum(mapX - offset, mapY);
              const lumR = getSafeLum(mapX + offset, mapY);
              const lumU = getSafeLum(mapX, mapY - offset);
              const lumD = getSafeLum(mapX, mapY + offset);

              // Normalize gradient
              const dX = (lumR - lumL) / (255 * 2 * offset);
              const dY = (lumD - lumU) / (255 * 2 * offset);

              // Clamp displacement to prevent extreme values that cause folds
              const maxDisplacement = 10 * resolutionScale;

              // Combine Factors with Quadratic Scaling
              const strength = displacementScale * 5.0 * edgeFactor * maskSafetyFactor * resolutionScale * resolutionScale;

              const dispX = Math.max(-maxDisplacement, Math.min(maxDisplacement, dX * strength));
              const dispY = Math.max(-maxDisplacement, Math.min(maxDisplacement, dY * strength));

              x += dispX;
              y += dispY;
            }
          }
        }

        // Apply Edge Buffer Scaling
        if (edgeBuffer > 0) {
          x = centerX + (x - centerX) * scaleX;
          y = centerY + (y - centerY) * scaleY;
        }

        positions.push(x, y, 0);

        let u_val = uv_x + u * uv_w;
        let v_val = uv_y + (1 - v) * uv_h;

        if (edgeBuffer > 0) {
          const uvCenterX = uv_x + uv_w / 2;
          const uvCenterY = uv_y + uv_h / 2;
          u_val = uvCenterX + (u_val - uvCenterX) * scaleX;
          v_val = uvCenterY + (v_val - uvCenterY) * scaleY;
        }

        uvs.push(u_val, v_val);
      }
    }

    const indices = [];
    for (let j = 0; j < segments; j++) {
      for (let i = 0; i < segments; i++) {
        const a = j * (segments + 1) + i;
        const b = j * (segments + 1) + (i + 1);
        const c = (j + 1) * (segments + 1) + (i + 1);
        const d = (j + 1) * (segments + 1) + i;
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }

    geometry.setIndex(indices);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));

    const texture = new THREE.CanvasTexture(image);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    texture.flipY = true;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;

    const material = new THREE.MeshBasicMaterial({ map: debug ? null : texture, transparent: true, wireframe: debug, color: debug ? 0x00ff00 : 0xffffff, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geometry, material);

    scene.add(mesh);

    // Overlay Grid
    if (showGrid && !debug) {
      const gridMaterial = new THREE.MeshBasicMaterial({
        color: 0x00ff00,
        wireframe: true,
        transparent: true,
        side: THREE.DoubleSide,
        depthTest: false // Ensure it renders on top
      });
      const gridMesh = new THREE.Mesh(geometry, gridMaterial);
      gridMesh.renderOrder = 1;
      scene.add(gridMesh);
    }

    renderer.render(scene, camera);

    // Copy to Result Canvas
    const resultCanvas = createHTMLCanvas(width, height);
    const ctx = resultCanvas.getContext('2d');
    ctx.drawImage(renderer.domElement, 0, 0);

    geometry.dispose();
    material.dispose();
    texture.dispose();
    renderer.dispose(); // Dispose local renderer

    return resultCanvas;
  },

  async compose(baseImageUrl, productCanvas) {
    return new Promise((resolve, reject) => {
      const baseImg = new Image()
      baseImg.onload = () => {
        const canvas = createHTMLCanvas(baseImg.width, baseImg.height)
        const ctx = canvas.getContext('2d')
        ctx.drawImage(baseImg, 0, 0)
        const productImg = new Image()
        productImg.onload = () => {
          ctx.drawImage(productImg, 0, 0)
          resolve(canvas)
        }
        productImg.onerror = reject
        productImg.src = productCanvas.toDataURL()
      }
      baseImg.onerror = reject
      baseImg.crossOrigin = 'anonymous'
      baseImg.src = baseImageUrl
    })
  },

  async exportToWebP(canvas, quality = 0.85) {
    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/webp', quality)
    })
  },

  async exportToPNG(canvas) {
    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/png')
    })
  },

  generateDisplacementMapWebGL,
  applyAlphaSmoothingWebGL
}

export default transformEngine

// Apply perspective transform using Three.js
// Apply perspective transform using Three.js
async function applyPerspectiveTransform(image, targetPoints, fit, canvasWidth, canvasHeight, warpVectors = [], verticalAlign = 'center', horizontalAlign = 'center', displacementMap = null, displacementMapMask = null, displacementScale = 0, debug = false, showGrid = false, edgeBuffer = 0, offsets = { x: 0, y: 0 }) {
  console.log('DEBUG_ENTRY: applyPerspectiveTransform', {
    displacementScale,
    hasMap: !!displacementMap,
    mapW: displacementMap?.width,
    hasMask: !!displacementMapMask,
    maskW: displacementMapMask?.width
  });
  const convertFlatArrayToPoints = (flatArray) => {
    const points = []
    for (let i = 0; i < flatArray.length; i += 2) {
      points.push({ x: flatArray[i], y: flatArray[i + 1] })
    }
    return points
  }

  const targetPointsPixels = convertFlatArrayToPoints(targetPoints)

  const width = canvasWidth;
  const height = canvasHeight;
  // const canvas = createHTMLCanvas(width, height) // Removed
  const renderer = await globalRendererPool.acquire(width, height);
  // renderer options set in createRenderer

  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera(0, width, 0, height, -1000, 1000)
  camera.position.z = 10

  const targetX = targetPointsPixels.map(p => p.x)
  const targetY = targetPointsPixels.map(p => p.y)
  const minTargetX = Math.min(...targetX)
  const maxTargetX = Math.max(...targetX)
  const minTargetY = Math.min(...targetY)
  const maxTargetY = Math.max(...targetY)

  const quadWidth = maxTargetX - minTargetX
  const quadHeight = maxTargetY - minTargetY

  const imageAspect = image.width / image.height;
  const quadAspect = calculatePerspectiveAspect(targetPointsPixels);

  // Edge Buffer Scaling Factors
  const scaleX = (edgeBuffer > 0 && quadWidth > 0) ? (quadWidth + edgeBuffer * 2) / quadWidth : 1;
  const scaleY = (edgeBuffer > 0 && quadHeight > 0) ? (quadHeight + edgeBuffer * 2) / quadHeight : 1;
  const centerX = (minTargetX + maxTargetX) / 2;
  const centerY = (minTargetY + maxTargetY) / 2;

  // Use the position in UV calculation
  console.log('DEBUG_PERSPECTIVE_SETUP', { imageAspect, quadAspect, fit });
  const { uv_x, uv_y, uv_w, uv_h } = getTextureUVs(imageAspect, quadAspect, fit, verticalAlign, horizontalAlign, offsets);

  const texture = new THREE.CanvasTexture(image)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy()
  texture.flipY = true;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;

  const geometry = new THREE.BufferGeometry();
  // Dynamic Mesh Resolution: Target ~15px per segment for smooth curves, max 256 for performance.
  const segments = 32;
  console.log('DEBUG_MESH_RES', { width, segments });
  const positions = [];
  const uvs = [];
  const indices = [];

  const p0 = targetPointsPixels[0];
  const p1 = targetPointsPixels[1];
  const p2 = targetPointsPixels[2];
  const p3 = targetPointsPixels[3];

  for (let j = 0; j <= segments; j++) {
    const v = j / segments;
    for (let i = 0; i <= segments; i++) {
      const u = i / segments;

      const top_point = { x: p0.x * (1 - u) + p1.x * u, y: p0.y * (1 - u) + p1.y * u };
      const bottom_point = { x: p3.x * (1 - u) + p2.x * u, y: p3.y * (1 - u) + p2.y * u };

      const t_vert = 1 - v;
      const left_point = { x: p0.x * (1 - t_vert) + p3.x * t_vert, y: p0.y * (1 - t_vert) + p3.y * t_vert };
      const right_point = { x: p1.x * (1 - t_vert) + p2.x * t_vert, y: p1.y * (1 - t_vert) + p2.y * t_vert };

      // Bilinear interpolation for perspective (no curves)
      let x = (1 - u) * (1 - v) * p0.x + u * (1 - v) * p1.x + u * v * p2.x + (1 - u) * v * p3.x;
      let y = (1 - u) * (1 - v) * p0.y + u * (1 - v) * p1.y + u * v * p2.y + (1 - u) * v * p3.y;

      // Calculate edge proximity factor (0 at edges, 1 in center)
      // Use a larger margin to completely prevent displacement near boundaries
      const edgeMargin = 0.15; // 15% margin from edges
      const edgeFalloff = (val) => {
        if (val < edgeMargin) return Math.pow(val / edgeMargin, 2);
        if (val > 1 - edgeMargin) return Math.pow((1 - val) / edgeMargin, 2);
        return 1;
      };
      const edgeFactor = Math.min(edgeFalloff(u), edgeFalloff(v));

      // Skip all displacement effects if we're very close to the edge
      const isNearEdge = u < 0.02 || u > 0.98 || v < 0.02 || v > 0.98;

      // Apply Warp Vectors (Displacement) with edge attenuation
      if (!isNearEdge && warpVectors && warpVectors.length > 0) {
        warpVectors.forEach(vec => {
          const startX = vec.start.x * width;
          const startY = vec.start.y * height;
          const endX = vec.end.x * width;
          const endY = vec.end.y * height;

          const dx = x - startX;
          const dy = y - startY;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const radius = 100;

          if (dist < radius) {
            const influence = (1 - dist / radius) ** 2 * edgeFactor;
            x += (endX - startX) * influence;
            y += (endY - startY) * influence;
          }
        });
      }

      // Apply Displacement Map (Luminance-based) with edge attenuation
      if (!isNearEdge && displacementMap && displacementScale !== 0 && edgeFactor > 0.01) {
        const mapX = x; // Keep float for interpolation
        const mapY = y;
        if (mapX >= 0 && mapX < displacementMap.width && mapY >= 0 && mapY < displacementMap.height) {
          // idx still needed for legacy logs or fallback, but actual interpolation uses mapX/mapY
          const iX = Math.floor(mapX);
          const iY = Math.floor(mapY);
          const idx = (iY * displacementMap.width + iX) * 4;

          // Calculate Mask Safety Factor (Dead Zone + Smooth Fade)
          // Resolution-Aware Scaling: Baseline is 1000px width.
          const resolutionScale = width / 1000;

          let maskSafetyFactor = 1.0;
          if (displacementMapMask) {
            try {
              const deadZoneRadius = 4 * resolutionScale; // Pixels from edge with 0 displacement (Scaled)
              const fadeRadius = 12 * resolutionScale;    // Pixels over which to ramp up strength (Scaled)
              const maxCheckDist = Math.ceil(deadZoneRadius + fadeRadius);
              let minDist = maxCheckDist;

              const checkValid = (cx, cy) => {
                const ix = Math.floor(cx);
                const iy = Math.floor(cy);
                if (ix < 0 || ix >= displacementMapMask.width || iy < 0 || iy >= displacementMapMask.height) return false;
                // Check Alpha threshold
                return displacementMapMask.data[(iy * displacementMapMask.width + ix) * 4 + 3] >= 20;
              };

              // Debug first center pixel
              if (mapX === Math.floor(width / 2) && mapY === Math.floor(height / 2)) {
                console.log('DEBUG_CENTER_PIXEL', { mapX, mapY, isValid: checkValid(mapX, mapY) });
              }

              // 1. Check Center
              if (!checkValid(mapX, mapY)) {
                maskSafetyFactor = 0.0;
              } else {
                // 2. Scan neighborhood
                for (let r = 1; r <= maxCheckDist; r++) {
                  let ringValid = true;
                  for (let dx = -r; dx <= r; dx++) {
                    if (!checkValid(mapX + dx, mapY - r) || !checkValid(mapX + dx, mapY + r)) {
                      ringValid = false; break;
                    }
                  }
                  if (!ringValid) { minDist = r; break; }
                  for (let dy = -r + 1; dy <= r - 1; dy++) {
                    if (!checkValid(mapX - r, mapY + dy) || !checkValid(mapX + r, mapY + dy)) {
                      ringValid = false; break;
                    }
                  }
                  if (!ringValid) { minDist = r; break; }
                }

                // Calculate Factor based on Distance - MOVED INSIDE ELSE
                if (minDist <= deadZoneRadius) {
                  maskSafetyFactor = 0.0; // Strictly safe
                } else {
                  maskSafetyFactor = Math.min(1.0, (minDist - deadZoneRadius) / fadeRadius);
                }
              }
            } catch (e) {
              console.warn('Mask safety check failed, defaulting to 1.0', e);
              maskSafetyFactor = 1.0;
            }
          }
          if (maskSafetyFactor > 0.01) {
            // --- Bilinear Interpolation Helper ---
            const getInterpolatedLum = (fx, fy) => {
              const x0 = Math.floor(fx);
              const y0 = Math.floor(fy);
              const x1 = Math.min(x0 + 1, displacementMap.width - 1);
              const y1 = Math.min(y0 + 1, displacementMap.height - 1);
              const dx = fx - x0;
              const dy = fy - y0;

              const getLumAt = (px, py) => {
                const idx = (py * displacementMap.width + px) * 4;
                // Check exclusion mask if present (simple check)
                if (displacementMapMask && displacementMapMask.data[(py * displacementMapMask.width + px) * 4 + 3] < 20) return 128; // Neutral gray
                return displacementMap.data[idx] * 0.299 + displacementMap.data[idx + 1] * 0.587 + displacementMap.data[idx + 2] * 0.114;
              };

              const l00 = getLumAt(x0, y0);
              const l10 = getLumAt(x1, y0);
              const l01 = getLumAt(x0, y1);
              const l11 = getLumAt(x1, y1);

              const l0 = l00 * (1 - dx) + l10 * dx;
              const l1 = l01 * (1 - dx) + l11 * dx;
              return l0 * (1 - dy) + l1 * dy;
            };

            const centerLum = getInterpolatedLum(mapX, mapY);

            // Resolution scale already defined above

            // Calculate Gradients (Central Difference for smoothness)
            // Scale offset by resolution to attenuate noise (Low-pass filter)
            // Updated to 7.0 for even stronger smoothing as requested
            const offset = 7.0 * resolutionScale;

            const lumL = getInterpolatedLum(Math.max(0, mapX - offset), mapY);
            const lumR = getInterpolatedLum(Math.min(displacementMap.width - 1, mapX + offset), mapY);
            const lumU = getInterpolatedLum(mapX, Math.max(0, mapY - offset));
            const lumD = getInterpolatedLum(mapX, Math.min(displacementMap.height - 1, mapY + offset));

            const dX = (lumR - lumL) / (255 * 2 * offset); // Normalize
            const dY = (lumD - lumU) / (255 * 2 * offset);

            // Soft Clamping (Tanh-like)
            const maxDisplacement = 15 * resolutionScale;

            // Apply resolution scale to strength so visual intensity is constant across resolutions
            // Quadratic scaling required to verify relative size preservation
            const rawDispX = dX * displacementScale * 5.0 * edgeFactor * maskSafetyFactor * resolutionScale * resolutionScale;
            const rawDispY = dY * displacementScale * 5.0 * edgeFactor * maskSafetyFactor * resolutionScale * resolutionScale;

            const dispX = maxDisplacement * Math.tanh(rawDispX / maxDisplacement);
            const dispY = maxDisplacement * Math.tanh(rawDispY / maxDisplacement);

            x += dispX;
            y += dispY;
          }
        }
      }

      // Apply Edge Buffer Scaling
      if (edgeBuffer > 0) {
        x = centerX + (x - centerX) * scaleX;
        y = centerY + (y - centerY) * scaleY;
      }

      positions.push(x, y, 0);

      let u_val = uv_x + u * uv_w;
      let v_val = uv_y + (1 - v) * uv_h;

      if (edgeBuffer > 0) {
        const uvCenterX = uv_x + uv_w / 2;
        const uvCenterY = uv_y + uv_h / 2;
        u_val = uvCenterX + (u_val - uvCenterX) * scaleX;
        v_val = uvCenterY + (v_val - uvCenterY) * scaleY;
      }

      uvs.push(u_val, v_val);
    }
  }

  for (let j = 0; j < segments; j++) {
    for (let i = 0; i < segments; i++) {
      const a = j * (segments + 1) + i;
      const b = j * (segments + 1) + (i + 1);
      const c = (j + 1) * (segments + 1) + (i + 1);
      const d = (j + 1) * (segments + 1) + i;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  geometry.setIndex(indices);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));

  console.log('DEBUG_MESH_GEN', { positions: positions.length, indices: indices.length, expected: (segments + 1) ** 2 * 3 });

  const material = new THREE.MeshBasicMaterial({
    map: debug ? null : texture,
    transparent: true,
    wireframe: debug,
    color: debug ? 0x00ff00 : 0xffffff,
    side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(geometry, material);

  scene.add(mesh)

  // Overlay Grid
  if (showGrid && !debug) {
    const gridMaterial = new THREE.MeshBasicMaterial({
      color: 0x00ff00,
      wireframe: true,
      transparent: true,
      depthTest: false
    });
    const gridMesh = new THREE.Mesh(geometry, gridMaterial);
    gridMesh.renderOrder = 1;
    scene.add(gridMesh);
  }

  renderer.render(scene, camera)

  // Copy to Result Canvas
  const resultCanvas = createHTMLCanvas(width, height);
  const ctx = resultCanvas.getContext('2d');
  ctx.drawImage(renderer.domElement, 0, 0);

  geometry.dispose();
  material.dispose();
  texture.dispose();
  globalRendererPool.release(renderer);

  return resultCanvas;
}

export async function generateDisplacementMapWebGL(img, width, height, exclusionImg) {
  const renderer = await globalRendererPool.acquire(width, height);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, 0, 10);
  camera.position.z = 1;

  // Create a plane
  const geometry = new THREE.PlaneGeometry(width, height);

  // Shader Material for Displacement Calculation
  const uniforms = {
    tDiffuse: { value: new THREE.TextureLoader().load(img.src) }, // Note: This might refetch if not careful, better to use CanvasTexture if img is Image
    tExclusion: { value: exclusionImg ? new THREE.TextureLoader().load(exclusionImg.src) : null },
    hasExclusion: { value: !!exclusionImg }
  };

  // Use CanvasTexture to avoid reloading if it's an Image element/Canvas
  const texture = new THREE.CanvasTexture(img);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  uniforms.tDiffuse.value = texture;

  if (exclusionImg) {
    const exTexture = new THREE.CanvasTexture(exclusionImg);
    exTexture.colorSpace = THREE.SRGBColorSpace;
    uniforms.tExclusion.value = exTexture;
  }

  const material = new THREE.ShaderMaterial({
    uniforms: uniforms,
    vertexShader: `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
    fragmentShader: `
            uniform sampler2D tDiffuse;
            uniform sampler2D tExclusion;
            uniform bool hasExclusion;
            varying vec2 vUv;

            void main() {
                vec4 texColor = texture2D(tDiffuse, vUv);
                
                // If exclusion mask is present and pixel is opaque, set to 128 gray
                if (hasExclusion) {
                    vec4 exColor = texture2D(tExclusion, vUv);
                    if (exColor.a > 0.1) { // Alpha threshold
                         // Grayscale 128 = 0.5
                         gl_FragColor = vec4(0.5, 0.5, 0.5, 1.0);
                         return;
                    }
                }
                
                gl_FragColor = texColor;
            }
        `,
    transparent: true
  });

  const plane = new THREE.Mesh(geometry, material);
  scene.add(plane);

  renderer.render(scene, camera);

  const resultCanvas = createHTMLCanvas(width, height);
  const ctx = resultCanvas.getContext('2d');
  ctx.drawImage(renderer.domElement, 0, 0);

  // Cleanup
  geometry.dispose();
  material.dispose();
  texture.dispose();
  globalRendererPool.release(renderer);
  if (uniforms.tExclusion.value) uniforms.tExclusion.value.dispose();

  return ctx.getImageData(0, 0, width, height);
}

export async function applyAlphaSmoothingWebGL(canvas, contrast = 2.5, threshold = 0.5) {
  const width = canvas.width;
  const height = canvas.height;
  const renderer = await globalRendererPool.acquire(width, height);

  if (!smoothingScene) {
    smoothingScene = new THREE.Scene();
    smoothingCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    smoothingGeometry = new THREE.PlaneGeometry(2, 2);

    smoothingMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        contrast: { value: 2.5 },
        threshold: { value: 0.5 }
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform float contrast;
        uniform float threshold;
        varying vec2 vUv;
        void main() {
          vec4 color = texture2D(tDiffuse, vUv);
          float alpha = color.a;
          if (alpha > 0.0 && alpha < 1.0) {
             // Pivot around threshold (default 0.5)
             // If threshold is 0.6, alpha must be > 0.6 to stay opaque. This shrinks the mask.
             float val = alpha - threshold;
             val = val * contrast;
             val = val + 0.5; // Remap to 0-1 range center
             alpha = clamp(val, 0.0, 1.0);
          }
          gl_FragColor = vec4(color.rgb, alpha);
        }
      `,
      transparent: true
    });

    smoothingPlane = new THREE.Mesh(smoothingGeometry, smoothingMaterial);
    smoothingScene.add(smoothingPlane);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

  smoothingMaterial.uniforms.tDiffuse.value = texture;
  smoothingMaterial.uniforms.contrast.value = contrast;
  smoothingMaterial.uniforms.threshold.value = threshold;

  renderer.render(smoothingScene, smoothingCamera);

  // Return a new canvas with the result
  const resultCanvas = document.createElement('canvas');
  resultCanvas.width = width;
  resultCanvas.height = height;
  resultCanvas.getContext('2d').drawImage(renderer.domElement, 0, 0);

  // Cleanup Texture Only (keep scene/mat/geo)
  texture.dispose();
  globalRendererPool.release(renderer);

  return resultCanvas;
}