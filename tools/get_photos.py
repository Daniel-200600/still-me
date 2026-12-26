"""Copies the demo's photos from the PetFinder.my dataset into site/photos, and makes the altered copies that the demo offers as a trick.

    python tools/get_photos.py <folder that holds train_images>

The photos are not in this repository because the competition terms do not allow us to hand them out.
Join the competition on Kaggle, accept its rules, then download the PetFinder.my Adoption Prediction data. Needs Pillow."""
import json, pathlib, sys
from PIL import Image, ImageEnhance, ImageOps

here = pathlib.Path(__file__).resolve().parent; site = here.parent / "site"; target = site / "photos"; images = pathlib.Path(sys.argv[1])
images = images if images.name == "train_images" else images / "train_images"; target.mkdir(exist_ok=True)
names = json.loads((here / "photos.json").read_text())
missing = [f for f in names.values() if not (images / f).exists()]
if missing: sys.exit(f"{len(missing)} photos were not found in {images}, for example {missing[0]}")
for name, source in names.items():
    photo = ImageOps.exif_transpose(Image.open(images / source)).convert("RGB"); photo.thumbnail((448, 448)); photo.save(target / name, quality=88)   # small, and without metadata
pets = json.loads((site / "data/pets.json").read_text(encoding="utf-8"))
for pet in pets:                                                                  # an old photo, cropped, flipped and brighter
    photo = Image.open(site / pet["listing"][0]); w, h = photo.size; photo = ImageOps.mirror(photo.crop((round(w * .07), round(h * .05), round(w * .90), round(h * .93))))
    ImageEnhance.Color(ImageEnhance.Brightness(photo).enhance(1.18)).enhance(1.12).save(site / pet["edited"], quality=88, optimize=True)
print(f"{len(names)} photos copied and {len(pets)} altered copies made in {target}")
