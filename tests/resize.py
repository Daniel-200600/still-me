"""The browser code must resize a picture exactly as Pillow does in the notebook. Run: python tests/resize.py (needs Pillow)"""
import pathlib, subprocess, tempfile
import numpy as np
from PIL import Image

root = pathlib.Path(__file__).resolve().parent.parent; rng = np.random.default_rng(0); W, H = 640, 313; SIZES = [(448, 219), (320, 320), (224, 110), (900, 500)]
y, x = np.mgrid[:H, :W]; smooth = np.stack([127 + 120 * np.sin(x / 40 + k) * np.cos(y / 30 - k) for k in range(3)], -1); edges = ((x // 20 + y // 20) % 2 * 90)[..., None]
picture = np.clip(smooth + edges + rng.normal(0, 25, (H, W, 3)), 0, 255).astype(np.uint8)          # soft shapes, hard edges and noise
JS = """import fs from "node:fs"; const [, verify, dir, sizes] = process.argv, { resize } = await import(verify), d = new Uint8Array(fs.readFileSync(dir + "/in.rgb"));
for (const [w, h] of JSON.parse(sizes)) fs.writeFileSync(`${dir}/${w}.rgb`, resize({ d, w: 640, h: 313, c: 3 }, w, h).d);"""
with tempfile.TemporaryDirectory() as t:
    (pathlib.Path(t) / "in.rgb").write_bytes(picture.tobytes()); subprocess.run(["node", "--input-type=module", "-e", JS, (root / "site/verify.js").as_uri(), t, str([list(s) for s in SIZES])], check=True)
    for w, h in SIZES:
        a = np.asarray(Image.fromarray(picture).resize((w, h), Image.BICUBIC), int); b = np.fromfile(f"{t}/{w}.rgb", np.uint8).reshape(h, w, 3).astype(int); gap = abs(a - b).max(); assert gap <= 1, (w, h, gap); print(f"{w} x {h}: largest gap {gap} out of 255")
print("resize: ok")
