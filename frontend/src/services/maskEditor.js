/*
Service functions for mask editor functionality.
*/

export function updateConfigFromMask(maskPoints, canvasWidth, canvasHeight) {
  // Normalize points to 0-1 range
  const normalizedPoints = maskPoints.map(point => ({
    x: point.x / canvasWidth,
    y: point.y / canvasHeight
  }))

  const config = {
    mask: {
      type: 'polygon',
      points: normalizedPoints
    },
    transform: {
      type: 'perspective',
      sourcePoints: normalizedPoints,
      targetPoints: normalizedPoints
    }
  }

  return JSON.stringify(config, null, 2)
}

export function parseConfigToPoints(configJson) {
  try {
    const config = typeof configJson === 'string' ? JSON.parse(configJson) : configJson
    return config.mask?.points || []
  } catch (error) {
    console.error('Error parsing config:', error)
    return []
  }
}

export function validateMaskPoints(points) {
  if (!Array.isArray(points)) return false
  if (points.length !== 4) return false

  // Check if all points have x and y coordinates
  return points.every(point =>
    typeof point.x === 'number' &&
    typeof point.y === 'number' &&
    point.x >= 0 && point.x <= 1 &&
    point.y >= 0 && point.y <= 1
  )
}
