
import os

# 1. Update Transformation.js (Mask the Displacement Map)
trans_path = r'c:\Users\fifde\Documents\mockups_project\frontend\src\components\editor\MaskEditor\Transformation.js'
with open(trans_path, 'r', encoding='utf-8') as f:
    trans_content = f.read()

# Logic: After drawing baseImg with blur, cut it with mask
if "dispCtx.filter = 'none';" in trans_content:
    if "globalCompositeOperation = 'destination-in'" not in trans_content:
        trans_content = trans_content.replace(
            "dispCtx.filter = 'none';",
            "dispCtx.filter = 'none';\n        // Mask the displacement map\n        dispCtx.globalCompositeOperation = 'destination-in';\n        dispCtx.drawImage(state.foldExclusionCanvas || maskCanvas, 0, 0, dispCanvas.width, dispCanvas.height);\n        dispCtx.globalCompositeOperation = 'source-over';"
        )
        print("Updated Transformation.js to mask displacement map")
    else:
        print("Transformation.js already masked?")
else:
    # Fallback if previous blur replacement looked different?
    # I replaced it with: "dispCtx.filter = 'blur(1px)';\n        dispCtx.drawImage(baseImg, 0, 0);\n        dispCtx.filter = 'none';"
    if "dispCtx.drawImage(baseImg, 0, 0)" in trans_content:
         # Apply both blur and mask if not present
         pass # Assume the previous step worked or this block is complex. 
         # Let's try replacing the blur block I added
         trans_content = trans_content.replace(
            "dispCtx.filter = 'none';",
            "dispCtx.filter = 'none';\n            dispCtx.globalCompositeOperation = 'destination-in';\n            dispCtx.drawImage(effectiveMaskCanvas, 0, 0, dispCanvas.width, dispCanvas.height);\n            dispCtx.globalCompositeOperation = 'source-over';"
         )
         print("Updated Transformation.js (Variant 2)")

with open(trans_path, 'w', encoding='utf-8') as f:
    f.write(trans_content)


# 2. Update transformEngine.js (Alpha-Aware Gradient)
engine_path = r'c:\Users\fifde\Documents\mockups_project\frontend\src\services\transformEngine.js'
with open(engine_path, 'r', encoding='utf-8') as f:
    engine_content = f.read()

# Logic: Replace the standard gradient calculation with alpha-checked version
# We need to do this for both applyBendTransform and applyPerspectiveTransform.

# The block to find:
old_block = """            // Calculate gradient (simple difference with neighbors)
            let lumX = lum;
            let lumY = lum;

            if (mapX + 1 < displacementMap.width) {
              const idxRight = (mapY * displacementMap.width + (mapX + 1)) * 4;
              lumX = displacementMap.data[idxRight] * 0.299 + displacementMap.data[idxRight + 1] * 0.587 + displacementMap.data[idxRight + 2] * 0.114;
            }
            if (mapY + 1 < displacementMap.height) {
              const idxDown = ((mapY + 1) * displacementMap.width + mapX) * 4;
              lumY = displacementMap.data[idxDown] * 0.299 + displacementMap.data[idxDown + 1] * 0.587 + displacementMap.data[idxDown + 2] * 0.114;
            }"""

new_block = """            // Calculate gradient (Alpha-Aware)
            let lumX = lum;
            let lumY = lum;

            // Only calculate gradient if pixel itself is valid
            if (displacementMap.data[idx + 3] > 10) {
                if (mapX + 1 < displacementMap.width) {
                  const idxRight = (mapY * displacementMap.width + (mapX + 1)) * 4;
                  // Only use neighbor if it is opaque enough
                  if (displacementMap.data[idxRight + 3] > 10) {
                      lumX = displacementMap.data[idxRight] * 0.299 + displacementMap.data[idxRight + 1] * 0.587 + displacementMap.data[idxRight + 2] * 0.114;
                  }
                }
                if (mapY + 1 < displacementMap.height) {
                  const idxDown = ((mapY + 1) * displacementMap.width + mapX) * 4;
                  if (displacementMap.data[idxDown + 3] > 10) {
                      lumY = displacementMap.data[idxDown] * 0.299 + displacementMap.data[idxDown + 1] * 0.587 + displacementMap.data[idxDown + 2] * 0.114;
                  }
                }
            } else {
               // Pixel is transparent, no displacement
               lumX = lum; lumY = lum;
            }"""

if old_block in engine_content:
    engine_content = engine_content.replace(old_block, new_block)
    print("Updated transformEngine.js with Alpha-Aware Gradient")
    with open(engine_path, 'w', encoding='utf-8') as f:
        f.write(engine_content)
else:
    print("Warning: transformEngine gradient block not found (Format mismatch?)")
    # Debug: Print a snippet to verify
    start_idx = engine_content.find("Calculate gradient")
    if start_idx != -1:
        print("Found at:", start_idx)
        print(engine_content[start_idx:start_idx+200])

