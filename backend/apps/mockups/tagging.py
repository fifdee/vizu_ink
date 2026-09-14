"""Shared product vocabulary for template discovery and listing recommendations."""
MOCKUP_PRODUCT_TAGS = ['t-shirt', 'mug', 'tote bag', 'frame', 'poster', 'canvas', 'card',
                       'invitation', 'sticker', 'paper', 'scrapbook', 'planner', 'journal',
                       'notebook', 'phone', 'screen', 'embroidery', 'sweatshirt', 'hoodie', 'tumbler', 'pillow', 'bedding']


def normalized_tags(values, limit=25):
    if not isinstance(values, list):
        return []
    return list(dict.fromkeys(v.strip().lower() for v in values if isinstance(v, str) and 0 < len(v.strip()) <= 40))[:limit]
