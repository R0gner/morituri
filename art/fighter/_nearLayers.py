"""What the fight leaves on A as pictures of their own: KEPT=<folder> STAGE=paint ONLY=layers SAMPLE=A npm run art -- _near, then
python3 art/fighter/_nearLayers.py <folder>     into public/models/versions/fighter/A-<what>-<skin or gear>.webp. Needs numpy and Pillow.
"""
import os
import sys

import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'models', 'versions', 'fighter')
for what, of in (('sand', 'skin'), *((w, o) for w in ('blood', 'wound', 'behind') for o in ('skin', 'gear'))):
    a = np.clip(np.load(os.path.join(sys.argv[1], f'A-{what}-{of}.npy')), 0, 1)
    a[..., :3] = np.where(a[..., :3] <= 0.0031308, a[..., :3] * 12.92, 1.055 * a[..., :3] ** (1 / 2.4) - 0.055)
    # pictures of Blender begin at the bottom. exact: the colour stays where nothing is seen, otherwise every drop gets a light edge
    im = Image.fromarray((a[::-1] * 255 + 0.5).astype(np.uint8), 'RGBA')
    file = os.path.join(OUT, f'A-{what}-{of}.webp')
    im.save(file, 'WEBP', quality=84, method=6, exact=True)
    print(os.path.basename(file), im.size, os.path.getsize(file), 'bytes')
