# Costs and money raised per 1,000 visitors

| | Low | Central | High |
|---|---|---|---|
| Visitors who give | 0.5% | 1.0% | 1.6% |
| Gift | RM 40 | RM 40 | RM 80 |
| Raised | RM 200.00 | RM 400.00 | RM 1280.00 |
| Bank fees, no sharing | RM 33.75 | RM 67.50 | RM 108.00 |
| Bank fees, 5 sponsors per animal | RM 12.15 | RM 24.30 | RM 38.88 |
| Hosting | RM 0 | RM 0 | RM 0 |
| Photo check (runs in the visitor's browser) | RM 0 | RM 0 | RM 0 |
| **Reaches the animals, no sharing** | **RM 166.25** (83%) | **RM 332.50** (83%) | **RM 1172.00** (92%) |
| Reaches the animals, 5 sponsors per animal | RM 187.85 (94%) | RM 375.70 (94%) | RM 1241.12 (97%) |
| Volunteer time over 4 months, no sharing | 6 min | 12 min | 19 min |

## What does proof cost?

A plain gift has one bank fee (RM 1.35). Proof adds 4 transfers. Extra donors needed for the animals to receive the same total:

| Gift | 1 sponsor per animal | 5 sponsors per animal |
|---|---|---|
| RM 40 | +16.2% | +2.9% |
| RM 80 | +7.4% | +1.4% |
| RM 160 | +3.5% | +0.7% |

## If hosting were not free

All 1,000 visitors run a check: 31 GB sent (27 MB of models, 3 MB of runtime, 1.4 MB of photos each). At an assumed USD 0.10 per GB: USD 3.08, about RM 14 at an assumed RM 4.5 per USD.

A real service must also repeat each check on a server before paying, because a visitor can change what runs in their browser. 1,000 checks at an assumed 5 s of one core and USD 0.10 per hour: USD 0.14.

Both together: **about RM 14** in total for 1,000 users in a month.

## Same service on Stripe Connect, one RM 80 gift, one animal per rescuer

RM 33.60 in fees with 'you handle pricing' (3% + RM 1 in; RM 6 per active account per month, RM 1.50 + 0.25% per payout), against RM 6.75 here.

## Sources and assumptions

- Bank fees: [Billplz price list](https://main.billplz.com/pricing), Basic plan, read 24 December 2026. The 8% tax comes from a search summary of a Billplz support page that we could not open: to confirm.
- Stripe: [Malaysia prices](https://stripe.com/en-my/pricing) and [Connect prices](https://stripe.com/en-my/connect/pricing), read 24 December 2026.
- Hosting: [Cloudflare Pages](https://developers.cloudflare.com/pages/functions/pricing/), static requests are free and unlimited.
- Visitors who give: 1.0% is the average in [M+R Benchmarks 2019](https://2019.mrbenchmarks.com/numbers.html), for the nonprofits that took part. A new site should expect less. 1.6% is the 2025 figure as reported by secondary sources, not checked in the report. 0.5% is our own cautious guess.
- Gift sizes are assumptions. We found no published average for Malaysia.
- Volunteer time assumes that every photo is a file: 10 s to find the daily code on it, and 60 s more for each real photo that the check does not accept.
- We found no study showing that photo updates make donors stay. This has to be tested, for example by giving half of new sponsors a plain gift page.
- The operator holds the locked money for up to four months. A real service needs a legal home for it.
