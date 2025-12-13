
import os

file_path = r'c:\Users\fifde\Documents\mockups_project\frontend\src\components\editor\MaskEditor\Transformation.js'

# Read original
with open(file_path, 'r', encoding='utf-8') as f:
    content = f.read()

# I will find the start and end of the function manually using specific persistent markers
start_marker = "export function fitPrintAreaToMask(maskCtx, width, height, quad, safetyMargin = 0.1) {"
end_marker = "export async function generatePreview"

# New content for the function
new_function = """export function fitPrintAreaToMask(maskCtx, width, height, quad, safetyMargin = 0.15) {
    const imgData = maskCtx.getImageData(0, 0, width, height).data

    // Helper: Check if a UV point is inside the mask
    const isUVInside = (u, v) => {
        const p = getPointAtUV(u, v, quad)
        const px = Math.floor(p.x)
        const py = Math.floor(p.y)
        if (px < 0 || px >= width || py < 0 || py >= height) return false
        return imgData[(py * width + px) * 4 + 3] > 20
    }

    // 1. Find Seed (Start Higher at 0.4 for Chest Placement)
    let seedU = 0.5, seedV = 0.4
    // If 0.4 is invalid (e.g. low neck), try checking down/up
    if (!isUVInside(seedU, seedV)) {
        const candidates = [
            { u: 0.5, v: 0.5 }, { u: 0.5, v: 0.3 }, // Center, Higher
            { u: 0.5, v: 0.6 }, { u: 0.5, v: 0.25 }, // Lower, Very High
            { u: 0.4, v: 0.4 }, { u: 0.6, v: 0.4 }  // Side checks
        ]
        const valid = candidates.find(c => isUVInside(c.u, c.v))
        if (valid) {
            seedU = valid.u; seedV = valid.v
        } else {
            // No valid seed found near center, probably empty mask or weird
            return { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }
        }
    }

    // 2. Initialize Box at Seed
    let u1 = seedU, v1 = seedV, u2 = seedU, v2 = seedV

    // 3. Expansion Loop
    const step = 0.005 
    const maxIter = 200 
    
    let blockedL = false, blockedR = false, blockedT = false, blockedB = false

    // Helper: Check if a strip is valid
    const isStripValid = (side, val) => {
        const uStart = side === 'left' || side === 'right' ? val : u1
        const uEnd = side === 'left' || side === 'right' ? val : u2
        const vStart = side === 'top' || side === 'bottom' ? val : v1
        const vEnd = side === 'top' || side === 'bottom' ? val : v2

        // Check points along the strip
        const checks = 12
        for (let i = 0; i <= checks; i++) {
            const t = i / checks
            const u = uStart + (uEnd - uStart) * t
            const v = vStart + (vEnd - vStart) * t
            if (!isUVInside(u, v)) return false
        }
        return true
    }

    for (let i = 0; i < maxIter; i++) {
        let expanded = false

        // Expand Left
        if (!blockedL) {
            if (u1 - step > 0 && isStripValid('left', u1 - step)) {
                u1 -= step; expanded = true
            } else blockedL = true
        }
        
        // Expand Right
        if (!blockedR) {
            if (u2 + step < 1 && isStripValid('right', u2 + step)) {
                u2 += step; expanded = true
            } else blockedR = true
        }

        // Expand Top
        if (!blockedT) {
            if (v1 - step > 0 && isStripValid('top', v1 - step)) {
                v1 -= step; expanded = true
            } else blockedT = true
        }

        // Expand Bottom
        if (!blockedB) {
            if (v2 + step < 1 && isStripValid('bottom', v2 + step)) {
                v2 += step; expanded = true
            } else blockedB = true
        }

        if (!expanded) break
    }

    // 4. Apply safety margin and heuristics
    let w = u2 - u1
    let h = v2 - v1

    // Heuristic: If the found box is very "square" or "landscape" on a "portrait" mask (e.g. t-shirt),
    // we often want to constrain the width slightly more to look like a "chest print".
    // 15% margin is a good start.
    const pw = w * (safetyMargin / 2)
    const ph = h * (safetyMargin / 2)

    return {
        x: Math.max(0, u1 + pw),
        y: Math.max(0, v1 + ph),
        w: Math.max(0.01, w - pw * 2),
        h: Math.max(0.01, h - ph * 2)
    }
}
"""

if start_marker not in content:
    print("Start marker not found")
    exit(1)

parts = content.split(start_marker)
prefix = parts[0]
remainder = parts[1]

if end_marker not in remainder:
    print("End marker not found")
    exit(1)

suffix = remainder.split(end_marker)[1]
# Reconstruct but use split[0] logic correctly.
# prefix + new_function + newline + end_marker + suffix

# Wait, split(end_marker) on remainder will give [body_of_old_func, rest_of_file]
# So:
old_body, rest_of_file = remainder.split(end_marker, 1)

new_content = prefix + new_function + "\n\n" + end_marker + rest_of_file

with open(file_path, 'w', encoding='utf-8') as f:
    f.write(new_content)

print("Successfully replaced fitPrintAreaToMask")
