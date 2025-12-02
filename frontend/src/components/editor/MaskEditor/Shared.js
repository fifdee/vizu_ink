
// Math & Geometry Helpers

export function getPointAtUV(u, v, quad) {
    // Bilinear interpolation of the quad
    const p0 = quad[0]
    const p1 = quad[1]
    const p2 = quad[2]
    const p3 = quad[3]

    const topX = p0.x * (1 - u) + p1.x * u
    const topY = p0.y * (1 - u) + p1.y * u

    const bottomX = p3.x * (1 - u) + p2.x * u
    const bottomY = p3.y * (1 - u) + p2.y * u

    const x = topX * (1 - v) + bottomX * v
    const y = topY * (1 - v) + bottomY * v

    return { x, y }
}

export function getBezierExtrema(p0, p2, p1) {
    // Quadratic Bezier: B(t) = (1-t)^2 P0 + 2(1-t)t P1 + t^2 P2
    // Derivative roots for extrema
    const tX = (p0.x - p1.x) / (p0.x - 2 * p1.x + p2.x)
    const tY = (p0.y - p1.y) / (p0.y - 2 * p1.y + p2.y)

    const xValues = [p0.x, p2.x]
    const yValues = [p0.y, p2.y]

    if (tX > 0 && tX < 1) {
        const x = (1 - tX) ** 2 * p0.x + 2 * (1 - tX) * tX * p1.x + tX ** 2 * p2.x
        xValues.push(x)
    }
    if (tY > 0 && tY < 1) {
        const y = (1 - tY) ** 2 * p0.y + 2 * (1 - tY) * tY * p1.y + tY ** 2 * p2.y
        yValues.push(y)
    }

    return {
        minX: Math.min(...xValues),
        maxX: Math.max(...xValues),
        minY: Math.min(...yValues),
        maxY: Math.max(...yValues)
    }
}

export function getShapeBoundingBox(quad, controlPoints) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity

    for (let i = 0; i < 4; i++) {
        const p1 = quad[i]
        const p2 = quad[(i + 1) % 4]
        const cp = controlPoints[i]

        if (cp) {
            // Bezier extrema
            const extrema = getBezierExtrema(p1, p2, cp)
            minX = Math.min(minX, extrema.minX)
            maxX = Math.max(maxX, extrema.maxX)
            minY = Math.min(minY, extrema.minY)
            maxY = Math.max(maxY, extrema.maxY)
        } else {
            // Line segment
            minX = Math.min(minX, p1.x, p2.x)
            maxX = Math.max(maxX, p1.x, p2.x)
            minY = Math.min(minY, p1.y, p2.y)
            maxY = Math.max(maxY, p1.y, p2.y)
        }
    }
    return { minX, maxX, minY, maxY }
}

export function isPointInPolygon(p, polygon) {
    let inside = false
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const xi = polygon[i].x, yi = polygon[i].y
        const xj = polygon[j].x, yj = polygon[j].y

        const intersect = ((yi > p.y) !== (yj > p.y)) &&
            (p.x < (xj - xi) * (p.y - yi) / (yj - yi) + xi)
        if (intersect) inside = !inside
    }
    return inside
}

export function calculateBoundaryPoints(maskCtx, width, height) {
    const data = maskCtx.getImageData(0, 0, width, height).data
    const boundaryPoints = []

    // Simple edge detection: check if pixel is opaque and has transparent neighbor
    // Optimization: Skip pixels to reduce count
    const step = 4
    for (let y = 0; y < height; y += step) {
        for (let x = 0; x < width; x += step) {
            const i = (y * width + x) * 4
            if (data[i + 3] > 0) {
                // Check neighbors
                let isEdge = false
                if (x === 0 || x === width - 1 || y === 0 || y === height - 1) isEdge = true
                else {
                    const top = ((y - 1) * width + x) * 4 + 3
                    const bottom = ((y + 1) * width + x) * 4 + 3
                    const left = (y * width + (x - 1)) * 4 + 3
                    const right = (y * width + (x + 1)) * 4 + 3
                    if (data[top] === 0 || data[bottom] === 0 || data[left] === 0 || data[right] === 0) {
                        isEdge = true
                    }
                }

                if (isEdge) {
                    boundaryPoints.push({ x, y })
                }
            }
        }
    }
    return boundaryPoints
}

export function checkMaskCoverage(quad, boundaryPoints) {
    // Check if all boundary points are inside the quad
    // Optimization: Check if point is inside the polygon defined by the quad.

    // Pre-calculate quad polygon
    const poly = quad

    for (const p of boundaryPoints) {
        if (!isPointInPolygon(p, poly)) {
            return false
        }
    }
    return true
}

export function getUVAtPoint(px, py, quad) {
    // Iterative solver (Newton-Raphson)
    let u = 0.5, v = 0.5
    for (let i = 0; i < 5; i++) {
        const p = getPointAtUV(u, v, quad)
        const resX = p.x - px
        const resY = p.y - py

        // Jacobian
        // dP/du = (1-v)(P1-P0) + v(P2-P3)
        // dP/dv = (1-u)(P3-P0) + u(P2-P1)
        const p0 = quad[0], p1 = quad[1], p2 = quad[2], p3 = quad[3]

        const dPduX = (1 - v) * (p1.x - p0.x) + v * (p2.x - p3.x)
        const dPduY = (1 - v) * (p1.y - p0.y) + v * (p2.y - p3.y)

        const dPdvX = (1 - u) * (p3.x - p0.x) + u * (p2.x - p1.x)
        const dPdvY = (1 - u) * (p3.y - p0.y) + u * (p2.y - p1.y)

        const det = dPduX * dPdvY - dPduY * dPdvX
        if (Math.abs(det) < 0.0001) break // Singularity

        const du = (dPdvY * resX - dPdvX * resY) / det
        const dv = (dPduX * resY - dPduY * resX) / det

        u -= du
        v -= dv
    }
    return { u, v }
}

// UI Helpers

export function createTab(id, label, active = false) {
    const btn = document.createElement('button')
    btn.className = `flex-1 py-3 text-sm font-medium text-center transition-colors ${active ? 'text-primary-600 border-b-2 border-primary-600 bg-primary-50' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'}`
    btn.textContent = label
    btn.dataset.tab = id
    return btn
}

export function createOpBtn(id, icon, label, active = false) {
    const btn = document.createElement('button')
    btn.className = `flex-1 flex items-center justify-center py-2 px-3 rounded-lg border transition-all ${active ? 'border-primary-500 bg-primary-50 text-primary-700' : 'border-gray-200 hover:border-gray-300 text-gray-600'}`
    btn.dataset.op = id
    btn.innerHTML = `
    ${icon}
    <span class="text-sm ml-2 font-medium">${label}</span>
  `
    return btn
}

export function createToolBtn(id, icon, label, active = false) {
    const btn = document.createElement('button')
    btn.className = `flex flex-col items-center justify-center p-2 rounded-lg border transition-all ${active ? 'border-primary-500 bg-primary-50 text-primary-700' : 'border-gray-200 hover:border-gray-300 text-gray-600'}`
    btn.dataset.tool = id
    btn.innerHTML = `
    ${icon}
    <span class="text-xs mt-1">${label}</span>
  `
    return btn
}

export function createSectionHeader(title) {
    const h = document.createElement('h4')
    h.className = 'text-sm font-semibold text-gray-900 mb-2'
    h.textContent = title
    return h
}

export function createWarpToolBtn(id, label, active = false) {
    const btn = document.createElement('button')
    btn.className = `flex-1 py-1.5 px-2 text-xs font-medium rounded border transition-colors ${active ? 'bg-primary-50 border-primary-500 text-primary-700' : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'}`
    btn.textContent = label
    btn.dataset.warpTool = id
    return btn
}

export function createPlacementRadio(value, label, checked = false) {
    const wrapper = document.createElement('label')
    wrapper.className = 'flex items-center cursor-pointer'
    wrapper.innerHTML = `
    <input type="radio" name="image_placement_mode" value="${value}" ${checked ? 'checked' : ''} class="h-4 w-4 text-primary-600 focus:ring-primary-500 border-gray-300 accent-primary-600">
    <span class="ml-2 text-sm text-gray-700">${label}</span>
  `
    return wrapper
}

export function createVAlignRadio(value, label, checked = false) {
    const wrapper = document.createElement('label')
    wrapper.className = 'flex items-center cursor-pointer'
    wrapper.innerHTML = `
    <input type="radio" name="vertical_alignment" value="${value}" ${checked ? 'checked' : ''} class="h-4 w-4 text-primary-600 focus:ring-primary-500 border-gray-300 accent-primary-600">
    <span class="ml-1.5 text-xs text-gray-700 capitalize">${label}</span>
  `
    return wrapper
}

export function createHAlignRadio(value, label, checked = false) {
    const wrapper = document.createElement('label')
    wrapper.className = 'flex items-center cursor-pointer'
    wrapper.innerHTML = `
    <input type="radio" name="horizontal_alignment" value="${value}" ${checked ? 'checked' : ''} class="h-4 w-4 text-primary-600 focus:ring-primary-500 border-gray-300 accent-primary-600">
    <span class="ml-1.5 text-xs text-gray-700 capitalize">${label}</span>
  `
    return wrapper
}

export function drawSmoothPath(ctx, points) {
    if (points.length < 2) return

    ctx.beginPath()
    ctx.moveTo(points[0].x, points[0].y)

    for (let i = 1; i < points.length - 1; i++) {
        const xc = (points[i].x + points[i + 1].x) / 2
        const yc = (points[i].y + points[i + 1].y) / 2
        ctx.quadraticCurveTo(points[i].x, points[i].y, xc, yc)
    }

    // Connect to last point
    ctx.lineTo(points[points.length - 1].x, points[points.length - 1].y)
    ctx.stroke()
}
