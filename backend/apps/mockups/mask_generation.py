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
    organic_layer_soft = cv2.erode(organic_layer, np.ones((3, 3), np.uint8), iterations=1)
    organic_layer_soft = cv2.GaussianBlur(organic_layer_soft, (15, 15), 0)

    # Adjusted stretch: lower subtraction (10 instead of 20) to preserve dark shadow pixels
    organic_layer = np.clip((organic_layer_soft.astype(float) - 10) * 1.4, 0, 255).astype(np.uint8)

    # --- 3. Polish Geometric Layer (Keep Sharp) ---
    geometric_layer = cv2.GaussianBlur(geometric_layer, (3, 3), 0)

    # --- 4. Final Merge ---
    final_mask = cv2.bitwise_or(geometric_layer, organic_layer)

    cv2.imwrite(output_path, final_mask)
    print(f"Hole-fixed mask saved to: {output_path}")