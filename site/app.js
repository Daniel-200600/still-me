import * as S from "./store.js";
import { verifyPhoto, warm, decode, prepare } from "./verify.js";
import { start, src, keep, kept, drop, clear, takenOn, shoot } from "./photos.js";

const main = document.getElementById("main"), $ = (q, el = document) => el.querySelector(q);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const rm = S.rm, img = (photo, alt = "") => `<img src="${esc(src(photo))}" alt="${esc(alt)}" loading="lazy">`;
let toastTimer; function toast(t) { const el = $("#toast"); el.textContent = t; el.classList.add("on"); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("on"), 4000); }

const day = t => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const skipButton = (days, text) => `<button type="button" class="link" data-skip="${days}">Demo: go to ${text}</button>`, monthButton = skipButton(S.MONTH_DAYS, "next month");
const LABEL = { locked: "locked", released: "sent", review: "being checked", refunded: "refunded" };
function strip(s, p, wide = true) {
  return `<div class="strip ${wide ? "wide" : ""}">${s.frames.map((f, i) => `<figure class="frame ${f.status} ${f.fresh ? "fresh" : ""}"><div class="pic ${f.photo ? "" : "curtain"}">${f.photo ? img(f.photo, `${p.name}, photo ${i + 1}`) : ""}</div><figcaption><span>Photo ${i + 1}</span><span>${rm(f.amount)} ${LABEL[f.status]}</span></figcaption></figure>`).join("")}</div>`;
}
const card = p => `<li class="pet"><a class="photo" href="#/animal/${p.id}" tabindex="-1" aria-hidden="true">${img(p.listing[0])}</a><div class="stack"><h3>${esc(p.name)}</h3><p class="soft">${esc(p.age)}. With ${esc(p.rescuer)}.</p><p>${esc(p.need)}</p><a class="btn" href="#/animal/${p.id}">Sponsor ${esc(p.name)}</a></div></li>`;

const views = {
  ""() {
    const p = S.allPets()[0], parts = S.split(8000).parts, demo = { frames: parts.map((amount, i) => ({ amount, status: i < 2 ? "released" : "locked", photo: i < 2 ? p.listing[i] : null })) };
    main.innerHTML = `<section class="hero"><div class="stack"><h1>No new photo, no payout.</h1><p>Sponsor a rescue animal once. Your gift is split into four parts, and each part is sent only when the rescuer takes a new photo and it shows the same animal.</p><div class="row"><a class="btn" href="#/animals">Choose an animal</a><a class="btn second" href="#/check/${p.id}">Try to fool the photo check</a></div></div>${strip(demo, p, false)}</section>
    <section class="stack"><h2>Waiting for a sponsor</h2><ul class="pets">${S.allPets().filter(p => !p.own).slice(0, 4).map(card).join("")}</ul></section>`;
  },
  animals() { main.innerHTML = `<section class="stack"><h1>Animals</h1><p>Every animal here has photos on file, so new ones can be compared.</p><ul class="pets">${S.allPets().map(card).join("")}</ul></section>`; },

  animal(id) {
    const p = S.pet(id); if (!p) return views.missing(); const mine = S.strips(id);
    main.innerHTML = `<section class="two"><div class="stack"><h1>${esc(p.name)}</h1><p class="soft">${esc(p.age)}. With ${esc(p.rescuer)}.</p><p>${esc(p.need)}</p>${img(p.listing[0], p.name).replace("<img", '<img style="border-radius:12px;width:100%;max-width:30rem"')}<div class="thumbs">${p.listing.slice(1).map(u => img(u, `${p.name} on file`)).join("")}</div></div>
    <form class="panel" id="give"><h2>Sponsor ${esc(p.name)}</h2><fieldset><legend>Pay once, for four photos</legend><div class="amounts">${S.PLANS.map((g, i) => `<label><input type="radio" name="g" value="${g}" ${i === 1 ? "checked" : ""}><b>${rm(g)}</b><small>${rm(g / 4)} a month</small></label>`).join("")}</div><label class="other">Another amount, in RM<input type="number" name="other" min="${S.SMALLEST / 100}" max="10000" step="1" inputmode="numeric" placeholder="${S.SMALLEST / 100} or more"></label></fieldset><dl class="sum" id="sum"></dl><p class="soft">If no accepted photo arrives within ${S.REFUND_DAYS} days, the part that is still locked goes back to you.</p><button class="btn">Pay (simulated)</button></form></section>
    ${mine.length ? `<section class="stack"><h2>Your photo strip${mine.length > 1 ? "s" : ""}</h2><div class="stack">${mine.map(s => strip(s, p) + (s.frames.some(f => f.status === "locked") ? `<p><button type="button" class="link" data-late="${s.id}">Demo: skip ${S.REFUND_DAYS} days without a photo</button></p>` : "")).join("")}</div>${S.waiting(id) || S.opens(id) ? `<p>${S.waiting(id) ? `The next part is sent when ${esc(p.rescuer)} sends a new photo.` : `One part per month. The next one opens on ${day(S.opens(id))}. ${monthButton}`}</p><a class="btn second" style="justify-self:start" href="#/check/${p.id}">Send a photo as the rescuer</a>` : ""}</section>` : ""}`;
    const f = $("#give"), gift = () => f.other.value ? Math.round(f.other.value * 100) : +f.g.value, sum = e => {
      if (e?.target.name === "g") f.other.value = ""; else if (f.other.value) f.querySelectorAll("[name=g]").forEach(g => g.checked = false); else if (!f.g.value) f.querySelectorAll("[name=g]")[1].checked = true;
      if (!f.checkValidity()) return $("#sum").innerHTML = `<dt>Choose RM ${S.SMALLEST / 100} or more, in whole ringgit.</dt>`; const s = S.split(gift()); $("#sum").innerHTML = `<dt>Your gift</dt><dd>${rm(s.gross)}</dd><dt>Bank fees: 1 payment in, ${S.FRAMES} transfers out</dt><dd>${rm(s.fee)}</dd><dt class="total">For ${esc(p.name)}</dt><dd class="total">${rm(s.net)}</dd><dt>Sent for each accepted photo</dt><dd>${rm(s.parts[0])}</dd>`; };
    f.oninput = sum; sum(); f.onsubmit = e => { e.preventDefault(); S.sponsor(id, gift()); toast(`Paid (simulated). The money is locked until ${p.name}'s next photo.`); views.animal(id); $(".strip")?.scrollIntoView({ behavior: "smooth", block: "center" }); };
    main.querySelectorAll("[data-late]").forEach(b => b.onclick = () => { const a = S.skip(S.REFUND_DAYS)[b.dataset.late]; views.animal(id); $(".strip")?.scrollIntoView({ block: "center" }); toast(`${rm(a)} returned to you (simulated).`); });
    setTimeout(S.seen, 2500);
  },

  check(id) {
    const here = location.hash, list = S.allPets(), p = S.pet(id) || list[0], used = S.usedPhotos(), fresh = (p.fresh || []).find(u => !used.includes(u)), sib = p.sibling && S.pet(p.sibling), other = sib && (sib.fresh || []).find(u => !used.includes(u));
    const samples = [[fresh, `A new photo of ${p.name}`], [other, `${sib?.name}, from the same rescuer`], [p.listing[0], "A photo already on file"], [p.edited, "The same, cropped, flipped and brighter"]].filter(s => s[0]);
    main.innerHTML = `<section class="stack"><h1>Send a photo</h1><p>You are the rescuer. Send a new photo of the animal to receive this month's part. Or try to cheat.</p></section>
    <section class="two"><div class="panel"><label class="field">Animal<select id="who">${list.map(q => `<option value="${q.id}" ${q.id === p.id ? "selected" : ""}>${esc(q.name)}, with ${esc(q.rescuer)}</option>`).join("")}</select></label>
      ${p.own ? "" : `<div class="stack"><h3>Pick a sample</h3><div class="samples">${samples.map(([u, t]) => `<button type="button" data-photo="${esc(u)}">${img(u)}<span>${esc(t)}</span></button>`).join("")}</div></div>`}
      <div class="stack"><h3>${p.own ? "Send a photo" : "Or send your own"}</h3><div class="row"><button type="button" class="btn" id="shoot">Take a photo now</button><label class="btn second file">Choose a file<input type="file" accept="image/*" id="file"></label></div>
        <p class="soft">A photo taken here can be paid at once. A file can be old, so write today's code on paper next to ${esc(p.name)}, and a person will look for it: <span class="code">${S.code(p.id)}</span></p></div>
      <details><summary>Test it with your own pet</summary><form class="stack" id="own" style="padding-top:1rem"><label class="field">Name<input type="text" name="name" required maxlength="30"></label><label class="field">Two to eight photos to keep on file<input type="file" name="photos" accept="image/*" multiple required></label><button class="btn" style="justify-self:start">Add my pet</button></form></details></div>
    <div class="match" id="match"><figure><div class="pic">${img(p.listing[0], `${p.name} on file`)}</div><figcaption>${esc(p.name)}, on file</figcaption></figure><figure><div class="pic curtain"></div><figcaption>Photo sent</figcaption></figure><div class="verdict" role="status"><strong>${S.waiting(p.id) ? `${rm(S.waiting(p.id))} locked` : S.opens(p.id) ? "This month's part is done" : "Nothing locked yet"}</strong><p>${S.waiting(p.id) ? `Waiting for a new photo of ${esc(p.name)}.` : S.opens(p.id) ? `The next part opens on ${day(S.opens(p.id))}. ${monthButton}` : `You can still test the check. To see money move, <a href="#/animal/${p.id}">sponsor ${esc(p.name)}</a> first.`}</p></div></div></section>`;
    $("#who").onchange = e => location.hash = `#/check/${e.target.value}`;
    main.querySelectorAll("[data-photo]").forEach(b => b.onclick = () => run(p, b.dataset.photo, { from: "sample" }));
    $("#shoot").onclick = async () => { let f; try { f = await shoot($("#camera")); } catch { return toast("No camera could be opened here. Choose a file instead."); } if (f) run(p, f, { from: "camera" }); };
    $("#file").onchange = async e => { const f = e.target.files[0]; if (f) try { await decode(f); run(p, f, { from: "file", taken: await takenOn(f) }); } catch { toast("This file could not be read as a photo. Try a JPG or PNG."); } e.target.value = ""; };
    $("#own").onsubmit = async e => { e.preventDefault(); const fs = [...e.target.photos.files]; if (busy) return; if (fs.length < 2 || fs.length > 8) return toast("Choose two to eight photos."); busy = true; try { const small = await Promise.all(fs.map(shrink)), q = S.addOwn(e.target.name.value.trim(), "pet", await Promise.all(small.map(keep))); if (!q) return toast("There is no room left in this browser. Reset the demo, then try again."); toast(`${q.name} was added. Now send another photo.`); location.hash = `#/check/${q.id}`; } catch { toast("One of these files could not be read as a photo."); } finally { busy = false; } };
    warm([...p.listing, ...S.accepted(p.id)], S.neighbours(p.id).flatMap(q => q.listing), () => location.hash === here).catch(() => {});
  },

  record() {
    const t = S.totals(), R = S.state.review, kind = { released: "released", held: "held", blocked: "blocked", locked: "" };
    main.innerHTML = `<section class="stack"><h1>Public record</h1><p>Every gift, every photo and every refusal, in order.</p><dl class="totals"><div><dt>Sent to rescuers</dt><dd>${rm(t.released)}</dd></div><div><dt>Waiting for a photo</dt><dd>${rm(t.locked)}</dd></div><div><dt>Being checked by a person</dt><dd>${rm(t.review)}</dd></div><div><dt>Returned to sponsors</dt><dd>${rm(t.refunded)}</dd></div></dl></section>
    ${R.length ? `<section class="stack"><h2>Needs a person</h2><p>The check could not decide alone. Look at the photos, then choose.</p><div class="two">${R.map(r => { const p = S.pet(r.petId), old = r.scene || r.old, [yes, no] = r.asked ? ["Same animal", "Different animal"] : old ? ["New photo", "Old photo"] : r.sure ? ["Code found", "No code"] : ["Same animal", "Different animal"]; return `<div class="match ${r.rival ? "three" : ""}"><figure><div class="pic">${img(r.match || p.listing[0], "on file")}</div><figcaption>${esc(p.name)}, on file</figcaption></figure><figure><div class="pic">${img(r.photo, "photo sent")}</div><figcaption>Photo sent${S.origin(r.how) ? `. ${S.origin(r.how)}` : ""}</figcaption></figure>${r.rival ? `<figure><div class="pic">${img(r.rival.photo, `${r.rival.name} on file`)}</div><figcaption>${esc(r.rival.name)}, same rescuer</figcaption></figure>` : ""}<p style="grid-column:1/-1"><b>${r.asked ? `Is this ${esc(p.name)}?` : old ? `Is this a new photo of ${esc(p.name)}?` : r.sure ? `Is the code ${r.code} on this photo?` : `Is this ${esc(p.name)}?`}</b> ${r.asked ? `The check refused this photo, and ${esc(p.rescuer)} asked for a person. Animals grow and change.` : r.scene ? "It seems to show the same moment as the photo on file." : r.old ? `The file says it was taken on ${day(r.old)}.` : r.rival ? `It looks more like ${esc(r.rival.name)}.` : r.sure ? "The animal matches, but a file can be old." : "The likeness is unclear."}${r.code && (old || !r.sure) ? ` It comes from a file, so it must also show the code ${r.code}.` : ""}</p><div class="row" style="grid-column:1/-1"><button class="btn" data-ok="${r.id}">${yes}</button><button class="btn second" data-no="${r.id}">${no}</button></div></div>`; }).join("")}</div></section>` : ""}
    <section class="stack"><h2>Everything so far</h2>${S.state.events.length ? `<ol class="record">${S.state.events.map(e => `<li><time datetime="${new Date(e.at).toISOString()}">${new Date(e.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</time><span>${esc(e.text)}</span><span class="amt ${kind[e.kind]}">${e.amount ? rm(e.amount) : ""}</span></li>`).join("")}</ol>` : `<div class="empty"><p>Nothing here yet. Sponsor an animal to write the first line.</p><a class="btn" href="#/animals">Choose an animal</a></div>`}</section>`;
    main.querySelectorAll("[data-ok],[data-no]").forEach(b => b.onclick = () => { S.decide(b.dataset.ok || b.dataset.no, !!b.dataset.ok); views.record(); toast(b.dataset.ok ? "Confirmed. The money was sent." : "Rejected. The money stays locked."); });
  },

  how() {
    main.innerHTML = `<article class="prose"><h1>How it works</h1><p>A sponsor pays once. The gift is split into four parts, one for each monthly photo.</p>
    <h2>What the check asks</h2><ol><li><b>Was this photo sent before?</b> It is compared with every photo already sent, mirrored copies included.</li><li><b>Is there a cat or a dog?</b> The background is then removed, so the check compares the animal and not the room.</li><li><b>Is it the same animal?</b> The animal is compared with the photos on file. A clear mismatch keeps the money locked.</li><li><b>Is it a new photo?</b> A photo of the same moment as one on file is an old one, even if it was cropped, flipped or retouched. A person compares the two.</li><li><b>Does it look more like another animal of the same rescuer?</b> If so, a person decides.</li></ol><p>Only a photo that passes all five, and that was taken with the camera of this site, moves money by itself. In every other case a person decides, or the money stays locked. The sample photos of this demo count as taken with the camera.</p><p>The check can be wrong, for example about a puppy that has grown. After a refusal, the rescuer can ask a person to compare the photos.</p>
    <section id="rates" class="stack" hidden></section>
    <h2>What it cannot do alone</h2><ul><li><b>Date an old photo it has never seen.</b> So a file never moves money by itself: the rescuer writes the code of the day on paper next to the animal, and a person must find it on the photo. With the camera of this site, one trick remains: photographing a printed photo that is not on file.</li><li><b>Separate two animals that look identical</b>, such as kittens from one litter. The last question catches part of them, when the other animal is listed here too.</li><li><b>Promise that a puppy is still recognised after months.</b> Each accepted photo joins the file, so the next one is compared with last month's, not only with the first. We could not measure this: the photos we learned from carry no date.</li><li><b>Protect itself from a visitor.</b> In this demo the check runs in your browser. A real service would run it on a server before sending money. That version is in our code, and gives the same answers. It would also need a phone app, or the code on every photo, because a web page cannot prove that a photo came from its camera.</li></ul>
    <h2>Where the money goes</h2><ul><li>Bank fees are ${rm(S.FEE.payIn)} for your payment and ${rm(S.FEE.transfer)} for each transfer to the rescuer, tax included (Billplz price list, December 2026). The demo counts four transfers for every gift. When several people sponsor one animal, a single transfer can carry all their parts, so the real fee would be lower.</li><li>Still Me keeps nothing.</li><li>A gift pays one part per month at most. The demo has a button to go to the next month.</li><li>If no accepted photo arrives within ${S.REFUND_DAYS} days, the locked part goes back to the sponsor, with the fees of the transfers that did not happen.</li><li>Each animal can receive ${S.MAX_TRIES} photo checks a day, so nobody can keep trying until one passes.</li></ul>
    <h2>Credits</h2><p>Photos: PetFinder.my Adoption Prediction dataset, shown for this demonstration only. Names, rescuers, needs and payments are invented. Image model: DINOv2 (Apache 2.0), trained further on the competition photos, and on Open Images V7 to find the animal (outlines CC BY 4.0, photos CC BY 2.0).</p></article>`;
    rates().catch(() => {});
  },
  missing() { main.innerHTML = `<div class="empty"><h2>This animal is not listed</h2><a class="btn" href="#/animals">See all animals</a></div>`; },
};

/** The measured rates come with the model, so the page always describes the model that is installed. */
async function rates() {
  const m = (await (await fetch("models/config.json")).json()).measured, box = $("#rates"); if (!m || !box) return; const pc = v => `${v && v < .0995 ? (100 * v).toFixed(1) : Math.round(100 * v)}%`; // as in the write-up: one decimal below 10%
  const row = (name, r) => r?.photos ? `<tr><th scope="row">${name}</th><td>${pc(r.accepted)}</td><td>${pc(r["to a person"])}</td><td>${pc(r.refused)}</td></tr>` : "";
  box.innerHTML = `<h2>How often it is right</h2><p>Measured on ${m.rescuers} rescuers the check had never seen. The false photos were chosen to be hard: another animal of the same rescuer, in the most similar place.</p><div class="scroll"><table><thead><tr><th scope="col">Photo sent</th><th scope="col">Accepted</th><th scope="col">A person decides</th><th scope="col">Refused</th></tr></thead><tbody>${row("The same animal", m.same)}${row("Another animal of the rescuer", m.other)}${row("One with the same colours", m.lookAlike)}${row("Another animal, not listed here", m.otherNotListed)}</tbody></table></div><p>A photo already on file, then flipped, cropped, relit and saved again, is spotted ${pc(m.old)} of the time.</p>`; box.hidden = false;
}

async function shrink(file) {
  const i = await decode(file), c = document.createElement("canvas"); c.width = i.w; c.height = i.h;      // the size the check reads: at most 448 pixels
  const px = new ImageData(i.w, i.h); for (let n = 0; n < i.w * i.h; n++) { px.data.set(i.d.subarray(n * 3, n * 3 + 3), n * 4); px.data[n * 4 + 3] = 255; }
  c.getContext("2d").putImageData(px, 0, 0); return new Promise(done => c.toBlob(done, "image/jpeg", .92));
}

let busy = false, refused = null; // refused: the last photo refused. It is kept while the rescuer can still ask a person to look at it
const tidy = () => { const used = S.usedPhotos(); for (const id of kept()) if (id !== refused && !used.includes(id)) drop(id); };
const TEXT = {
  accepted: (p, a, r) => ["Same animal", a ? `${rm(a)} sent to ${esc(p.rescuer)}.` : S.opens(p.id) ? `This month's part is already done. The next one opens on ${day(S.opens(p.id))}. ${monthButton}` : `No sponsor is waiting yet, so no money moves.${r.code ? ` With a sponsor, a person would also ${r.old ? `look at this file, which says it was taken on ${day(r.old)}` : "look for today's code on this file"}.` : ""}`],
  review: (p, a, r) => [r.scene || r.old && r.sure ? "Maybe an old photo" : r.sure ? "Same animal, one more step" : "Not sure", `${r.scene ? "It shows the same moment as a photo on file. " : r.old ? `${r.sure ? "The animal matches, but" : "The likeness is unclear, and"} this file says it was taken on ${day(r.old)}. ` : r.rival ? `It looks more like ${esc(r.rival.name)}, another animal of the same rescuer. ` : r.sure ? `A file can be old, so a person looks for today's code on it: <b>${r.code}</b>. ` : ""}${a ? `${rm(a)} on hold. <a href="#/record">A person decides</a>.` : "A person would compare the photos."}`],
  different: (p, a) => ["This looks like another animal", a ? `${rm(a)} stays locked. Send a new photo of ${esc(p.name)}.` : `The money would stay locked.`],
  reused: (p, a) => ["This photo was already used", a ? `${rm(a)} stays locked. Take a new photo today.` : `The money would stay locked.`],
  no_animal: p => ["No cat or dog found", `Take the photo closer to ${esc(p.name)}, in good light. This does not count as a try.`],
};
async function run(p, sent, how) {
  if (busy) return; const box = $("#match"), v = $(".verdict", box);
  if (S.triesLeft(p.id) <= 0) { v.className = "verdict review"; v.innerHTML = `<strong>No tries left today</strong><p>${esc(p.name)} can receive ${S.MAX_TRIES} checks a day, so nobody can keep trying until one passes. ${skipButton(1, "tomorrow")}</p>`; return; }
  busy = true; refused = null; main.querySelectorAll("[data-photo]").forEach(b => b.disabled = true); const pic = box.querySelectorAll(".pic")[1]; pic.className = "pic"; v.className = "verdict";
  const say = (t, extra = "") => v.innerHTML = `<strong>${t}</strong>${extra}`; say("Checking"); let photo = sent;
  if (box.getBoundingClientRect().bottom > innerHeight || box.getBoundingClientRect().top < 0) box.scrollIntoView({ behavior: "smooth", block: "center" });
  try {
    if (typeof sent !== "string") photo = await keep(await shrink(sent)); pic.innerHTML = img(photo, "Photo sent");
    let r = await verifyPhoto(sent, { listing: p.listing, recent: S.accepted(p.id), used: S.usedPhotos(), others: S.neighbours(p.id) }, (step, x) => { if (step === "load") { if (x < 1) say("Getting the photo check ready", `<p>First time only: ${Math.round(x * 100)}%</p><progress max="1" value="${x}"></progress>`); } else say({ reused: "Has this photo been used before?", animal: "Looking for a cat or dog", same: `Is it ${esc(p.name)}?`, moment: "Is it a new photo, or an old one?", others: "Is it another animal of the same rescuer?" }[step]); });
    if (!$("#match")) return; const why = S.doubt(p.id, how); if (why && /accepted|review/.test(r.result)) r = { ...r, ...why, ...(S.waiting(p.id) ? { sure: r.result === "accepted", result: "review" } : {}) }; // without money at stake, the visitor simply sees what the check answers
    const paid = S.settle(p.id, r, photo, how), [t, d] = TEXT[r.result](p, paid, r);
    if (r.match) box.querySelector(".pic").innerHTML = img(r.match, `${p.name} on file`);
    v.className = `verdict ${r.result}`; say(t, `<p>${d}</p>`); v.dataset.score = r.score ?? "";
    if (r.result === "accepted" && paid) v.insertAdjacentHTML("beforeend", `<p><a href="#/animal/${p.id}">See ${esc(p.name)}'s photo strip</a></p>`);
    if (r.result === "different" && paid) {
      refused = photo; v.insertAdjacentHTML("beforeend", `<p>Is it really ${esc(p.name)}? <button type="button" class="link">Ask a person to compare</button></p>`);
      $("button", v).onclick = () => { const held = S.appeal(p.id, photo, r, how); refused = null; v.className = "verdict review"; say("A person will compare", `<p>${rm(held)} on hold. <a href="#/record">A person decides</a>.</p>`); };
    }
  } catch (e) { console.error(e); v.className = "verdict review"; say("The check could not run", `<p>Check your connection, then send the photo again. It needs a recent browser.</p>`); }
  finally { tidy(); busy = false; main.querySelectorAll("[data-photo]").forEach(b => b.disabled = false); }
}

function route() {
  if (!busy) { refused = null; tidy(); }
  const [, name = "", id] = location.hash.split("/"); (views[name] || views[""])(id); scrollTo(0, 0);
  document.querySelectorAll(".top nav a").forEach(a => a.getAttribute("href") === `#/${name === "animal" ? "animals" : name}` ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
}
main.addEventListener("click", e => {
  const b = e.target.closest("[data-skip]"); if (!b) return;
  const back = Object.values(S.skip(+b.dataset.skip)).reduce((a, b) => a + b, 0), y = scrollY; route(); scrollTo(0, y);
  toast(back ? `No photo for ${S.REFUND_DAYS} days: ${rm(back)} returned to sponsors (simulated).` : `It is now ${day(S.now())} in the demo.`);
});
$("#reset").onclick = () => { S.reset(); clear(); toast("The demo was reset."); route(); };
await Promise.all([S.init(), start()]); route(); addEventListener("hashchange", () => { route(); main.focus({ preventScroll: true }); });
// The check needs 29 MB, once. On a computer, or on Wi-Fi, it comes while the visitor reads the first page. Elsewhere it waits until someone opens the photo page.
const net = navigator.connection; if (!net?.saveData && (net?.type === "wifi" || matchMedia("(pointer: fine)").matches)) setTimeout(() => prepare().catch(() => {}), 1500);
