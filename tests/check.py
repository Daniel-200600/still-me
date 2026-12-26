"""The browser and the server must take the same steps: find the animal, cut it out, describe it, spot an old photo. The model itself is replaced by random numbers. Run: python tests/check.py (needs numpy, Pillow and Node)"""
import json, pathlib, subprocess, sys, tempfile
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageOps
root = pathlib.Path(__file__).resolve().parent.parent; sys.path.insert(0, str(root / "server")); import check as C
rng = np.random.default_rng(0); GAP = {"cells": 1, "photo": 2, "shape": 1}
JS = """import fs from "node:fs"; const [, verify, dir] = process.argv, V = await import(verify), J = JSON.parse(fs.readFileSync(dir + "/cases.json")), f = n => { const b = fs.readFileSync(dir + "/" + n); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, put = (n, d) => fs.writeFileSync(dir + "/" + n, Buffer.from(d.buffer, d.byteOffset, d.byteLength));
J.forEach((c, i) => {
  const finder = V.readHead(f(i + ".finder"), c.finder), squares = new Float32Array(f(i + ".squares")), global = new Float32Array(f(i + ".global")), img = { d: new Uint8Array(f(i + ".rgb")), w: c.w, h: c.h, c: 3 }, cells = V.locate(squares, finder, c.layers), cut = V.cutOut(img, cells);
  put(i + ".cells", cells.d); put(i + ".print", new Uint8Array([...V.print(img) + V.print(img, true)].map(Number))); c.found = !!cut; if (!cut) return;
  const { photo, shape } = c.flip ? { photo: V.flip(cut.photo), shape: V.flip(cut.shape) } : cut; put(i + ".photo", photo.d); put(i + ".shape", shape.d); put(i + ".vector", V.gather({ global, squares }, shape, c.describe));
}); fs.writeFileSync(dir + "/found.json", JSON.stringify(J.map(c => c.found)));"""
def scene(w, h, blobs):
    """A picture with noise, and a map of 64 x 64 cells that shows one or several animals."""
    y, x = np.mgrid[:h, :w]; a = np.clip(np.stack([127 + 90 * np.sin(x / 30 + k) * np.cos(y / 23 - k) for k in range(3)], -1) + rng.normal(0, 20, (h, w, 3)), 0, 255).astype(np.uint8); m = Image.new("L", (64, 64)); q = ImageDraw.Draw(m)
    for bx, by, rx, ry in blobs: q.ellipse((bx - rx, by - ry, bx + rx, by + ry), fill=255)
    return a, np.asarray(m.filter(ImageFilter.GaussianBlur(1.5)), np.float32) / 255
SCENES = [(448, 336, [(30, 34, 14, 20)]), (300, 448, [(20, 30, 12, 9), (46, 40, 9, 8), (5, 5, 3, 3)]), (448, 300, [(31, 31, 40, 26)]), (320, 320, [(40, 20, 4, 3)]), (200, 150, []), (447, 335, [(12, 50, 13, 15), (50, 12, 2, 2)])]
with tempfile.TemporaryDirectory() as t:
    d = pathlib.Path(t); cases = []
    for i, (w, h, blobs) in enumerate(SCENES):
        layers = [3] if i % 2 else [0, 1, 2, 3]; n = 384 * len(layers); size = {"mlp": i in (2, 3), "bias": True, "in": n, "hidden": 64, "out": 16}; a, m = scene(w, h, blobs); want = np.log(np.clip(m, .02, .98) / (1 - np.clip(m, .02, .98))).reshape(16, 4, 16, 4).transpose(0, 2, 1, 3).reshape(256, 16)
        base = np.linalg.qr(rng.normal(size=(n, 16)))[0].T.astype(np.float32); squares = np.zeros((4, 256, 384), np.float32); squares[layers] = (want @ base + rng.normal(0, .002, (256, n))).reshape(256, len(layers), 384).transpose(1, 0, 2); extra = [rng.normal(0, .02, s) for s in ((64, n), (64,), (16, 64))] if size["mlp"] else []
        weights = np.concatenate([np.asarray(b, "<f4").ravel() for b in (base, np.full(16, .01), *extra)]); whole = rng.normal(size=(4, 384)).astype("<f4"); describe = {"layers": [3] if i < 3 else [1, 2, 3], "pool": "animal" if i % 2 else "all"}
        for k, v in {"finder": weights, "squares": squares, "global": whole, "rgb": a}.items(): (d / f"{i}.{k}").write_bytes(v.tobytes())
        cases.append({"w": w, "h": h, "finder": size, "layers": layers, "describe": describe, "flip": i % 2 == 1}); cases[-1]["_"] = (a, squares, weights, whole)
    json.dump([{k: v for k, v in c.items() if k != "_"} for c in cases], open(d / "cases.json", "w")); subprocess.run(["node", "--input-type=module", "-e", JS, (root / "site/verify.js").as_uri(), t], check=True); found = json.load(open(d / "found.json"))
    for i, c in enumerate(cases):
        a, squares, weights, whole = c["_"]; im = Image.fromarray(a); cells = C.locate(squares, C.Layer(weights, **c["finder"]), c["layers"]); cut = C.cut_out(im, C.mask(cells, im.size)); read = lambda k, s: np.fromfile(d / f"{i}.{k}", np.uint8).reshape(s).astype(int); gap = lambda k, b: abs(read(k, b.shape) - b.astype(int))
        assert gap("cells", cells).max() <= 1 and found[i] == (cut is not None); prints = np.concatenate([C.photo_print(im), C.photo_print(im, True)]); assert gap("print", prints).sum() <= 2
        if cut is None: print(f"scene {i}: no animal, on both sides"); continue
        photo, shape = [C.ImageOps.mirror(q) for q in cut] if c["flip"] else cut; g = [gap("photo", np.asarray(photo)), gap("shape", np.asarray(shape))]; far = [float((q > 2).mean()) for q in g]; v = C.gather(whole, squares, shape, **c["describe"]); w = np.fromfile(d / f"{i}.vector", "<f4"); same = float(v @ w)
        assert max(far) < .003 and same > .9999, (i, far, same); print(f"scene {i}: {far[0]:.3%} of the pixels differ, likeness of the two descriptions {same:.6f}")
    def picture(seed, w=448, h=336):                                                          # an invented photo, full of corners
        g = np.random.default_rng(seed); im = Image.new("RGB", (w, h), (120, 130, 110)); q = ImageDraw.Draw(im)
        for x, y, a, b, k, *c in np.stack([g.integers(0, n, 90) for n in (w, h, 60, 60, 2, 256, 256, 256)], 1): (q.ellipse if k else q.rectangle)((int(x), int(y), int(x + a + 6), int(y + b + 6)), fill=tuple(map(int, c)))
        return Image.fromarray(np.clip(np.asarray(im.filter(ImageFilter.GaussianBlur(.8)), float) + g.normal(0, 4, (h, w, 3)), 0, 255).astype(np.uint8))
    old = picture(1); sent = {"cropped": old.crop((40, 20, 430, 300)), "turned, brighter": ImageEnhance.Brightness(old.rotate(6, Image.BICUBIC)).enhance(1.25), "flipped and cropped": ImageOps.mirror(old.crop((0, 30, 400, 336))), "another photo": picture(2)}
    for n, im in enumerate((old, *sent.values())): (d / f"p{n}").write_bytes(np.asarray(im).tobytes())
    (d / "sizes.json").write_text(json.dumps([im.size for im in (old, *sent.values())])); subprocess.run(["node", "--input-type=module", "-e", """import fs from "node:fs"; const [, verify, dir] = process.argv, V = await import(verify), P = JSON.parse(fs.readFileSync(dir + "/sizes.json")).map(([w, h], i) => ({ d: new Uint8Array(fs.readFileSync(dir + "/p" + i)), w, h, c: 3 })), file = V.details(P[0]);
fs.writeFileSync(dir + "/points.json", JSON.stringify(P.slice(1).map(p => Math.max(V.inPlace(V.details(p), file), V.inPlace(V.details(p, true), file)))));""", (root / "site/verify.js").as_uri(), t], check=True)
    for (name, im), browser in zip(sent.items(), json.load(open(d / "points.json"))): server = max(C.in_place(C.details(q), C.details(old)) for q in (im, ImageOps.mirror(im))); assert abs(server - browser) <= 2 and (server >= 60) == (name != "another photo"), (name, server, browser); print(f"old photo, {name}: {server} details in place on the server, {browser} in the browser")
    config = json.loads((root / "site/models/config.json").read_text())                      # the installed layers, on random numbers
    for part in ("finder", "head"):
        c = config[part]; data = (root / "site/models" / c["file"]).read_bytes(); x = rng.normal(size=(20, c["in"])).astype("<f4"); (d / "w").write_bytes(data); (d / "x").write_bytes(x.tobytes()); (d / "c.json").write_text(json.dumps(c))
        subprocess.run(["node", "--input-type=module", "-e", """import fs from "node:fs"; const [, verify, dir] = process.argv, V = await import(verify), f = n => { const b = fs.readFileSync(dir + "/" + n); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, c = JSON.parse(fs.readFileSync(dir + "/c.json")), h = V.readHead(f("w"), c), x = new Float32Array(f("x")), o = [];
for (let i = 0; i < x.length; i += c.in) o.push(...V.applyHead(h, x.subarray(i, i + c.in))); fs.writeFileSync(dir + "/o", Buffer.from(Float32Array.from(o).buffer)); let refused = false; try { V.readHead(f("w").slice(4), c); } catch { refused = true; } if (!refused) throw new Error("a file with a missing number was accepted");""", (root / "site/verify.js").as_uri(), t], check=True)
        want = np.stack([C.unit(v) for v in C.Layer(np.frombuffer(data, "<f4"), **{k: v for k, v in c.items() if k not in ("file", "layers")})(x)]); g = abs(np.fromfile(d / "o", "<f4").reshape(want.shape) - want).max(); assert g < 1e-5, g; print(f"installed {part}: largest gap {g:.0e}")
print("check: ok")
