import hashlib
import json


def input_signature(draft):
    # Generated gallery photos must not automatically spend another AI credit.
    sources = list(draft.assets.filter(kind__in=['digital', 'reference']).order_by('id').values_list('id', 'checksum'))
    data = [draft.product_notes, draft.product_keywords, draft.language, getattr(draft, 'delivery_method', 'etsy'), sources]
    return hashlib.sha256(json.dumps(data, default=str, sort_keys=True).encode()).hexdigest()
