import cv2
import numpy as np
import os

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_MODEL_PATH = os.path.join(CURRENT_DIR, 'ESPCN_x4.pb')


def create_enhanced_diff_mask(white_img_path, green_img_path, threshold=75, model_path=DEFAULT_MODEL_PATH):
    """
    Tworzy maskę różnicową po uprzednim powiększeniu obrazów metodą FSRCNN (4x upscale).

    :param white_img_path: Ścieżka do obrazu białego.
    :param green_img_path: Ścieżka do obrazu zielonego.
    :param output_path: Ścieżka zapisu wynikowej maski.
    :param model_path: Ścieżka do pliku modelu FSRCNN_x4.pb.
    :param threshold: Czułość wykrywania różnicy.
    """

    # 1. Weryfikacja plików
    if not os.path.exists(model_path):
        print(f"Błąd: Nie znaleziono modelu pod ścieżką: {model_path}")
        print("Pobierz go z: https://github.com/Saafke/FSRCNN_Tensorflow/tree/master/models")
        return

    img_white = cv2.imread(white_img_path)
    img_green = cv2.imread(green_img_path)

    if img_white is None or img_green is None:
        print("Błąd: Nie można wczytać obrazów wejściowych.")
        return

    # 2. Inicjalizacja Super Resolution (FSRCNN)
    print("Inicjalizacja modelu...")
    sr = cv2.dnn_superres.DnnSuperResImpl_create()
    sr.readModel(model_path)

    # "fsrcnn" to nazwa algorytmu, 4 to skala powiększenia
    sr.setModel("espcn", 4)

    # Opcjonalnie: Włącz akcelerację GPU (jeśli masz kartę NVIDIA i skonfigurowane CUDA)
    # sr.setPreferableBackend(cv2.dnn.DNN_BACKEND_CUDA)
    # sr.setPreferableTarget(cv2.dnn.DNN_TARGET_CUDA)

    print(f"Upscaling obrazów (to może chwilę potrwać)...")

    # 3. Upscaling (Powiększanie 4x)
    # Uwaga: Obrazy będą 4x większe w szerokości i wysokości (16x więcej pikseli)
    upscaled_white = sr.upsample(img_white)
    upscaled_green = sr.upsample(img_green)

    if upscaled_white.shape != upscaled_green.shape:
        print("Błąd: Wymiary po upscalingu się różnią (mało prawdopodobne, ale możliwe przy różnych wejściach).")
        return

    # 4. Konwersja do LAB i dalsze przetwarzanie (identyczne jak w oryginale)
    lab_white = cv2.cvtColor(upscaled_white, cv2.COLOR_BGR2LAB)
    lab_green = cv2.cvtColor(upscaled_green, cv2.COLOR_BGR2LAB)

    _, a_w, b_w = cv2.split(lab_white)
    _, a_g, b_g = cv2.split(lab_green)

    diff_a = cv2.absdiff(a_w, a_g)
    diff_b = cv2.absdiff(b_w, b_g)
    diff_color = cv2.add(diff_a, diff_b)

    # 5. Progowanie
    _, mask = cv2.threshold(diff_color, threshold, 255, cv2.THRESH_BINARY)

    # 6. Czyszczenie szumów (Morfologia)
    # Zwiększamy nieco rozmiar kernela, ponieważ obraz jest teraz 4x większy
    kernel = np.ones((9, 9), np.uint8)

    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel, iterations=1)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel, iterations=1)

    mask = cv2.resize(mask, (img_white.shape[1], img_white.shape[0]), interpolation=cv2.INTER_AREA)

    return mask


def iterative_polygon_simplification(hull):
    """
    Simplifies a polygon (hull) down to 4 vertices by iteratively removing 
    the vertex that forms the smallest area triangle with its neighbors.
    Visvalingam-Whyatt algorithm variant.
    """
    poly = hull.reshape(-1, 2).tolist()
    
    if len(poly) <= 4:
        return hull
        
    def tri_area(p1, p2, p3):
        return 0.5 * abs(p1[0]*(p2[1]-p3[1]) + p2[0]*(p3[1]-p1[1]) + p3[0]*(p1[1]-p2[1]))
        
    while len(poly) > 4:
        min_area = float('inf')
        remove_idx = -1
        
        n = len(poly)
        for i in range(n):
            prev = poly[(i-1+n) % n]
            curr = poly[i]
            next = poly[(i+1) % n]
            area = tri_area(prev, curr, next)
            
            if area < min_area:
                min_area = area
                remove_idx = i
                
        poly.pop(remove_idx)
        
    return np.array(poly).reshape(-1, 1, 2)

def classify_context(tags, prompt):
    keywords_screen = ['screen', 'phone', 'laptop', 'monitor', 'display', 'iphone', 'android', 'ipad', 'tablet', 'macbook', 'device', 'smartphone']
    keywords_apparel = ['shirt', 't-shirt', 'hoodie', 'sweatshirt', 'top', 'clothing', 'apparel', 'wear', 'garment', 'sleeve']
    
    text = " ".join(tags).lower() + " " + (prompt or "").lower()
    
    screen_score = sum(1 for k in keywords_screen if k in text)
    apparel_score = sum(1 for k in keywords_apparel if k in text)
    
    if screen_score > apparel_score: return 'screen'
    if apparel_score > screen_score: return 'apparel'
    return 'screen' # Default to screen/perspective if unsure, or create fallback logic

def generate_and_split_masks(base_path, variant_path, output_dir, context={}):
    import os
    
    # Generate combined mask
    # passing None as output_path since we modified create_ultimate_hybrid_mask to return it
    mask = create_enhanced_diff_mask(base_path, variant_path, threshold=75)
    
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
        
        # Calculate Oriented Bounding Box (Quad)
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
        
        # Determine Algorithm Mode
        category = classify_context(context.get('tags', []), context.get('prompt', ''))
        
        final_box = None
        
        # Mode: Screen (Perspective) -> Use Iterative Simplification
        if category == 'screen':
            # Simplify hull to finding "best 4 corners"
            hull = cv2.convexHull(cnt)
            simplified_quad = iterative_polygon_simplification(hull)
            
            if len(simplified_quad) == 4:
                final_box = simplified_quad.reshape(4, 2)
        
        # Fallback / Apparel Mode: Use Bounding Box Heuristic
        if final_box is None:
            # Calculate Areas
            obb_area = rect[1][0] * rect[1][1]
            aabb_area = w_aabb * h_aabb
            
            # Heuristic: Prefer AABB (Upright) if it's within 15% of OBB area
            ratio = aabb_area / (obb_area if obb_area > 0 else 1)
            
            if ratio < 1.15:
                final_box = aabb_points
            else:
                final_box = obb_points

        # Sort box points: TL, TR, BR, BL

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