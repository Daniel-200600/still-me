"""The Still Me photo check for a server or a notebook. It follows the same steps as site/verify.js and gives the same answers.
Needs numpy, Pillow and onnxruntime.
Try it: python check.py <models folder> new.jpg --listing a.jpg b.jpg [--recent c.jpg] [--others d.jpg e.jpg]"""
import argparse, json, pathlib
import numpy as np
from PIL import Image, ImageOps

MEAN, STD = np.array([.485, .456, .406], np.float32), np.array([.229, .224, .225], np.float32); GREY = (124, 116, 104)
SIDE, GRID, CELLS, WIDTH = 224, 16, 4, 384     # the model reads 224 x 224 pixels as 16 x 16 squares, and gives 384 numbers for each

def load(path): im = ImageOps.exif_transpose(Image.open(path)).convert("RGB"); im.thumbnail((448, 448)); return im
def tensor(im): return ((np.asarray(im, np.float32) / 255 - MEAN) / STD).transpose(2, 0, 1)[None]
def unit(v): return v / max(float(np.linalg.norm(v)), 1e-12)
def square(im):
    """Fits the picture in a square. The empty part is grey, or 0 for a one-channel shape."""
    im = ImageOps.contain(im, (SIDE, SIDE)); out = Image.new(im.mode, (SIDE, SIDE), GREY if im.mode == "RGB" else 0); out.paste(im, ((SIDE - im.width) // 2, (SIDE - im.height) // 2)); return out

class Layer:
    """A small trained layer. The file holds float32 blocks: linear, its bias if it has one, then for two layers: first, bias, second."""
    def __init__(self, data, mlp, out, hidden=0, bias=False, **size):
        n = size["in"]; shapes = [(out, n)] + [(out,)] * bias + [(hidden, n), (hidden,), (out, hidden)] * mlp; ends = np.cumsum([int(np.prod(s)) for s in shapes]); data = np.asarray(data, np.float32)
        if len(data) != ends[-1]: raise ValueError(f"Model file has {len(data)} numbers, expected {ends[-1]}")
        blocks = [b.reshape(s) for b, s in zip(np.split(data, ends[:-1]), shapes)]; self.linear = blocks.pop(0); self.add = blocks.pop(0) if bias else 0; self.more = blocks
    def __call__(self, v):
        o = v @ self.linear.T + self.add
        if self.more: first, b, second = self.more; o = o + np.maximum(v @ first.T + b, 0) @ second.T
        return o

def locate(squares, finder, layers):
    """Where is the animal? 64 x 64 cells, from 0 (background) to 255 (animal). squares: layers x 256 x 384."""
    v = squares[list(layers)].transpose(1, 0, 2).reshape(GRID * GRID, -1); cells = 255 / (1 + np.exp(-finder(v).astype(float)))
    return np.floor(cells + .5).astype(np.uint8).reshape(GRID, GRID, CELLS, CELLS).transpose(0, 2, 1, 3).reshape(GRID * CELLS, -1)
def main_blobs(m):
    """Keeps the main animal: drops blobs smaller than a quarter of the largest one. Works on runs of pixels, row by row."""
    edge = np.diff(np.pad(m.astype(np.int8), ((0, 0), (1, 1))), axis=1); (row, start), stop = np.nonzero(edge == 1), np.nonzero(edge == -1)[1]; boss = list(range(len(row))); at = np.searchsorted(row, np.arange(len(m) + 1))
    def top(i):
        while boss[i] != i: boss[i] = boss[boss[i]]; i = boss[i]
        return i
    for y in range(1, len(m)):
        a, b = at[y - 1], at[y]
        while a < at[y] and b < at[y + 1]:
            if start[a] < stop[b] and start[b] < stop[a]: boss[top(b)] = top(a)
            if stop[a] < stop[b]: a += 1
            else: b += 1
    size = np.bincount([top(i) for i in range(len(row))], stop - start) if len(row) else [0]; out = np.zeros_like(m)
    for i in range(len(row)):
        if size[top(i)] >= .25 * max(size): out[row[i], start[i]:stop[i]] = True
    return out
def mask(cells, size):
    """The pixels of the animal, at the size of the photo."""
    return main_blobs(np.asarray(Image.fromarray(cells).resize(size)) > 127)
def cut_out(im, m):
    """The animal alone on grey, and its shape, both 224 x 224. None when there is no cat or dog."""
    if m.mean() < .02: return None
    y, x = np.where(m); box = slice(y.min(), y.max() + 1), slice(x.min(), x.max() + 1); a = np.array(im); a[~m] = GREY
    return square(Image.fromarray(a[box])), square(Image.fromarray((m[box] * 255).astype(np.uint8)))
def gather(whole, squares, shape, layers, pool):
    """The numbers that describe the animal: for each kept layer, the whole picture and the average of its squares (all, or only those that show the animal)."""
    share = np.asarray(shape, float).reshape(GRID, SIDE // GRID, GRID, SIDE // GRID).sum((1, 3)).ravel() if pool == "animal" else np.ones(GRID * GRID); share = share / (share.sum() or 1)
    return unit(np.concatenate([p for l in layers for p in (unit(whole[l]), unit(share @ squares[l]))]))
COS = np.array([[np.cos((2 * x + 1) * u * np.pi / 64) * np.sqrt((2 if u else 1) / 32) for x in range(32)] for u in range(8)])
def photo_print(im, mirror=False):
    """64 bits for the whole photo, used to spot a photo that was sent before."""
    im = (ImageOps.mirror(im) if mirror else im).convert("L").resize((32, 32)); c = (COS @ np.asarray(im, float) @ COS.T).ravel(); return c > np.median(c[1:])

# ---------- an old photo, cropped, turned or retouched? ----------
# Two photos of the same moment share many small details, in the same places. Photos of another animal do not, even in the same home.
RING = ((0, -3), (1, -3), (2, -2), (3, -1), (3, 0), (3, 1), (2, 2), (1, 3), (0, 3), (-1, 3), (-2, 2), (-3, 1), (-3, 0), (-3, -1), (-2, -2), (-1, -3))
EDGE, STEP, LEVELS = 18, 12, (137, 109, 87, 69, 55, 43)        # pixels left out at the border, smallest step in brightness, details kept at each size
def draws(n):
    """The same "random" numbers as in the browser."""
    x, out = 1, []
    for _ in range(n): x = x * 16807 % 2147483647; out.append(x)
    return np.array(out)
def nine_in_a_row():
    m = np.arange(65536); m = m | m << 16; run = m.copy()
    for _ in range(8): m = m >> 1; run &= m
    return run > 0
def questions():
    """256 questions about a detail: is this point darker than that one? The points lie within 14 pixels. One set for each of 30 directions."""
    d = (draws(6000) % 11).reshape(-1, 2, 3).sum(2) - 15; d = d[(d ** 2).sum(1) <= 196][:512]; a = np.arange(30) * np.pi / 15; c, s = np.cos(a)[:, None], np.sin(a)[:, None]; x, y = d.T
    return np.stack([np.floor(x * c - y * s + .5 + 1e-9), np.floor(x * s + y * c + .5 + 1e-9)], 2).astype(int).reshape(30, 256, 2, 2)
NINE, ASK, PAIRS = nine_in_a_row(), questions(), draws(1200); DISC = np.array([(x, y) for y in range(-15, 16) for x in range(-15, 16) if x * x + y * y <= 225])
def details(im):
    """The details of a photo (corners, at six sizes): where they are, and the answers to the 256 questions."""
    grey = im.convert("L"); W, H = grey.size; where, what = [], []
    for level, most in enumerate(LEVELS):
        k = 2 ** (level / 3); w, h = int(W / k + .5), int(H / k + .5)
        if min(w, h) < 2 * EDGE + 8: break
        g = np.asarray(grey.resize((w, h)), np.int16); mid = g[EDGE:-EDGE, EDGE:-EDGE]; light = dark = 0; up = down = 0
        for b, (x, y) in enumerate(RING): d = g[EDGE + y:h - EDGE + y, EDGE + x:w - EDGE + x] - mid; light = light | (d > STEP).astype(np.uint16) << b; dark = dark | (d < -STEP).astype(np.uint16) << b; up = up + np.maximum(d - STEP, 0); down = down + np.maximum(-d - STEP, 0)
        s = np.pad(np.where(NINE[light] | NINE[dark], np.maximum(up, down), 0), 1); c = s[1:-1, 1:-1]; near = lambda y, x: s[1 + y:s.shape[0] - 1 + y, 1 + x:s.shape[1] - 1 + x]
        top = (c > 0) & np.all([c > near(*q) for q in ((-1, -1), (-1, 0), (-1, 1), (0, -1))], 0) & np.all([c >= near(*q) for q in ((0, 1), (1, -1), (1, 0), (1, 1))], 0)
        y, x = np.nonzero(top); o = np.argsort(-c[y, x], kind="stable")[:most]; y, x = y[o] + EDGE, x[o] + EDGE
        if not len(y): continue
        v = g[y[:, None] + DISC[:, 1], x[:, None] + DISC[:, 0]].astype(int); turn = np.floor(np.arctan2(v @ DISC[:, 1], v @ DISC[:, 0]) * 15 / np.pi + .5).astype(int) % 30
        t = np.pad(np.pad(g, 2, mode="edge").astype(np.int32).cumsum(0).cumsum(1), ((1, 0), (1, 0))); soft = t[5:, 5:] - t[:-5, 5:] - t[5:, :-5] + t[:-5, :-5]; q = ASK[turn]; v = soft[y[:, None, None] + q[..., 1], x[:, None, None] + q[..., 0]]
        where.append(((x + .5) * W / w - .5) + 1j * ((y + .5) * H / h - .5)); what.append(v[..., 0] < v[..., 1])
    return (np.concatenate(where), np.concatenate(what)) if where else (np.zeros(0, complex), np.zeros((0, 256), bool))
def common(a, b):
    """The details of photo a that fall in place on photo b with one single move (shift, turn, size): their places on both photos."""
    (p, da), (q, db) = a, b; none = p[:0], q[:0]
    if min(len(p), len(q)) < 8: return none
    far = 128 - np.where(da, 1, -1).astype(np.float32) @ np.where(db, 1, -1).astype(np.float32).T / 2; to = far.argmin(1); i = np.arange(len(p)); ok = (far.argmin(0)[to] == i) & (far[i, to] <= 64); p, q = p[ok], q[to[ok]]; n = len(p)
    if n < 6: return none
    one, two = (PAIRS % n).reshape(-1, 2).T; base = p[two] - p[one]; one, two, base = (v[abs(base) >= 10] for v in (one, two, base)); z = (q[two] - q[one]) / base; one, z = (v[(abs(z) > 1 / 3) & (abs(z) < 3)] for v in (one, z))
    if not len(z): return none
    fit = abs(z[:, None] * (p - p[one][:, None]) + q[one][:, None] - q) <= 4; best = fit[fit.sum(1).argmax()]; P, Q = p[best], q[best]; pc, qc = P.mean(), Q.mean(); size = (abs(P - pc) ** 2).sum()
    if size: z = ((Q - qc) * np.conj(P - pc)).sum() / size; again = abs(z * (p - pc) + qc - q) <= 4; best = again if again.sum() > best.sum() else best
    return p[best], q[best]
def in_place(a, b):
    """How many? Many, only when both photos show the same scene at the same moment."""
    return len(common(a, b)[0])

class Check:
    def __init__(self, folder, threads=1):
        import onnxruntime as ort
        folder = pathlib.Path(folder); self.config = c = json.loads((folder / "config.json").read_text()); o = ort.SessionOptions(); o.intra_op_num_threads = threads
        self.model = ort.InferenceSession(str(folder / c["model"]), o, providers=["CPUExecutionProvider"]); part = lambda k: Layer(np.fromfile(folder / c[k]["file"], "<f4"), **{q: v for q, v in c[k].items() if q not in ("file", "layers")}); self.finder, self.head = part("finder"), part("head") if "head" in c else None
    def look(self, im): whole, squares = self.model.run(None, {"x": tensor(im)}); return whole[0], squares[0]
    def find(self, im): return mask(locate(self.look(im.resize((SIDE, SIDE)))[1], self.finder, self.config["finder"]["layers"]), im.size)
    def describe(self, photo, shape):
        d = self.config["describe"]; one = lambda p, s: gather(*self.look(p), s, d["layers"], d["pool"]); v = one(photo, shape)
        if d["mirror"]: v = unit(v + one(ImageOps.mirror(photo), ImageOps.mirror(shape)))
        return unit(self.head(v)) if self.head else v
    def study(self, im):
        """What the check remembers about a photo. vector is None when no cat or dog was found."""
        cut = cut_out(im, self.find(im)); return {"print": photo_print(im), "mirror": photo_print(im, True), "vector": cut and self.describe(*cut), "details": details(im), "mirrored": details(ImageOps.mirror(im))}
    def verify(self, new, listing, recent=(), used=(), others=()):
        """All photos come from study(). listing: the first photos on file. recent: photos accepted since. used: every photo already sent. others: the other animals of this rescuer.
        A recent photo can show that the animal is the same, but it never counts against the other animals: one wrong photo, accepted once, must not open the door to the next ones."""
        c = self.config
        if any(min((p != q["print"]).sum() for p in (new["print"], new["mirror"])) <= c["reusedMaxBits"] for q in (*listing, *recent, *used)): return {"result": "reused"}
        if new["vector"] is None: return {"result": "no_animal"}
        near = lambda photos: max([float(new["vector"] @ q["vector"]) for q in photos if q["vector"] is not None], default=None); first, score = near(listing), near([*listing, *recent])
        if score is None: return {"result": "review", "score": None}
        if score < c["review"]: return {"result": "different", "score": score}
        # A photo taken at the same moment as one on file is not a new one, even after a crop, a turn or a filter. A person compares the two.
        for q in (*listing, *recent) if c.get("sceneMin") else ():
            points = max(in_place(new[k], q["details"]) for k in ("details", "mirrored"))
            if points >= c["sceneMin"]: return {"result": "review", "score": score, "scene": points}
        if score < c["accept"]: return {"result": "review", "score": score}
        rival = near(others); held = rival is not None and c["margin"] is not None and (-1 if first is None else first) - rival < c["margin"]
        return {"result": "review" if held else "accepted", "score": score, "rival": rival}

if __name__ == "__main__":
    a = argparse.ArgumentParser(description="Is it the same animal?"); a.add_argument("models"); a.add_argument("photo"); a.add_argument("--listing", nargs="+", required=True); a.add_argument("--recent", nargs="*", default=[]); a.add_argument("--others", nargs="*", default=[]); a = a.parse_args(); check = Check(a.models); see = lambda paths: [check.study(load(p)) for p in paths]
    print(json.dumps(check.verify(see([a.photo])[0], see(a.listing), see(a.recent), (), see(a.others))))
