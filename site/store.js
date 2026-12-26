// Demo state, kept in this browser only. Amounts are in sen (1 RM = 100 sen) so sums are exact.
const KEY = "still-me-v1";
// Billplz Basic price list, read 24 Dec 2026: RM 1.25 per bank payment in, RM 1.25 per transfer out. 8% tax added to both.
export const FEE = { payIn: 135, transfer: 135 };
export const FRAMES = 4, MAX_TRIES = 5, MONTH_DAYS = 30, REFUND_DAYS = 45;
const DAY = 86400000;
export const PLANS = [4000, 8000, 16000], SMALLEST = 2000;

let pets = [];
export let state = load();
function load() { try { return { ...blank(), ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return blank(); } }
function blank() { return { own: [], sponsorships: [], events: [], sent: {}, tries: {}, review: [], skipped: 0 }; }
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; }
}
export function reset() { localStorage.removeItem(KEY); state = blank(); }

// The demo has one clock: real time, plus the days skipped with the demo buttons.
export const now = () => Date.now() + state.skipped * DAY;

export async function init() { pets = await (await fetch("data/pets.json")).json(); expire(); }
export const allPets = () => [...pets, ...state.own];
export const pet = id => allPets().find(p => p.id === id);
/** The other animals of the same species with the same rescuer. */
export const neighbours = id => { const p = pet(id); return allPets().filter(q => q.id !== id && q.rescuer === p.rescuer && q.species === p.species); };
export const rm = sen => `RM ${(sen / 100).toFixed(2).replace(/\.00$/, "")}`;

export function split(gross) {
  const fee = FEE.payIn + FEE.transfer * FRAMES, net = gross - fee, part = Math.floor(net / FRAMES);
  return { gross, fee, net, parts: Array.from({ length: FRAMES }, (_, i) => i === FRAMES - 1 ? net - part * (FRAMES - 1) : part) };
}
function log(kind, petId, text, amount = 0) { state.events.unshift({ at: now(), kind, petId, text, amount }); }

export function sponsor(petId, gross) {
  const s = split(gross), entry = { id: crypto.randomUUID(), petId, at: now(), ...s, frames: s.parts.map(amount => ({ amount, status: "locked", photo: null })) };
  state.sponsorships.unshift(entry); log("locked", petId, `New sponsor for ${pet(petId).name}. Money locked for ${FRAMES} photos.`, s.net); save(); return entry;
}
export const strips = petId => state.sponsorships.filter(s => s.petId === petId);
// One part per month and per gift: the next one opens MONTH_DAYS after the last photo that was accepted or is being checked.
const locked = s => s.frames.find(f => f.status === "locked"), lastPhoto = s => Math.max(0, ...s.frames.filter(f => f.status === "released" || f.status === "review").map(f => f.at));
const due = s => now() - lastPhoto(s) >= MONTH_DAYS * DAY ? locked(s) : undefined;
export const waiting = petId => strips(petId).reduce((t, s) => t + (due(s)?.amount || 0), 0);
/** When the next part opens, if every locked part has to wait. */
export function opens(petId) { const l = strips(petId).filter(locked); return l.length && !l.some(due) ? Math.min(...l.map(lastPhoto)) + MONTH_DAYS * DAY : null; }

const today = () => new Date(now()).toISOString().slice(0, 10);
/** The visitor's own pets can be tested as often as wanted. */
export const triesLeft = petId => pet(petId)?.own ? Infinity : MAX_TRIES - (state.tries[petId + today()] || 0);
export const usedPhotos = () => [...new Set([...Object.values(state.sent).flat(), ...pets.flatMap(p => p.listing), ...state.own.flatMap(p => p.listing)])];

/** Photos accepted by the check or by a person. They join the file, so next month's photo is compared with a recent one. */
export const accepted = petId => [...new Set(strips(petId).flatMap(s => s.frames.filter(f => f.status === "released").map(f => f.photo)))];

// How a photo arrived: { from: "camera" | "file" | "sample", taken: date written in the file, or null }
const REAL_MONTH = MONTH_DAYS * DAY;
/** Is the date written in the file more than a month old? This compares with the real date, not with the demo clock. */
export const tooOld = how => how?.from === "file" && how.taken != null && Date.now() - how.taken > REAL_MONTH;
/** A file never moves money by itself, because it can be old: a person must find today's code on it. Photos taken with the site's camera need no code. */
export const doubt = (petId, how) => how?.from === "file" ? { code: code(petId), old: tooOld(how) ? how.taken : null } : null;
export const origin = how => how?.from === "camera" ? "Taken in the app." : how?.from === "file" ? how.taken != null ? `File dated ${new Date(how.taken).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.` : "File without a date." : "";

// One code per animal per day. The rescuer writes it on paper next to the animal, so an old photo stands out.
export function code(petId) { let h = 2166136261; for (const c of petId + today()) h = Math.imul(h ^ c.charCodeAt(0), 16777619); const A = "ACDEFHJKLMNPRTUVWXY34679"; return Array.from({ length: 4 }, (_, i) => A[(h >>> (i * 6)) % A.length]).join(""); }

function fill(petId, photo, status) {
  let total = 0; for (const s of strips(petId)) { const f = due(s); if (f) { Object.assign(f, { status, photo, at: now(), fresh: status === "released" }); total += f.amount; } } return total;
}
/** Puts a photo, and the money it would release, in the hands of a person. */
function hold(petId, photo, how, more, text) {
  (state.sent[petId] ??= []).push(photo); const amount = fill(petId, photo, "review"), came = origin(how);
  state.review.unshift({ id: crypto.randomUUID(), petId, photo, how, amount, ...more }); log("held", petId, came ? `${text} ${came}` : text, amount); return amount;
}
/** The check can be wrong about an animal that grew, or that was photographed in another light. After a refusal, the rescuer can ask a person to compare the photos. */
export function appeal(petId, photo, check, how) {
  if (!waiting(petId)) return 0; const p = pet(petId), amount = hold(petId, photo, how, { match: check.match, asked: true, ...doubt(petId, how) }, `${p.rescuer} asked a person to look at the refused photo of ${p.name}.`); save(); return amount;
}
/** Applies the result of a photo check. Returns the amount moved, held or kept locked. When no part is due, a good photo moves nothing and can be sent again later. */
export function settle(petId, check, photo, how) {
  const p = pet(petId), k = petId + today(), due = waiting(petId), came = origin(how) && " " + origin(how); let amount = due;
  if (check.result !== "no_animal") state.tries[k] = (state.tries[k] || 0) + 1;
  if (check.result === "accepted" && !due) log("checked", petId, `Photo of ${p.name} passed the check. No part was due.`);
  if (check.result === "accepted" && due) { (state.sent[petId] ??= []).push(photo); amount = fill(petId, photo, "released"); log("released", petId, `New photo of ${p.name} accepted. Money sent to ${p.rescuer}.${came}`, amount); }
  if (check.result === "review" && due) { const { match, rival, scene, old, code, sure } = check; amount = hold(petId, photo, how, { match, rival, scene, old, code, sure }, `${check.rival ? `Photo sent for ${p.name} looks more like ${check.rival.name}.` : check.scene || check.old ? `Photo of ${p.name} may be an old one.` : check.sure ? `Photo of ${p.name} matches, but it comes from a file.` : `Photo of ${p.name} is unclear.`} A person will ${check.sure && !check.old ? "look for the daily code" : "look at it"}.`); }
  if (check.result === "different") log("blocked", petId, `Photo sent for ${p.name} looks like another animal. Money stays locked.`, due);
  if (check.result === "reused") log("blocked", petId, `Photo sent for ${p.name} was already used. Money stays locked.`, due);
  save(); return amount;
}
/** No accepted photo for REFUND_DAYS days: every locked part goes back, with the fees of the transfers that will not happen (one is used to send the refund). */
export function refund(sponsorshipId) {
  const s = state.sponsorships.find(s => s.id === sponsorshipId), open = s ? s.frames.filter(f => f.status === "locked") : []; if (!open.length) return 0;
  s.feeBack = FEE.transfer * (open.length - 1); for (const f of open) f.status = "refunded";
  const amount = open.reduce((t, f) => t + f.amount, s.feeBack); log("refunded", s.petId, `No new photo of ${pet(s.petId).name} for ${REFUND_DAYS} days. Money returned to the sponsor.`, amount); save(); return amount;
}
/** Demo only: moves the clock. Every gift left without a photo for REFUND_DAYS is then returned. Returns the refunds as { sponsorship id: amount }. */
export function skip(days) { state.skipped += days; save(); return expire(); }
function expire() { const done = {}; for (const s of state.sponsorships) if (locked(s) && now() - Math.max(s.at, lastPhoto(s)) >= REFUND_DAYS * DAY) done[s.id] = refund(s.id); return done; }
export function decide(reviewId, same) {
  const i = state.review.findIndex(r => r.id === reviewId); if (i < 0) return; const [r] = state.review.splice(i, 1), p = pet(r.petId);
  for (const s of strips(r.petId)) for (const f of s.frames) if (f.status === "review" && f.photo === r.photo) Object.assign(f, same ? { status: "released", fresh: true } : { status: "locked", photo: null, at: null });
  log(same ? "released" : "blocked", r.petId, same ? `A person confirmed the photo of ${p.name}. Money sent to ${p.rescuer}.` : `A person rejected the photo sent for ${p.name}. Money stays locked.`, r.amount); save();
}
export function addOwn(name, species, listing) {
  const p = { id: "own-" + crypto.randomUUID().slice(0, 8), name, species, rescuer: "you", age: "Added by you", need: "Added to try the photo check.", listing, samples: [], own: true }; state.own.push(p); const ok = save(); if (!ok) state.own.pop(); return ok && p;
}
export function seen() { for (const s of state.sponsorships) for (const f of s.frames) delete f.fresh; save(); }
export function totals() {
  const t = { released: 0, locked: 0, review: 0, refunded: 0 }; for (const s of state.sponsorships) { t.refunded += s.feeBack || 0; for (const f of s.frames) t[f.status] += f.amount; } return t;
}
