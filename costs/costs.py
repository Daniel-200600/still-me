"""Costs and money raised per 1,000 visitors. Run: python costs/costs.py. Writes costs/COSTS.md.
The share of photos that a person must compare comes from notebook/results.json when that file is there."""
import json, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
PAY_IN = TRANSFER = 1.25 * 1.08; PHOTOS = 4                      # Billplz Basic, 8% tax added
MODELS_MB = sum(p.stat().st_size for p in (ROOT / "site/models").iterdir()) / 1e6
RUNTIME_MB, PHOTOS_MB = 2.8, 1.4                                 # measured on the live demo; its photos are not in this repository
EGRESS_USD_GB, RM_USD = .10, 4.5                                 # assumptions, on the high side
LOOK_S, CODE_S = 60, 10                                          # assumed seconds: comparing photos, reading the daily code
f = ROOT / "notebook/results.json"; unclear = 1 - json.loads(f.read_text())["lines"]["real photos"]["accepted"] if f.exists() else None      # measured in the notebook: real photos that the check does not accept
fee = lambda sponsors=1: PAY_IN + PHOTOS * TRANSFER / sponsors
CHECK_S, CPU_USD_H = 5, .10                                    # assumed: seconds of one CPU core per check on a server, and its price, on the high side
gb = (MODELS_MB + RUNTIME_MB + PHOTOS_MB) * 1000 / 1000; paid = gb * EGRESS_USD_GB; cpu = 1000 * CHECK_S / 3600 * CPU_USD_H
L = ["# Costs and money raised per 1,000 visitors", "", "| | Low | Central | High |", "|---|---|---|---|"]; S = [(.005, 40), (.010, 40), (.016, 80)]
row = lambda n, g: L.append(f"| {n} | " + " | ".join(g(c, a) for c, a in S) + " |")
row("Visitors who give", lambda c, a: f"{c:.1%}"); row("Gift", lambda c, a: f"RM {a}"); row("Raised", lambda c, a: f"RM {1000 * c * a:.2f}")
row("Bank fees, no sharing", lambda c, a: f"RM {1000 * c * fee():.2f}"); row("Bank fees, 5 sponsors per animal", lambda c, a: f"RM {1000 * c * fee(5):.2f}")
row("Hosting", lambda c, a: "RM 0"); row("Photo check (runs in the visitor's browser)", lambda c, a: "RM 0")
row("**Reaches the animals, no sharing**", lambda c, a: f"**RM {1000 * c * (a - fee()):.2f}** ({(a - fee()) / a:.0%})"); row("Reaches the animals, 5 sponsors per animal", lambda c, a: f"RM {1000 * c * (a - fee(5)):.2f} ({(a - fee(5)) / a:.0%})")
row("Volunteer time over 4 months, no sharing", lambda c, a: f"{1000 * c * PHOTOS * (CODE_S + unclear * LOOK_S) / 60:.0f} min" if unclear is not None else "after the final test")
L += ["", "## What does proof cost?", "", f"A plain gift has one bank fee (RM {PAY_IN:.2f}). Proof adds {PHOTOS} transfers. Extra donors needed for the animals to receive the same total:", "", "| Gift | 1 sponsor per animal | 5 sponsors per animal |", "|---|---|---|"]
for a in (40, 80, 160): L.append(f"| RM {a} | +{(a - PAY_IN) / (a - fee()) - 1:.1%} | +{(a - PAY_IN) / (a - fee(5)) - 1:.1%} |")
L += ["", f"## If hosting were not free", "", f"All 1,000 visitors run a check: {gb:.0f} GB sent ({MODELS_MB:.0f} MB of models, {RUNTIME_MB:.0f} MB of runtime, {PHOTOS_MB:.1f} MB of photos each). At an assumed USD {EGRESS_USD_GB:.2f} per GB: USD {paid:.2f}, about RM {paid * RM_USD:.0f} at an assumed RM {RM_USD} per USD.",
 "", f"A real service must also repeat each check on a server before paying, because a visitor can change what runs in their browser. 1,000 checks at an assumed {CHECK_S} s of one core and USD {CPU_USD_H:.2f} per hour: USD {cpu:.2f}.", "", f"Both together: **about RM {(paid + cpu) * RM_USD:.0f}** in total for 1,000 users in a month.",
 "", "## Same service on Stripe Connect, one RM 80 gift, one animal per rescuer", "", f"RM {80 * .03 + 1 + PHOTOS * (6 + 1.5) + .0025 * 80:.2f} in fees with 'you handle pricing' (3% + RM 1 in; RM 6 per active account per month, RM 1.50 + 0.25% per payout), against RM {fee():.2f} here.",
 "", "## Sources and assumptions", "", "- Bank fees: [Billplz price list](https://main.billplz.com/pricing), Basic plan, read 24 December 2026. The 8% tax comes from a search summary of a Billplz support page that we could not open: to confirm.",
 "- Stripe: [Malaysia prices](https://stripe.com/en-my/pricing) and [Connect prices](https://stripe.com/en-my/connect/pricing), read 24 December 2026.", "- Hosting: [Cloudflare Pages](https://developers.cloudflare.com/pages/functions/pricing/), static requests are free and unlimited.",
 "- Visitors who give: 1.0% is the average in [M+R Benchmarks 2019](https://2019.mrbenchmarks.com/numbers.html), for the nonprofits that took part. A new site should expect less. 1.6% is the 2025 figure as reported by secondary sources, not checked in the report. 0.5% is our own cautious guess.",
 "- Gift sizes are assumptions. We found no published average for Malaysia.", f"- Volunteer time assumes that every photo is a file: {CODE_S} s to find the daily code on it, and {LOOK_S} s more for each real photo that the check does not accept.", "- We found no study showing that photo updates make donors stay. This has to be tested, for example by giving half of new sponsors a plain gift page.", "- The operator holds the locked money for up to four months. A real service needs a legal home for it."]
(ROOT / "costs/COSTS.md").write_text("\n".join(L) + "\n", encoding="utf-8", newline="\n"); print("\n".join(L[:34]))
