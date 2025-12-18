import cv2
import numpy as np


def create_ultimate_hybrid_mask(img1_path, img2_path, output_path):
    img1 = cv2.imread(img1_path)
    img2 = cv2.imread(img2_path)

    if img1 is None or img2 is None: return

    # 1. Base Difference Map
    lab1 = cv2.cvtColor(img1, cv2.COLOR_BGR2Lab).astype(np.float32)
    lab2 = cv2.cvtColor(img2, cv2.COLOR_BGR2Lab).astype(np.float32)
    diff = np.sqrt(np.sum((lab1 - lab2) ** 2, axis=2))
    diff_norm = cv2.normalize(diff, None, 0, 255, cv2.NORM_MINMAX).astype(np.uint8)
    _, base_thresh = cv2.threshold(diff_norm, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)

    geometric_layer = np.zeros_like(base_thresh)
    organic_layer = np.zeros_like(base_thresh)

    contours, _ = cv2.findContours(base_thresh, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

    for cnt in contours:
        if cv2.contourArea(cnt) < 1500: continue

        area = cv2.contourArea(cnt)
        hull = cv2.convexHull(cnt)
        hull_area = cv2.contourArea(hull)
        solidity = float(area) / hull_area if hull_area > 0 else 0

        peri = cv2.arcLength(cnt, True)
        approx = cv2.approxPolyDP(cnt, 0.03 * peri, True)

        # Decision Logic
        if 4 <= len(approx) <= 5 and solidity > 0.97:
            rect_approx = cv2.approxPolyDP(hull, 0.05 * cv2.arcLength(hull, True), True)
            cv2.fillPoly(geometric_layer, [rect_approx], 255)
        else:
            temp_mask = np.zeros_like(base_thresh)
            cv2.drawContours(temp_mask, [cnt], -1, 255, -1)
            local_segment = cv2.bitwise_and(base_thresh, temp_mask)
            organic_layer = cv2.bitwise_or(organic_layer, local_segment)

    # --- 2. Fix Organic Holes & Polish ---
    # NEW: Fill holes caused by strong shadows before blurring
    organic_layer = cv2.morphologyEx(organic_layer, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))

    # Soften edges without losing shadow regions
    # Removed explicit erosion to prevent mask from shrinking too much (User reported "too eroded")
    # organic_layer_soft = cv2.erode(organic_layer, np.ones((3, 3), np.uint8), iterations=1)
    
    # Slightly increased blur from 5x5 to 9x9 to soften edges naturally without bleeding
    organic_layer_soft = cv2.GaussianBlur(organic_layer, (9, 9), 0)

    # Adjusted stretch: lower subtraction (10 instead of 20) to preserve dark shadow pixels
    organic_layer = np.clip((organic_layer_soft.astype(float) - 10) * 1.4, 0, 255).astype(np.uint8)

    # --- 3. Polish Geometric Layer (Keep Sharp) ---
    geometric_layer = cv2.GaussianBlur(geometric_layer, (3, 3), 0)

    # --- 4. Final Merge ---
    final_mask = cv2.bitwise_or(geometric_layer, organic_layer)
    return final_mask

def generate_and_split_masks(base_path, variant_path, output_dir):
    import os
    
    # Generate combined mask
    # passing None as output_path since we modified create_ultimate_hybrid_mask to return it
    mask = create_ultimate_hybrid_mask(base_path, variant_path, None)
    
    if mask is None:
        return []

    # Find contours on the final mask to split unconnected regions
    # Use binary threshold first to ensure clean separation
    _, binary_mask = cv2.threshold(mask, 10, 255, cv2.THRESH_BINARY)
    
    contours, _ = cv2.findContours(binary_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    
    saved_files = []
    
    # Sort contours by area (largest first)
    contours = sorted(contours, key=cv2.contourArea, reverse=True)
    
    for i, cnt in enumerate(contours):
        area = cv2.contourArea(cnt)
        if area < 5000: # Minimum area threshold to ignore noise
            continue
            
        # Create individual mask for this contour
        single_mask = np.zeros_like(mask)
        cv2.drawContours(single_mask, [cnt], -1, 255, -1)
        
        # Intersect with original mask to keep soft edges within this region
        # But wait, original mask has soft edges. 
        # If we just draw contour as 255, we lose the soft edges.
        # So we should use the single_mask as a stencil to extract from 'mask'.
        
        # Dilate the stencil slightly to capture the soft edges around the contour
        # Increased dilation to (11,11) to ensure we don't cut off the soft edge
        kernel = np.ones((11,11), np.uint8)
        stencil = cv2.dilate(single_mask, kernel, iterations=2)
        
        final_single_mask = cv2.bitwise_and(mask, stencil)
        
        # Convert to BGRA to ensure Alpha channel is correctly interpreted by frontend
        # Create 4-channel image
        h, w = final_single_mask.shape
        bgra_mask = np.zeros((h, w, 4), dtype=np.uint8)
        
        # Set RGB to white (or black?) - Frontend tends to use mask value as alpha or luminance.
        # MaskEditor uses: imgData[(y * w + x) * 4 + 3] > 20 (Alpha check).
        # So we MUST pack the mask into the Alpha channel.
        # We can set RGB to white (255) so visible parts look white.
        bgra_mask[:, :, 0] = 255 # B
        bgra_mask[:, :, 1] = 255 # G
        bgra_mask[:, :, 2] = 255 # R
        bgra_mask[:, :, 3] = final_single_mask # A
        
        # Calculate Oriented Bounding Box (Quad) for perspective
        rect = cv2.minAreaRect(cnt)
        obb_points = cv2.boxPoints(rect)
        obb_points = np.int32(obb_points)
        
        # Calculate Axis-Aligned Bounding Box (AABB)
        x, y, w_aabb, h_aabb = cv2.boundingRect(cnt)
        aabb_points = np.array([
            [x, y],
            [x + w_aabb, y],
            [x + w_aabb, y + h_aabb],
            [x, y + h_aabb]
        ])
        
        # Calculate Areas
        obb_area = rect[1][0] * rect[1][1]
        aabb_area = w_aabb * h_aabb
        
        # Heuristic: Prefer AABB (Upright) if it's within 15% of OBB area
        # This matches frontend `MaskEditor/Transformation.js` logic
        ratio = aabb_area / (obb_area if obb_area > 0 else 1)
        
        if ratio < 1.15:
            final_box = aabb_points
        else:
            final_box = obb_points

        # Sort box points: TL, TR, BR, BL
        h, w = mask.shape[:2]
        
        # We need a consistent order: TL, TR, BR, BL
        # Sort by Y first
        pts = sorted(list(final_box), key=lambda x: x[1])
        top = sorted(pts[:2], key=lambda x: x[0])
        bot = sorted(pts[2:], key=lambda x: x[0])
        ordered_box = [top[0], top[1], bot[1], bot[0]] # TL, TR, BR, BL
        
        normalized_quad = [{"x": float(p[0])/w, "y": float(p[1])/h} for p in ordered_box]

        # Save
        filename = f"mask_{i}.png"
        filepath = os.path.join(output_dir, filename)
        cv2.imwrite(filepath, bgra_mask)
        
        saved_files.append({
            'path': filepath,
            'quad': normalized_quad
        })
        
    return saved_files