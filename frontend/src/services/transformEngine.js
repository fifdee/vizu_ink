/*
Transform engine for geometric transformations.
Uses Three.js for proper WebGL-based perspective transforms.
*/
import * as THREE from 'three'

const createHTMLCanvas = (width, height) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

function prepareImageForFitMode(image, quadAspect, position = 'center') {
  // Calculate dimensions to fit the image aspect ratio
  const imageAspect = image.width / image.height;

  // Calculate padding needed
  let paddedWidth, paddedHeight, offsetX, offsetY;

  if (imageAspect > quadAspect) {
    // Image is wider - need vertical padding
    paddedWidth = image.width;
    paddedHeight = image.width / quadAspect;
    offsetX = 0;
    offsetY = (paddedHeight - image.height) / 2;
  } else {
    // Image is taller - need horizontal padding
    paddedWidth = image.height * quadAspect;
    paddedHeight = image.height;
    offsetX = (paddedWidth - image.width) / 2;
    offsetY = 0;
  }

  // Adjust position
  // Default to center
  offsetX = (paddedWidth - image.width) / 2;
  offsetY = (paddedHeight - image.height) / 2;

  if (position === 'top') {
    offsetY = 0;
  } else if (position === 'bottom') {
    offsetY = paddedHeight - image.height;
  } else if (position === 'left') {
    offsetX = 0;
  } else if (position === 'right') {
    offsetX = paddedWidth - image.width;
  } else if (position === 'top-left') {
    offsetX = 0; offsetY = 0;
  } else if (position === 'top-right') {
    offsetX = paddedWidth - image.width; offsetY = 0;
  } else if (position === 'bottom-left') {
    offsetX = 0; offsetY = paddedHeight - image.height;
  } else if (position === 'bottom-right') {
    offsetX = paddedWidth - image.width; offsetY = paddedHeight - image.height;
  }

  // Create padded canvas with transparent background
  const canvas = createHTMLCanvas(Math.ceil(paddedWidth), Math.ceil(paddedHeight));
  const ctx = canvas.getContext('2d');

  // Ensure transparent background
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Draw image with offset
  ctx.drawImage(image, offsetX, offsetY);

  return canvas;
}

function getTextureUVs(imageAspect, quadAspect, fit) {
  let uv_x = 0, uv_y = 0, uv_w = 1, uv_h = 1;

  if (fit === 'cover') {
    // Crop image to fill entire quad (may crop edges)
    if (imageAspect > quadAspect) {
      uv_h = 1;
      uv_w = quadAspect / imageAspect;
      uv_x = (1 - uv_w) / 2;
    } else {
      uv_w = 1;
      uv_h = imageAspect / quadAspect;
      uv_y = (1 - uv_h) / 2;
    }
  }
  // For 'fit' mode, we use uv_w=1, uv_h=1 to sample full image
  // The padding is already added by prepareImageForFitMode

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

  async applyTransform(image, transformConfig) {
    console.log('transformEngine.applyTransform called with:', transformConfig ? transformConfig.type : 'null');
    if (!transformConfig) {
      console.log('No transform config, returning image as is');
      return image
    }

    const { type, targetPoints, bendConfig, fit = 'cover', position = 'center', canvasWidth, canvasHeight } = transformConfig
    console.log('Transform details - type:', type, 'has targetPoints:', !!targetPoints, 'fit:', fit, 'canvas:', `${canvasWidth}x${canvasHeight}`);

    // Pre-process image for fit mode
    let imageToTransform = image;
    if (fit === 'fit' || fit === 'contain') {
      // Calculate quad aspect ratio
      let quadAspect;
      if (type === 'perspective' && targetPoints) {
        const points = [];
        for (let i = 0; i < targetPoints.length; i += 2) {
          points.push({ x: targetPoints[i], y: targetPoints[i + 1] });
        }
        const minX = Math.min(...points.map(p => p.x));
        const maxX = Math.max(...points.map(p => p.x));
        const minY = Math.min(...points.map(p => p.y));
        const maxY = Math.max(...points.map(p => p.y));
        quadAspect = (maxX - minX) / (maxY - minY);
      } else if (type === 'bend' && bendConfig) {
        const p0 = bendConfig.points[0];
        const p1 = bendConfig.points[1];
        const p2 = bendConfig.points[2];
        const p3 = bendConfig.points[3];
        const minX = Math.min(p0.x, p1.x, p2.x, p3.x);
        const maxX = Math.max(p0.x, p1.x, p2.x, p3.x);
        const minY = Math.min(p0.y, p1.y, p2.y, p3.y);
        const maxY = Math.max(p0.y, p1.y, p2.y, p3.y);
        quadAspect = (maxX - minX) / (maxY - minY);
      } else {
        quadAspect = canvasWidth / canvasHeight;
      }

      // Prepare padded image
      imageToTransform = prepareImageForFitMode(image, quadAspect, position);
    }

    if (type === 'perspective' && targetPoints) {
      console.log('Calling applyPerspectiveTransform');
      try {
        const result = await applyPerspectiveTransform(imageToTransform, targetPoints, fit, canvasWidth, canvasHeight)
        console.log('applyPerspectiveTransform returned:', result ? `${result.width}x${result.height}` : 'null/undefined');
        return result
      } catch (error) {
        console.error('Error applying perspective transform:', error)
        const canvas = createHTMLCanvas(image.width, image.height)
        const ctx = canvas.getContext('2d')
        ctx.drawImage(image, 0, 0)
        return canvas
      }
    }

    if (type === 'bend' && bendConfig) {
      try {
        const configCopy = { ...transformConfig };
        configCopy.fit = fit;
        configCopy.canvasWidth = canvasWidth;
        configCopy.canvasHeight = canvasHeight;
        return await this.applyBendTransform(imageToTransform, configCopy)
      } catch (error) {
        console.error('Error applying bend transform:', error)
        const canvas = createHTMLCanvas(image.width, image.height)
        const ctx = canvas.getContext('2d')
        ctx.drawImage(image, 0, 0)
        return canvas
      }
    }

    return image
  },

  async applyBendTransform(image, transformConfig) {
    const { bendConfig, fit = 'cover', canvasWidth, canvasHeight } = transformConfig;
    const { points: maskQuadrilateral, controlPoints } = bendConfig;

    const width = canvasWidth;
    const height = canvasHeight;
    const canvas = createHTMLCanvas(width, height);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: false });
    renderer.setSize(width, height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(0, width, 0, height, -1000, 1000);
    camera.position.z = 10;

    const getQuadraticBezierPoint = (p0, p1, p2, t) => {
      const x = (1 - t) * (1 - t) * p0.x + 2 * (1 - t) * t * p1.x + t * t * p2.x;
      const y = (1 - t) * (1 - t) * p0.y + 2 * (1 - t) * t * p1.y + t * t * p2.y;
      return { x, y };
    };

    const segments = 32;
    const geometry = new THREE.BufferGeometry();
    const positions = [];
    const uvs = [];

    const p0 = maskQuadrilateral[0];
    const p1 = maskQuadrilateral[1];
    const p2 = maskQuadrilateral[2];
    const p3 = maskQuadrilateral[3];

    const cp0 = controlPoints[0];
    const cp1 = controlPoints[1];
    const cp2 = controlPoints[2];
    const cp3 = controlPoints[3];

    const minX = Math.min(p0.x, p1.x, p2.x, p3.x);
    const maxX = Math.max(p0.x, p1.x, p2.x, p3.x);
    const minY = Math.min(p0.y, p1.y, p2.y, p3.y);
    const maxY = Math.max(p0.y, p1.y, p2.y, p3.y);
    const quadAspect = (maxX - minX) / (maxY - minY);
    const imageAspect = image.width / image.height;
    const { uv_x, uv_y, uv_w, uv_h } = getTextureUVs(imageAspect, quadAspect, fit);

    for (let j = 0; j <= segments; j++) {
      const v = j / segments;
      for (let i = 0; i <= segments; i++) {
        const u = i / segments;

        // Top/Bottom interpolations follow 'u' (0=Left, 1=Right)
        const top_point = cp0 ? getQuadraticBezierPoint(p0, cp0, p1, u) : { x: p0.x * (1 - u) + p1.x * u, y: p0.y * (1 - u) + p1.y * u };
        const bottom_point = cp2 ? getQuadraticBezierPoint(p3, cp2, p2, u) : { x: p3.x * (1 - u) + p2.x * u, y: p3.y * (1 - u) + p2.y * u };

        // FIX: Left/Right interpolations are defined Top->Bottom (p0->p3), but loop 'v' goes Bottom->Top (0->1).
        // We use (1-v) here so that at v=0 (Bottom) we pick point near p3, and at v=1 (Top) we pick point near p0.
        const t_vert = 1 - v;
        const left_point = cp3 ? getQuadraticBezierPoint(p0, cp3, p3, t_vert) : { x: p0.x * (1 - t_vert) + p3.x * t_vert, y: p0.y * (1 - t_vert) + p3.y * t_vert };
        const right_point = cp1 ? getQuadraticBezierPoint(p1, cp1, p2, t_vert) : { x: p1.x * (1 - t_vert) + p2.x * t_vert, y: p1.y * (1 - t_vert) + p2.y * t_vert };

        // Coons Patch interpolation
        const x = v * top_point.x + (1 - v) * bottom_point.x + (1 - u) * left_point.x + u * right_point.x
          - ((1 - u) * v * p0.x + u * v * p1.x + u * (1 - v) * p2.x + (1 - u) * (1 - v) * p3.x);
        const y = v * top_point.y + (1 - v) * bottom_point.y + (1 - u) * left_point.y + u * right_point.y
          - ((1 - u) * v * p0.y + u * v * p1.y + u * (1 - v) * p2.y + (1 - u) * (1 - v) * p3.y);

        positions.push(x, y, 0);

        // UV Mapping: v=1 corresponds to Top Mesh. We map this to Top Image (UV Y=0 approx, if flipY=false)
        uvs.push(uv_x + u * uv_w, uv_y + (1 - v) * uv_h);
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
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    // FIX: Disable flipY to match our manual UV mapping logic and coordinate system
    texture.flipY = false;

    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geometry, material);

    scene.add(mesh);
    renderer.render(scene, camera);

    geometry.dispose();
    material.dispose();
    texture.dispose();
    renderer.dispose();

    return canvas;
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
  }
}

// Apply perspective transform using Three.js
async function applyPerspectiveTransform(image, targetPoints, fit, canvasWidth, canvasHeight) {
  console.log('applyPerspectiveTransform called:', {
    imageSize: `${image.width}x${image.height}`,
    targetPoints,
    fit,
    canvasSize: `${canvasWidth}x${canvasHeight}`
  });

  const convertFlatArrayToPoints = (flatArray) => {
    const points = []
    for (let i = 0; i < flatArray.length; i += 2) {
      points.push({ x: flatArray[i], y: flatArray[i + 1] })
    }
    return points
  }

  const targetPointsPixels = convertFlatArrayToPoints(targetPoints)
  console.log('targetPointsPixels:', targetPointsPixels);

  const width = canvasWidth;
  const height = canvasHeight;
  const canvas = createHTMLCanvas(width, height)
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: false });
  renderer.setSize(width, height, false)
  renderer.outputColorSpace = THREE.SRGBColorSpace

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
  const quadAspect = quadWidth / quadHeight;

  const { uv_x, uv_y, uv_w, uv_h } = getTextureUVs(imageAspect, quadAspect, fit);

  const texture = new THREE.CanvasTexture(image)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.generateMipmaps = false
  texture.minFilter = THREE.LinearFilter
  // FIX: Consistent flipY setting
  texture.flipY = false;

  const geometry = new THREE.BufferGeometry();
  const segments = 32;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let j = 0; j <= segments; j++) {
    const v = j / segments;
    for (let i = 0; i <= segments; i++) {
      const u = i / segments;

      const p0 = targetPointsPixels[0];
      const p1 = targetPointsPixels[1];
      const p2 = targetPointsPixels[2];
      const p3 = targetPointsPixels[3];

      // Perspective is linear, but we match the logic structure
      // top/bottom interpolate x
      const top_point = { x: p0.x * (1 - u) + p1.x * u, y: p0.y * (1 - u) + p1.y * u };
      const bottom_point = { x: p3.x * (1 - u) + p2.x * u, y: p3.y * (1 - u) + p2.y * u };

      // FIX: Use (1-v) for vertical edges to match geometry unwinding
      const t_vert = 1 - v;
      const left_point = { x: p0.x * (1 - t_vert) + p3.x * t_vert, y: p0.y * (1 - t_vert) + p3.y * t_vert };
      const right_point = { x: p1.x * (1 - t_vert) + p2.x * t_vert, y: p1.y * (1 - t_vert) + p2.y * t_vert };

      const x = v * top_point.x + (1 - v) * bottom_point.x + (1 - u) * left_point.x + u * right_point.x
        - ((1 - u) * v * p0.x + u * v * p1.x + u * (1 - v) * p2.x + (1 - u) * (1 - v) * p3.x);
      const y = v * top_point.y + (1 - v) * bottom_point.y + (1 - u) * left_point.y + u * right_point.y
        - ((1 - u) * v * p0.y + u * v * p1.y + u * (1 - v) * p2.y + (1 - u) * (1 - v) * p3.y);

      positions.push(x, y, 0);
      uvs.push(uv_x + u * uv_w, uv_y + (1 - v) * uv_h);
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

  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true });
  const mesh = new THREE.Mesh(geometry, material);

  scene.add(mesh)
  renderer.render(scene, camera)

  console.log('Perspective transform rendered, canvas size:', `${canvas.width}x${canvas.height}`);

  geometry.dispose()
  material.dispose()
  texture.dispose()
  renderer.dispose()

  return canvas
}