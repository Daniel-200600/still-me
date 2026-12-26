// No sen may appear or vanish: gifts, fees, monthly parts, refusals, human decisions and refunds must always add up. Run: node tests/money.mjs
import assert from "node:assert"; import fs from "node:fs";
const mem = {}; globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => mem[k] = v, removeItem: k => delete mem[k] };
globalThis.fetch = async () => ({ json: async () => JSON.parse(fs.readFileSync(new URL("../site/data/pets.json", import.meta.url), "utf8")) });
const S = await import("../site/store.js"); await S.init(); const id = S.allPets()[0].id;
for (const g of [...S.PLANS, 1234, 9999]) { const s = S.split(g); assert.equal(s.fee + s.parts.reduce((a, b) => a + b), g); }
const a = S.sponsor(id, 8000), b = S.sponsor(id, 4000), sum = () => { const t = S.totals(); return t.locked + t.released + t.review; }, net = a.net + b.net, month = a.parts[0] + b.parts[0];
assert.equal(S.waiting(id), month);

// First month: one good photo pays one part of each gift, and nothing else can
let paid = S.settle(id, { result: "accepted" }, "p1"); assert.equal(paid, month); assert.equal(S.totals().released, paid);
S.settle(id, { result: "different" }, "p2"); S.settle(id, { result: "reused" }, "p1"); assert.equal(S.totals().released, paid);
const tries = S.triesLeft(id); S.settle(id, { result: "no_animal" }, "p3"); assert.equal(S.triesLeft(id), tries);
assert.equal(S.waiting(id), 0); assert.ok(S.opens(id) > S.now()); assert.equal(S.settle(id, { result: "accepted" }, "early"), 0); assert.equal(S.totals().released, paid); assert.ok(!S.usedPhotos().includes("early"));
assert.equal(S.settle(id, { result: "review", match: "x" }, "early2"), 0); assert.equal(S.state.review.length, 0); assert.equal(sum(), net);
assert.equal(S.triesLeft(id), 0); assert.ok(S.usedPhotos().includes("p1")); assert.match(S.code(id), /^[A-Z0-9]{4}$/);

// A gift made after this month's photo waits for its own first photo
const late = S.sponsor(id, 16000); assert.equal(S.waiting(id), late.parts[0]); assert.equal(S.opens(id), null); assert.equal(S.refund(late.id), late.net + S.FEE.transfer * 3); assert.equal(sum(), net);
S.skip(29); assert.equal(S.waiting(id), 0); assert.deepEqual(S.skip(1), {}); assert.equal(S.waiting(id), month); assert.equal(S.triesLeft(id), S.MAX_TRIES);

// Second month: an unclear photo holds the money, a refusal by a person frees the month for a new photo
S.settle(id, { result: "review", match: "x" }, "p4"); assert.equal(S.totals().review, month); assert.equal(S.waiting(id), 0); assert.equal(sum(), net);
S.decide(S.state.review[0].id, false); assert.equal(S.totals().review, 0); assert.equal(S.totals().released, paid); assert.equal(S.waiting(id), month); assert.equal(sum(), net);
S.settle(id, { result: "review", match: "x", rival: { name: "Y", photo: "y", score: .7 } }, "p5"); assert.equal(S.state.review[0].rival.name, "Y"); S.decide(S.state.review[0].id, true); assert.equal(S.totals().released, 2 * month); assert.equal(S.waiting(id), 0); assert.equal(sum(), net);

// Refunds: by hand, then after two months without a photo
const c = S.sponsor(id, 8000), before = S.totals(), k = c.frames.filter(f => f.status === "locked").length, back = S.refund(c.id);
assert.equal(back, c.net + S.FEE.transfer * (k - 1)); assert.equal(S.totals().refunded, before.refunded + back); assert.equal(S.totals().locked, before.locked - c.net); assert.equal(S.totals().released, before.released); assert.equal(S.refund(c.id), 0);
assert.equal(back + S.FEE.payIn + S.FEE.transfer, c.gross); // the sponsor only loses one payment in and one transfer out
const other = S.allPets()[2].id, young = S.sponsor(other, 4000); assert.deepEqual(S.skip(S.MONTH_DAYS), {});
const part = S.state.sponsorships.find(s => s.id === a.id), left = part.frames.filter(f => f.status === "locked"), sent = S.totals().released, due = left.reduce((t, f) => t + f.amount, 0); assert.equal(left.length, 2);
const done = S.skip(S.MONTH_DAYS); assert.equal(done[a.id], due + S.FEE.transfer * (left.length - 1)); assert.deepEqual(Object.keys(done).sort(), [a.id, b.id, young.id].sort()); assert.equal(S.totals().released, sent); assert.equal(S.totals().locked, 0); assert.equal(S.waiting(id), 0); assert.equal(S.opens(id), null);

// Four photos in four months empty the strip
const full = S.sponsor(other, 8000), start = S.totals().released; for (let m = 0; m < 4; m++) { assert.equal(S.settle(other, { result: "accepted" }, "m" + m), full.parts[m]); assert.deepEqual(S.skip(S.MONTH_DAYS), {}); }
assert.equal(S.totals().released - start, full.net); assert.equal(S.opens(other), null); assert.deepEqual(S.skip(90), {});

// The other animals of the same rescuer, including the visitor's own pets
assert.deepEqual(S.neighbours("kopi").map(p => p.id), ["karipap"]); const p1 = S.addOwn("A", "pet", ["1", "2"]), p2 = S.addOwn("B", "pet", ["3", "4"]); assert.deepEqual(S.neighbours(p1.id).map(p => p.id), [p2.id]); assert.deepEqual(S.neighbours("kopi").map(p => p.id), ["karipap"]);
const { heldBack } = await import("../site/verify.js"); assert.equal(heldBack(.70, .74, -.05), false); assert.equal(heldBack(.70, .76, -.05), true); assert.equal(heldBack(.60, .90, null), false); assert.equal(heldBack(.60, .90, undefined), false);

// The visitor's own pets have no daily limit; the demo ones start again the next day
assert.equal(S.triesLeft(p1.id), Infinity); for (let i = 0; i < S.MAX_TRIES; i++) S.settle("kopi", { result: "different" }, "n" + i); assert.equal(S.triesLeft("kopi"), 0); S.skip(1); assert.equal(S.triesLeft("kopi"), S.MAX_TRIES);

// Accepted photos join the file; held, refused and rejected ones do not
const kicap = S.allPets().find(p => p.id === "kicap").id; S.sponsor(kicap, 2500); S.sponsor(kicap, 4000); assert.deepEqual(S.accepted(kicap), []); S.settle(kicap, { result: "accepted" }, "k1", { from: "camera" }); assert.deepEqual(S.accepted(kicap), ["k1"]); assert.match(S.state.events[0].text, /Taken in the app\.$/);
S.skip(30); S.settle(kicap, { result: "review" }, "k2"); assert.deepEqual(S.accepted(kicap), ["k1"]); S.decide(S.state.review[0].id, false); assert.deepEqual(S.accepted(kicap), ["k1"]); S.settle(kicap, { result: "review" }, "k3"); S.decide(S.state.review[0].id, true); assert.deepEqual(S.accepted(kicap).sort(), ["k1", "k3"]);

// A file whose own date is more than a month old needs a person. The camera, a recent file or a file without a date do not.
const ago = d => Date.now() - d * 86400000; assert.equal(S.tooOld({ from: "file", taken: ago(31) }), true); assert.equal(S.tooOld({ from: "file", taken: ago(29) }), false); assert.equal(S.tooOld({ from: "file", taken: null }), false); assert.equal(S.tooOld({ from: "camera" }), false); assert.equal(S.tooOld(undefined), false);
// Only the camera (and the samples, which stand for it) can move money without a person. A file always needs the code of the day.
assert.equal(S.doubt("kopi", { from: "camera" }), null); assert.equal(S.doubt("kopi", { from: "sample" }), null); assert.deepEqual(S.doubt("kopi", { from: "file", taken: null }), { code: S.code("kopi"), old: null }); assert.deepEqual(S.doubt("kopi", { from: "file", taken: ago(29) }), { code: S.code("kopi"), old: null }); { const t = ago(40); assert.equal(S.doubt("kopi", { from: "file", taken: t }).old, t); }
{ const abu = "abu", g = S.sponsor(abu, 4000); S.settle(abu, { result: "review", sure: true, ...S.doubt(abu, { from: "file", taken: null }) }, "a1", { from: "file", taken: null }); assert.match(S.state.events[0].text, /comes from a file\. A person will look for the daily code\. File without a date\.$/); assert.equal(S.state.review[0].code, S.code(abu)); assert.equal(S.totals().review, g.parts[0]); S.decide(S.state.review[0].id, true); assert.deepEqual(S.accepted(abu), ["a1"]); }
// After a refusal, the rescuer can ask a person. The money is then on hold, and moves only if that person agrees.
{ const id = "susu", g = S.sponsor(id, 8000), all = () => { const t = S.totals(); return t.locked + t.released + t.review; }, total = all(), sent = S.totals().released, r = { result: "different", score: .3, match: "x" };
  assert.equal(S.settle(id, r, "s1", { from: "camera" }), g.parts[0]); assert.equal(S.totals().review, 0); const tries = S.triesLeft(id); assert.equal(S.appeal(id, "s1", r, { from: "camera" }), g.parts[0]); assert.equal(S.triesLeft(id), tries); assert.equal(S.totals().review, g.parts[0]); assert.equal(S.waiting(id), 0); assert.equal(all(), total);
  assert.match(S.state.events[0].text, /asked a person to look at the refused photo of Susu\. Taken in the app\.$/); assert.equal(S.state.review[0].asked, true); assert.equal(S.state.review[0].code, undefined); assert.equal(S.appeal(id, "s1", r, { from: "camera" }), 0); assert.equal(S.state.review.length, 1);
  S.decide(S.state.review[0].id, false); assert.equal(S.totals().released, sent); assert.equal(S.waiting(id), g.parts[0]); assert.deepEqual(S.accepted(id), []); assert.equal(all(), total);
  S.settle(id, r, "s2", { from: "file", taken: null }); S.appeal(id, "s2", r, { from: "file", taken: null }); assert.equal(S.state.review[0].code, S.code(id)); S.decide(S.state.review[0].id, true); assert.equal(S.totals().released, sent + g.parts[0]); assert.deepEqual(S.accepted(id), ["s2"]); assert.equal(all(), total); assert.equal(S.appeal(id, "s3", r, { from: "camera" }), 0); }
assert.equal(S.origin({ from: "file", taken: null }), "File without a date."); assert.equal(S.origin({ from: "sample" }), ""); assert.match(S.origin({ from: "file", taken: Date.UTC(2026, 2, 3, 12) }), /^File dated 3 March 2026\.$/);

// Any amount from RM 20 is shared to the last sen
for (const g of [S.SMALLEST, 2100, 5000, 12300, 1000000]) { const s = S.split(g); assert.equal(s.fee + s.parts.reduce((a, b) => a + b), g); assert.ok(s.parts.every(x => x > 0)); }
console.log("money: ok");
