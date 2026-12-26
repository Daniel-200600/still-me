# Still Me: no new photo, no payout

Sponsor a rescue animal once. Each part of the gift is sent only when a new photo shows **the same animal**.

Built for the [PetFinder.my – AI Fur Good](https://www.kaggle.com/competitions/petfinder-ai-fur-good) hackathon.

- **Live demo:** https://still-me.pages.dev
- **Video:** https://youtu.be/Ab9Y69ZBm7E
- **Notebook:** https://www.kaggle.com/code/danieltchomtchi/still-me-same-animal-new-photo

## What it does

1. A sponsor pays once. The gift is split into four parts, one for each monthly photo. All four start locked.
2. The rescuer sends a new photo, once a month, and the check answers one of three things:
   - **same animal:** the part is sent, and the sponsor gets the photo;
   - **not sure:** a person compares the photos and decides;
   - **another animal, or a photo already used:** the money stays locked. If the check is wrong about the animal, the rescuer can ask a person to compare the photos.
3. If no accepted photo arrives for 45 days, the locked money goes back to the sponsor.

The check runs in the visitor's browser. No photo leaves their device: the browser is told to refuse every connection to other sites, except to load the engine and the fonts. And there is no AI server to pay for. `server/check.py` is the same check for a server.

**Simulated:** payments, transfers, refunds, names, needs and amounts. **Real:** the photo check and the accounting.

## The photo check

It asks five questions, in this order:

1. **Was this photo sent before?** Mirrored copies count too. If so, it is refused.
2. **Is there a cat or a dog?** The background is then removed, so the check compares the animal and not the room.
3. **Is it the same animal** as on the photos on file?
4. **Is it a new photo?** If many small details fall in the same places as on a photo on file, both show the same moment, even after a crop, a flip or a filter. A person compares the two.
5. **Does it look more like another animal of the same rescuer?** If so, a person decides.

Only a photo taken with the site's camera can move money by itself. A file can be old, so the rescuer writes the code of the day on paper next to the animal, and a person must find it on the photo.

One small model, DINOv2-small, finds the animal and describes it. We trained its last layers on 7,404 animals from the competition dataset.

## Does it work?

Tested once, on 205 rescuers kept out of training, with 817 real photos and 2,658 false ones. Every false photo is the hard case: another animal of the same species, from the same rescuer. We drew 220 rescuers; the others had no two comparable animals left after cleaning.

| Method | AUC | Real photos accepted | False photos accepted |
|---|---|---|---|
| Background only | 0.39 | 2.7% | 5.5% |
| Colour only | 0.78 | 39% | 5.6% |
| DINOv2, not trained | 0.93 | 67% | 4.6% |
| **Still Me** | **0.96** | **88%** | **2.7%** |

What happens to each kind of photo:

| Photo sent | Accepted | A person decides | Refused |
|---|---|---|---|
| The same animal | 88% | 7.3% | 5.1% |
| Another animal of the rescuer | 2.7% | 12% | 85% |
| One with the same listed colours | 9.2% | 28% | 63% |
| Another animal, not listed on the site | 7.5% | 7.1% | 85% |

A photo already on file, then flipped, cropped, relit and saved again, is caught 99% of the time.

The scores above come from the server version, with the files of the site. A browser rounds the model's calculations differently: on 46 checks with the photos of the demo, the likeness moved by 0.02 on average and 0.05 at most, in both directions. 45 answers were the same; one refusal became "a person decides".

**Known limits**
- Look-alikes, such as kittens of one litter, above all when the other animal is not listed on the site (20% accepted).
- A photo of a printed photo. Taken with the site's camera, it is caught only when the printed photo is already on file.
- Growth. The dataset has no dates, so we could not measure how the check works on a puppy or kitten after months. A pilot must measure this first.
- Anyone can change what runs in their own browser. A real service must repeat the check on a server before it sends money. It also needs a phone app, or the daily code on every photo, because a web page cannot prove that a photo came from its camera.
- The daily code of the demo is computed from the date, so it can be known in advance. A real service must draw it at random on its server.

## Run it on your computer

You need Python 3 and a recent browser. The first check downloads about 29 MB, once.

```
python tools/serve.py
```

Then open http://localhost:8000.

**The animals' photos are missing from this repository**, because the competition terms do not allow us to hand out the dataset. Without them you can still use "Test it with your own pet". To get them, join the competition, download the PetFinder.my Adoption Prediction data, then run:

```
pip install pillow
python tools/get_photos.py <folder that holds train_images>
```

## Train it again on new data

You do not need a paid machine or a private tool: the notebook uses PyTorch and public models, and runs in about 2 hours on Kaggle's free GPU.

1. Run `notebook/still-me-same-animal.ipynb` on Kaggle with the competition data attached. It teaches the model to find the animal, trains its last layers, chooses the limits and tests the result. To use fresh data, keep the same columns: `PetID`, `RescuerID`, `Type`, `Name`, `Age`, `Breed1`, `Color1`, `Color2`, `Quantity`, `PhotoAmt`.
2. Download its output folder `site_model`, and put `results.json` in it if it is not there.
3. Install the model in the site, then run the tests:

```
python tools/install_model.py site_model
```

The script refuses a model trained on the small sample, and warns you if the model does not meet the rule written in the notebook.

## Tests

```
node tests/money.mjs
python tests/check.py
python tests/resize.py
```

- **money:** gifts, fees, monthly parts, refusals and refunds always add up, to the sen.
- **check:** outside the model itself, the browser and the server take the same steps and get the same numbers.
- **resize:** the browser resizes pictures as Pillow does in the notebook.

They need Node 20 or later, numpy and Pillow.

## What is where

| Folder | Content |
|---|---|
| `site/` | The whole demo: static files, no build step, no framework |
| `site/verify.js` | The photo check, in the browser |
| `site/store.js` | The money rules |
| `site/models/` | The model, its two trained layers and the limits |
| `server/check.py` | The same photo check, for a server |
| `notebook/` | Training and testing, from start to finish |
| `costs/` | Costs and money raised per 1,000 visitors, with sources |
| `tools/` | Showing the site, installing a new model, getting the photos |
| `tests/` | The tests above |

To put the demo online, send the `site/` folder to any static host. The largest file is 23 MB. The host should send the headers written in `site/_headers`, a file that Cloudflare Pages reads by itself. They let the browser use several cores, and they refuse every connection to other sites, except to load the engine and the fonts. Without them the check still works, but more slowly.

## Credits and licences

Photos and listings: PetFinder.my Adoption Prediction dataset. Our code is under the [MIT licence](LICENSE), our texts under CC BY 4.0. Models, photos used for training, fonts and other work: see [THIRD_PARTY.md](THIRD_PARTY.md).
