// Where a photo comes from: the camera, or a file. And where the visitor's photos are kept: on this device only,
// in the browser's own database, which has room for hundreds of them.
let base = null; const urls = new Map();
const open = () => base ??= new Promise((ok, no) => { const r = indexedDB.open("still-me", 1); r.onupgradeneeded = () => r.result.createObjectStore("photos"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function act(mode, job) { const t = (await open()).transaction("photos", mode), r = job(t.objectStore("photos")); return new Promise((ok, no) => { t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); }
const inline = blob => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => no(f.error); f.readAsDataURL(blob); });

/** Reads the photos kept from an earlier visit. */
export async function start() { try { const [ids, blobs] = await Promise.all([act("readonly", s => s.getAllKeys()), act("readonly", s => s.getAll())]); ids.forEach((id, i) => urls.set(id, URL.createObjectURL(blobs[i]))); } catch { /* no database, as in some private windows: photos are then kept as text by keep() */ } }
/** The address to show for a photo. Sample photos are already an address. */
export const src = id => urls.get(id) ?? id;
export async function keep(blob) {
  const id = "mine-" + crypto.randomUUID();
  try { await act("readwrite", s => s.put(blob, id)); } catch { return inline(blob); }
  urls.set(id, URL.createObjectURL(blob)); return id;
}
/** The photos kept on this device. */
export const kept = () => [...urls.keys()];
export async function drop(id) { if (!urls.delete(id)) return; try { await act("readwrite", s => s.delete(id)); } catch { /* it will be removed at the next reset */ } }
export async function clear() { urls.clear(); try { await act("readwrite", s => s.clear()); } catch { /* nothing was kept */ } }

/** The date the camera wrote in a JPEG file, or null. It is a hint, not a proof: many apps remove it, and it can be changed. */
export async function takenOn(file) {
  const v = new DataView(await file.slice(0, 262144).arrayBuffer());
  try {
    if (v.getUint16(0) !== 0xFFD8) return null;
    for (let at = 2; ; at += 2 + v.getUint16(at + 2)) {
      const mark = v.getUint16(at); if (mark < 0xFFC0 || mark === 0xFFDA) return null;
      if (mark === 0xFFE1 && v.getUint32(at + 4) === 0x45786966) return readDate(v, at + 10);
    }
  } catch { return null; } // the file ends early: no date
}
function readDate(v, from) {
  const little = v.getUint16(from) === 0x4949, u16 = o => v.getUint16(from + o, little), u32 = o => v.getUint32(from + o, little);
  const find = (table, tag) => { for (let i = 0, n = u16(table); i < n; i++) { const e = table + 2 + i * 12; if (u16(e) === tag) return u32(e + 8); } return null; };
  const more = find(u32(4), 0x8769), text = (more && find(more, 0x9003)) ?? find(u32(4), 0x0132); if (text == null) return null;
  const m = Array.from({ length: 19 }, (_, i) => String.fromCharCode(v.getUint8(from + text + i))).join("").match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)$/);
  return m && +m[1] ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : null;
}

/** Opens the camera in a window and gives the photo taken there, or null if the visitor closes it. */
export async function shoot(box) {
  const video = box.querySelector("video"), stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1600 } } });
  try {
    video.srcObject = stream; box.showModal(); await video.play();
    return await new Promise(done => {
      box.onclose = () => done(null); box.querySelector("[data-cancel]").onclick = () => box.close();
      box.querySelector("[data-shot]").onclick = () => { const c = document.createElement("canvas"); c.width = video.videoWidth; c.height = video.videoHeight; c.getContext("2d").drawImage(video, 0, 0); c.toBlob(done, "image/jpeg", .95); };
    });
  } finally { stream.getTracks().forEach(t => t.stop()); video.srcObject = null; box.onclose = null; if (box.open) box.close(); }
}
