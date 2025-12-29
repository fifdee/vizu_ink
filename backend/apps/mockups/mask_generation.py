import cv2
import numpy as np
import os

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_MODEL_PATH = os.path.join(CURRENT_DIR, 'ESPCN_x4.pb')


def upscale_image(image_input, model_path=DEFAULT_MODEL_PATH):
    """
    Powiększa obraz 4x używając modelu ESPCN/FSRCNN.
    Accepts: image_input (str path OR numpy array)
    Returns: upscaled_image (numpy array) or None
    """
    if not os.path.exists(model_path):
        print(f"Błąd: Nie znaleziono modelu pod ścieżką: {model_path}")
        return None

    if isinstance(image_input, str):
        img = cv2.imread(image_input)
        if img is None:
            print(f"Błąd: Nie można wczytać obrazu: {image_input}")
            return None
        img_name = os.path.basename(image_input)
    else:
        img = image_input
        img_name = "in-memory image"

    # Inicjalizacja Super Resolution (FSRCNN)
    print(f"Upscaling obrazu {img_name} ({img.shape}) (to może chwilę potrwać)...")
    sr = cv2.dnn_superres.DnnSuperResImpl_create()
    sr.readModel(model_path)
    sr.setModel("espcn", 4)
    
    upscaled = sr.upsample(img)
    print(f"Upscaling zakończony. Nowy wymiar: {upscaled.shape}")
    return upscaled


def adjust_gamma(image, gamma=1.0):
    """
    Zmienia gammę obrazu, aby rozjaśnić cienie bez przepalania jasnych miejsc.
    Gamma > 1.0 rozjaśnia cienie.
    """
    invGamma = 1.0 / gamma
    table = np.array([((i / 255.0) ** invGamma) * 255 for i in np.arange(0, 256)]).astype("uint8")
    return cv2.LUT(image, table)

def filter_green_areas(image):
    """
    Creates a binary mask where pixels are within the green spectrum.
    Ranges are wide enough to catch dark shadows and neon highlights.
    """
    hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)

    # OpenCV HSV Scale: H (0-180), S (0-255), V (0-255)
    # Green falls roughly between 35 and 85.

    # Lower bound: dark, somewhat unsaturated greens (shadows)
    lower_green = np.array([0, 5, 5])
    # Upper bound: bright, neon greens (highlights)
    upper_green = np.array([90, 255, 255])

    mask = cv2.inRange(hsv, lower_green, upper_green)
    return mask


def create_enhanced_diff_mask(white_img_path, green_img_path, threshold=95, gamma=2):
    """
    Tworzy maskę różnicową wykorzystując LAB, HSV (saturację) i korekcję Gamma dla lepszego wykrywania cieni.
    """

    img_white = cv2.imread(white_img_path)
    img_green = cv2.imread(green_img_path)

    if img_white is None or img_green is None:
        print("Błąd: Nie można wczytać obrazów.")
        return

    upscaled_white = img_white
    upscaled_green = img_green

    # --- NOWOŚĆ: Korekcja Gamma ---
    # Rozjaśniamy cienie na obu obrazach PRZED porównaniem.
    # To sprawia, że ciemny zielony staje się jaśniejszym zielonym, a ciemny szary jaśniejszym szarym.
    # Różnica matematyczna między nimi wzrasta.
    print(f"Stosowanie korekcji Gamma (poziom {gamma})...")
    proc_white = adjust_gamma(upscaled_white, gamma=gamma)
    proc_green = adjust_gamma(upscaled_green, gamma=gamma)

    # 4. Obliczanie różnic (Metoda Hybrydowa)

    # A) Różnica w przestrzeni LAB (dobra dla ogólnego koloru)
    lab_white = cv2.cvtColor(proc_white, cv2.COLOR_BGR2LAB)
    lab_green = cv2.cvtColor(proc_green, cv2.COLOR_BGR2LAB)
    _, a_w, b_w = cv2.split(lab_white)
    _, a_g, b_g = cv2.split(lab_green)

    diff_a = cv2.absdiff(a_w, a_g)
    diff_b = cv2.absdiff(b_w, b_g)

    # B) Różnica w przestrzeni HSV (Saturacja - kluczowa dla cieni!)
    # Biały/Szary ma bardzo małą saturację. Zielony (nawet ciemny) ma większą.
    hsv_white = cv2.cvtColor(proc_white, cv2.COLOR_BGR2HSV)
    hsv_green = cv2.cvtColor(proc_green, cv2.COLOR_BGR2HSV)
    _, s_w, _ = cv2.split(hsv_white)
    _, s_g, _ = cv2.split(hsv_green)

    diff_s = cv2.absdiff(s_w, s_g)

    # 5. Łączenie różnic
    # Sumujemy różnice z kanałów A, B oraz Saturacji.
    # Saturacja często "ratuje" sytuację w cieniach.
    total_diff = cv2.add(diff_a, diff_b)
    total_diff = cv2.add(total_diff, diff_s)

    # 6. Progowanie
    # Ponieważ sumujemy 3 kanały (a, b, s), wartości będą wyższe, więc threshold może wymagać podniesienia
    # względem poprzedniej wersji, ale dzięki gammie detekcja będzie czulsza w cieniach.
    _, mask = cv2.threshold(total_diff, threshold, 255, cv2.THRESH_BINARY)

    color_mask = filter_green_areas(upscaled_green)
    mask = cv2.bitwise_and(mask, color_mask)

    # 7. Czyszczenie szumów
    kernel = np.ones((9, 9), np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel, iterations=1)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel, iterations=1)  # Zamykanie dziur wewnątrz obiektów

    aspect_ratio = img_white.shape[1] / img_white.shape[0]
    for _ in range (3):
        cv2.resize(mask, (int(768 * aspect_ratio), 768), interpolation=cv2.INTER_AREA)
        cv2.resize(mask, (int(1024 * aspect_ratio), 1024), interpolation=cv2.INTER_LINEAR)

    return mask


def fit_line_to_segment(points):
    # points: list of [x, y]
    if len(points) < 2:
        return None
    
    # Check verticality
    pts = np.array(points)
    min_x, max_x = np.min(pts[:, 0]), np.max(pts[:, 0])
    min_y, max_y = np.min(pts[:, 1]), np.max(pts[:, 1])
    
    is_vertical = (max_y - min_y) > (max_x - min_x)
    
    xs = pts[:, 1] if is_vertical else pts[:, 0]
    ys = pts[:, 0] if is_vertical else pts[:, 1]
    
    # Least squares: y = mx + b
    # A = [x, 1]
    A = np.vstack([xs, np.ones(len(xs))]).T
    try:
        m, b = np.linalg.lstsq(A, ys, rcond=None)[0]
    except Exception:
        return None
        
    return {'m': m, 'b': b, 'is_vertical': is_vertical}

def intersect_lines(l1, l2, fallback_point):
    if not l1 or not l2: 
        return fallback_point
        
    def get_abc(l):
        # Ax + By = C
        if l['is_vertical']:
            return 1, -l['m'], l['b']
        else:
            return -l['m'], 1, l['b']
            
    A1, B1, C1 = get_abc(l1)
    A2, B2, C2 = get_abc(l2)
    
    det = A1 * B2 - A2 * B1
    if abs(det) < 1e-9:
        return fallback_point
        
    x = (B2 * C1 - B1 * C2) / det
    y = (A1 * C2 - A2 * C1) / det
    return [x, y]

def iterative_polygon_simplification_indices(hull):
    # hull is (N, 1, 2) or (N, 2)
    points = hull.reshape(-1, 2).tolist()
    
    # Store indices: (original_index, x, y)
    poly = [{'idx': i, 'pt': p} for i, p in enumerate(points)]
    
    def tri_area(p1, p2, p3):
         return 0.5 * abs(p1['pt'][0]*(p2['pt'][1]-p3['pt'][1]) + 
                          p2['pt'][0]*(p3['pt'][1]-p1['pt'][1]) + 
                          p3['pt'][0]*(p1['pt'][1]-p2['pt'][1]))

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
        
    return poly

def expand_quad(quad, amount=10.0):
    if len(quad) != 4: return quad
    quad = np.array(quad)
    cx = np.mean(quad[:, 0])
    cy = np.mean(quad[:, 1])
    
    new_quad = []
    for pt in quad:
        dx = pt[0] - cx
        dy = pt[1] - cy
        length = np.sqrt(dx*dx + dy*dy)
        if length == 0:
            new_quad.append(pt)
        else:
            nx = pt[0] + (dx/length) * amount
            ny = pt[1] + (dy/length) * amount
            new_quad.append([nx, ny])
            
    return np.array(new_quad)

def refine_perspective_fit(contour):
    # Calculate Hull Indices (indices into the contour)
    hull_indices = cv2.convexHull(contour, returnPoints=False)
    
    # Get Hull Points for Simplification
    hull_pts = contour[hull_indices.flatten()]
    
    # Simplify Hull to 4 Peaks (Visvalingam-Whyatt style)
    # This logic operates on the hull shape to find the "corners"
    simplified = iterative_polygon_simplification_indices(hull_pts)
    
    if len(simplified) < 4:
        return np.array([s['pt'] for s in simplified])
        
    simplified.sort(key=lambda x: x['idx'])
    
    # Map back to Contour Indices
    # simplified[i]['idx'] is the index in hull_indices array
    # So the contour index is hull_indices[simplified[i]['idx']]
    peak_contour_indices = [hull_indices[s['idx']][0] for s in simplified]
    
    # Sort peaks by contour index to ensure correct winding order for efficient extraction
    # (Though convexHull usually returns sorted/ordered indices? It returns counter-clockwise or clockwise)
    # Note: cv2.convexHull indices might not be sorted by value, but by order on hull.
    # We need to ensure we process them in order around the contour.
    # Actually, hull_indices returned by OpenCV are usually ordered around the perimeter.
    # We should trust the order we got from simplification (which preserved hull order).
    
    n_contour = len(contour)
    lines = []
    
    for i in range(4):
        start_idx = peak_contour_indices[i]
        end_idx = peak_contour_indices[(i+1)%4]
        
        # Extract Dense Segment from Contour
        segment = []
        curr = start_idx
        
        # Determine direction? Hull is usually CCW or CW. Contour is usually CW or CCW.
        # We just walk forward (modulo n). If the hull indices wrapping matched the contour wrapping, this works.
        # If they are opposite, we might trace the "long way" around?
        # Usually findContours(EXTERNAL) returns CCW? OpenCV 3+ might be different.
        # Let's assume (idx+1)%n is the safe way to walk the perimeter.
        
        # Safety for large contours: Limit iterations to avoid infinite loop if indices are weird
        limit = n_contour + 1
        count = 0
        while curr != end_idx and count < limit:
            segment.append(contour[curr][0]) # contour points are [[x,y]]
            curr = (curr + 1) % n_contour
            count += 1
        segment.append(contour[end_idx][0])
        
        seg_len = len(segment)
        if seg_len < 2: 
            lines.append(None)
            continue
            
        # Trim Corners (Mid 50%)
        # Note: Logic assumes segment > 2
        trim_start = int(seg_len * 0.25)
        trim_end = int(np.ceil(seg_len * 0.75))
        flat_part = segment[trim_start:trim_end]
        
        points_to_fit = flat_part if len(flat_part) > 2 else segment
        
        line = fit_line_to_segment(points_to_fit)
        lines.append(line)
        
    if any(l is None for l in lines):
        # Fallback to peaks
        return np.array([contour[idx][0] for idx in peak_contour_indices])
        
    corners = []
    # Intersection logic uses peaks[...]['pt'] as fallback.
    # We generated peaks from simplified, so we reconstruct that.
    fallback_pts = [contour[idx][0] for idx in peak_contour_indices]
    
    for i in range(4):
        pt = intersect_lines(lines[i], lines[(i+1)%4], fallback_pts[(i+1)%4])
        corners.append(pt)
        
    return np.array(corners)

def get_point_at_uv(u, v, quad):
    # quad: list of [x, y]
    # 0:TL, 1:TR, 2:BR, 3:BL
    p0 = quad[0] # TL
    p1 = quad[1] # TR
    p2 = quad[2] # BR
    p3 = quad[3] # BL
    
    p0x, p0y = p0[0], p0[1]
    p1x, p1y = p1[0], p1[1]
    p2x, p2y = p2[0], p2[1]
    p3x, p3y = p3[0], p3[1]

    top_x = p0x * (1 - u) + p1x * u
    top_y = p0y * (1 - u) + p1y * u
    
    bottom_x = p3x * (1 - u) + p2x * u
    bottom_y = p3y * (1 - u) + p2y * u
    
    x = top_x * (1 - v) + bottom_x * v
    y = top_y * (1 - v) + bottom_y * v
    
    return [x, y]

def fit_print_area_to_mask(mask, quad):
    h, w = mask.shape[:2]
    
    def is_uv_inside(u, v):
        pt = get_point_at_uv(u, v, quad)
        px = int(pt[0])
        py = int(pt[1])
        if px < 0 or px >= w or py < 0 or py >= h:
             return False
        # mask is single channel uint8 (0-255)
        return mask[py, px] > 20

    # 1. Find Seed (Center 0.5)
    seed_u, seed_v = 0.5, 0.5
    if not is_uv_inside(seed_u, seed_v):
        candidates = [
            (0.5, 0.4), (0.5, 0.6),
            (0.4, 0.5), (0.6, 0.5),
            (0.5, 0.3), (0.5, 0.7)
        ]
        found = False
        for c in candidates:
            if is_uv_inside(c[0], c[1]):
                seed_u, seed_v = c
                found = True
                break
        if not found:
            # Fallback
            return {'x': 0.25, 'y': 0.25, 'w': 0.5, 'h': 0.5}

    # Shared Helper: Check if a strip is valid WITH TOLERANCE
    def is_strip_valid(u1, v1, u2, v2, side, val):
        u_start = val if side in ['left', 'right'] else u1
        u_end = val if side in ['left', 'right'] else u2
        v_start = val if side in ['top', 'bottom'] else v1
        v_end = val if side in ['top', 'bottom'] else v2
        
        checks = 20
        failures = 0
        for i in range(checks + 1):
            t = i / checks
            u = u_start + (u_end - u_start) * t
            v = v_start + (v_end - v_start) * t
            if not is_uv_inside(u, v):
                failures += 1
        return (failures / (checks + 1)) <= 0.1 # 10% tolerance

    # CORE LOGIC: Run expansion with priority
    def run_expansion(priority):
        u1, v1 = seed_u, seed_v
        u2, v2 = seed_u, seed_v
        step = 0.005
        max_iter = 200
        
        def expand_side(side):
            nonlocal u1, u2, v1, v2
            if side == 'left':
                if u1 - step > 0 and is_strip_valid(u1, v1, u2, v2, 'left', u1 - step):
                    u1 -= step
                    return True
            elif side == 'right':
                if u2 + step < 1 and is_strip_valid(u1, v1, u2, v2, 'right', u2 + step):
                    u2 += step
                    return True
            elif side == 'top':
                if v1 - step > 0 and is_strip_valid(u1, v1, u2, v2, 'top', v1 - step):
                    v1 -= step
                    return True
            elif side == 'bottom':
                if v2 + step < 1 and is_strip_valid(u1, v1, u2, v2, 'bottom', v2 + step):
                    v2 += step
                    return True
            return False

        blocked_l = False
        blocked_r = False
        blocked_t = False
        blocked_b = False

        # Loop 1: Priority
        for _ in range(max_iter):
            expanded = False
            if priority in ['vertical', 'balanced']:
                if not blocked_t and expand_side('top'): expanded = True; 
                else: blocked_t = True
                if not blocked_b and expand_side('bottom'): expanded = True; 
                else: blocked_b = True
            
            if priority in ['horizontal', 'balanced']:
                if not blocked_l and expand_side('left'): expanded = True; 
                else: blocked_l = True
                if not blocked_r and expand_side('right'): expanded = True; 
                else: blocked_r = True
            
            if not expanded and priority != 'balanced': break
            if not expanded and priority == 'balanced': break
            
        # Loop 2: Remainder
        if priority != 'balanced':
            if priority == 'vertical': 
                blocked_l = False; blocked_r = False
            if priority == 'horizontal': 
                blocked_t = False; blocked_b = False
            
            for _ in range(max_iter):
                expanded = False
                if priority == 'vertical':
                    if not blocked_l and expand_side('left'): expanded = True; 
                    else: blocked_l = True
                    if not blocked_r and expand_side('right'): expanded = True; 
                    else: blocked_r = True
                elif priority == 'horizontal':
                    if not blocked_t and expand_side('top'): expanded = True; 
                    else: blocked_t = True
                    if not blocked_b and expand_side('bottom'): expanded = True; 
                    else: blocked_b = True
                if not expanded: break
                
        return {'u1': u1, 'v1': v1, 'u2': u2, 'v2': v2, 'area': (u2 - u1) * (v2 - v1)}

    # Run Strategies
    r_v = run_expansion('vertical')
    r_h = run_expansion('horizontal')
    r_b = run_expansion('balanced')

    # SELECT WINNER (Heuristic from JS)
    best = r_v
    if r_b['area'] > best['area'] * 1.1: best = r_b
    if r_h['area'] > best['area'] * 1.25: best = r_h
    
    winner = best
    
    # Apply safety margin
    rect_w = winner['u2'] - winner['u1']
    rect_h = winner['v2'] - winner['v1']
    
    safety_margin_x = 0.15
    safety_margin_y = 0.15
    
    pw = rect_w * (safety_margin_x / 2)
    ph = rect_h * (safety_margin_y / 2)
    
    return {
        'x': max(0, winner['u1'] + pw),
        'y': max(0, winner['v1'] + ph),
        'w': max(0.01, rect_w - pw * 2),
        'h': max(0.01, rect_h - ph * 2)
    }

def fit_manhattan_quad(contour):
    """
    Fits a "Manhattan Quad" by finding the 4 points with extreme diagonal coordinates:
    TL: min(x + y), TR: max(x - y), BR: max(x + y), BL: min(x - y)
    Matches frontend's fitTransformToMaskBlob Manhattan logic.
    """
    if len(contour) < 4: return None
    
    # contour pts are [[x,y]]
    pts = contour.reshape(-1, 2)
    
    # Initialize with first point
    p0 = pts[0]
    tl = {'val': p0[0] + p0[1], 'pt': p0}
    tr = {'val': p0[0] - p0[1], 'pt': p0}
    br = {'val': p0[0] + p0[1], 'pt': p0}
    bl = {'val': p0[0] - p0[1], 'pt': p0}
    
    for p in pts:
        s = p[0] + p[1]
        d = p[0] - p[1]
        
        if s < tl['val']: tl = {'val': s, 'pt': p}
        if d > tr['val']: tr = {'val': d, 'pt': p}
        if s > br['val']: br = {'val': s, 'pt': p}
        if d < bl['val']: bl = {'val': d, 'pt': p}
        
    quad = [tl['pt'], tr['pt'], br['pt'], bl['pt']]
    return np.array(quad)

def calculate_miss_rate(img_shape, object_mask, quad_points):
    """
    Calculates the ratio of pixels in object_mask that are NOT covered by the quad_points.
    Matches the frontend's 'isInside' coverage check.
    """
    # Create mask for the quad
    quad_mask = np.zeros(img_shape[:2], dtype=np.uint8)
    
    # Convert points to int32 for fillPoly
    pts = np.array(quad_points, dtype=np.int32)
    cv2.fillPoly(quad_mask, [pts], 255)
    
    # Calculate difference: Pixels in object_mask but NOT in quad_mask
    # We want: object_mask AND (NOT quad_mask)
    pass_1 = cv2.bitwise_not(quad_mask)
    missed = cv2.bitwise_and(object_mask, pass_1)
    
    missed_count = cv2.countNonZero(missed)
    total_count = cv2.countNonZero(object_mask)
    
    if total_count == 0: return 0
    return missed_count / total_count

def classify_context(tags, prompt):
    keywords_screen = [
        # Devices
        'phone', 'smartphone', 'mobile',
        'iphone', 'android', 'samsung', 'pixel',
        'tablet', 'ipad',
        'laptop', 'macbook', 'computer', 'monitor', 'screen', 'display',
        'tv', 'television',
        'watch', 'smartwatch', 'clock',

        # Generic
        'device', 'electronic', 'digital', 'tech',
        'frame', 'poster', 'billboard', 'sign', 'canvas', 'painting',
        'card', 'business card', 'paper', 'flyer', 'stationery',
        'book', 'magazine', 'cover', 'page',

        # Abstract
        'hard', 'rigid', 'box', 'packaging', 'carton'
    ]
    keywords_apparel = [
        # Tops
        'shirt', 't-shirt', 'tee', 'tshirt',
        'hoodie', 'sweatshirt', 'sweater', 'jumper', 'pullover',
        'jacket', 'coat', 'blazer', 'vest', 'waistcoat',
        'polo', 'top', 'blouse', 'crop top', 'tank', 'singlet',

        # Bottoms
        'pants', 'trousers', 'jeans', 'shorts', 'leggings', 'joggers', 'sweatpants',
        'skirt',

        # Full Body
        'dress', 'gown', 'suit', 'onesie', 'romper', 'jumpsuit',

        # Accessories (Soft)
        'hat', 'cap', 'beanie', 'scraf', 'bandana',
        'sock', 'socks', 'shoe', 'sneaker', 'footwear',
        'bag', 'tote', 'backpack', 'duffle',
        'pillow', 'cushion', 'fabric', 'cloth', 'textile',

        # Abstract
        'soft', 'clothing', 'apparel', 'wear', 'fashion', 'garment'
    ]
    
    text = " ".join(tags).lower() + " " + (prompt or "").lower()
    
    screen_score = sum(1 for k in keywords_screen if k in text)
    apparel_score = sum(1 for k in keywords_apparel if k in text)
    
    if screen_score > apparel_score: return 'screen'
    if apparel_score > screen_score: return 'apparel'
    return 'screen' # Default to screen/perspective if unsure, or create fallback logic

def generate_and_split_masks(base_path, variant_path, output_dir, context={}, upscale_needed=True):
    import os
    
    # Generate combined mask
    # passing None as output_path since we modified create_ultimate_hybrid_mask to return it
    mask = create_enhanced_diff_mask(base_path, variant_path)
    
    if mask is None:
        return []

    # Find contours on the final mask to split unconnected regions
    # Use binary threshold first to ensure clean separation
    _, binary_mask = cv2.threshold(mask, 10, 255, cv2.THRESH_BINARY)
    
    # Changed to CHAIN_APPROX_NONE to get dense contour for better line fitting
    contours, _ = cv2.findContours(binary_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    
    saved_files = []
    
    # Sort contours by area (largest first)
    contours = sorted(contours, key=cv2.contourArea, reverse=True)
    
    for i, cnt in enumerate(contours):
        area = cv2.contourArea(cnt)
        if area < 10000: # Minimum area threshold to ignore noise
            continue
            
        # Create individual mask for this contour
        single_mask = np.zeros_like(mask)
        cv2.drawContours(single_mask, [cnt], -1, 255, -1)
        
        # Intersect with original mask to keep soft edges within this region
        # But wait, original mask has soft edges. 
        # If we just draw contour as 255, we lose the soft edges.
        # We use the single_mask as a stencil to extract from 'mask'.
        
        # Dilate the stencil slightly to capture the soft edges around the contour
        # Increased dilation to (11,11) to ensure we don't cut off the soft edge
        kernel = np.ones((11,11), np.uint8)
        stencil = cv2.dilate(single_mask, kernel, iterations=2)
        
        final_single_mask = cv2.bitwise_and(mask, stencil)
        
        # Convert to BGRA to ensure Alpha channel is correctly interpreted by frontend
        # Create 4-channel image
        h, w = final_single_mask.shape
        bgra_mask = np.zeros((h, w, 4), dtype=np.uint8)
        
        # Set RGB to white (255) so visible parts look white.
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
            hull = cv2.convexHull(cnt) # Points for area calc
            
            # --- VALIDATION 1: Solidity (Frontend Parity) ---
            # Screens (Convex) have high solidity (~0.95+). 
            # Apparel/Blobs (Concave) have lower (< 0.88).
            hull_area = cv2.contourArea(hull)
            cnt_area = cv2.contourArea(cnt)
            solidity = cnt_area / hull_area if hull_area > 0 else 0
            
            # Only attempt perspective fit if solidity is high enough
            if solidity >= 0.88:
                # Use Dense Contour for Fitting
                refined_quad = refine_perspective_fit(cnt)
                
                if refined_quad is not None and len(refined_quad) == 4:
                    # --- VALIDATION 2: Coverage (Frontend Parity) ---
                    # Check if the perspective fit actually covers the mask.
                    # Inflate test quad by 5px to tolerate rounded corners/anti-aliasing, matching frontend.
                    test_quad = expand_quad(refined_quad, amount=5.0)
                    
                    # Check against the single_mask (which is the binary contour mask)
                    miss_rate = calculate_miss_rate(mask.shape, single_mask, test_quad)
                    
                    # Frontend threshold is 0.05 (5%)
                    if miss_rate <= 0.05:
                        final_box = refined_quad
                    else:
                        print(f"Perspective rejected due to coverage miss rate: {miss_rate:.4f}")
            else:
                print(f"Perspective rejected due to low solidity: {solidity:.4f}")
        
        # Fallback / Apparel Mode: Try Manhattan Quad (Smart Blob Fit)
        if final_box is None:
             # This is equivalent to frontend's fitTransformToMaskBlob which uses Manhattan Extremes
             manhattan_quad = fit_manhattan_quad(cnt)
             if manhattan_quad is not None:
                  # Validation: Check Coverage (Relaxed to 5% to handle blobs/clothes)
                  test_quad = expand_quad(manhattan_quad, amount=5.0)
                  miss_rate = calculate_miss_rate(mask.shape, single_mask, test_quad)
                  
                  # Allow higher miss rate for apparel (e.g., T-shirt sleeves) - frontend says ~3% threshold
                  if miss_rate <= 0.05:
                       final_box = manhattan_quad
                       print(f"Using Manhattan Quad fallback (Miss rate: {miss_rate:.4f})")
                  else:
                       print(f"Manhattan Quad rejected (Miss rate: {miss_rate:.4f})")
                  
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

        # Apply dilation (expansion) to match frontend behavior (always expands by 10px)
        if final_box is not None:
             final_box = expand_quad(final_box, amount=10.0)

        # Sort box points: TL, TR, BR, BL
        h, w = mask.shape[:2]
        
        # We need a consistent order: TL, TR, BR, BL
        # Sort by Y first
        pts = sorted(list(final_box), key=lambda x: x[1])
        top = sorted(pts[:2], key=lambda x: x[0])
        bot = sorted(pts[2:], key=lambda x: x[0])
        ordered_box = [top[0], top[1], bot[1], bot[0]] # TL, TR, BR, BL
        
        # Calculate Print Area (Fit to Mask Logic)
        print_area = fit_print_area_to_mask(final_single_mask, ordered_box)
        
        normalized_quad = [{"x": float(p[0])/w, "y": float(p[1])/h} for p in ordered_box]

        # Save
        filename = f"mask_{i}.png"
        filepath = os.path.join(output_dir, filename)
        cv2.imwrite(filepath, bgra_mask)
        
        saved_files.append({
            'path': filepath,
            'quad': normalized_quad,
            'print_area': print_area
        })
        
    return saved_files