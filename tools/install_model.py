"""Puts a model trained by the notebook into the site.

    python tools/install_model.py <folder with the notebook's output files>

The folder must hold config.json, results.json and the three model files. The limits are copied as they are: they were chosen on the tuning rescuers, never by hand.
With onnxruntime installed, the sample photos are also described in advance, so the site gives its first answer sooner. Without it, the site describes them when it needs them."""
import base64, hashlib, json, pathlib, shutil, sys

src = pathlib.Path(sys.argv[1]); root = pathlib.Path(__file__).resolve().parent.parent; site = root / "site"; models = site / "models"
config, results = json.loads((src / "config.json").read_text()), json.loads((src / "results.json").read_text()); files = [config["model"], config["finder"]["file"], config["head"]["file"]]
if results["quick"]: sys.exit("This model comes from a QUICK run on a small sample. Run the notebook with QUICK = False first.")
if not results["rule_met"]: print("WARNING: this model did not meet the rule written in the notebook.")
assert -1 < config["review"] <= config["accept"] < 1, "the limits do not make sense"
for part in ("finder", "head"):
    p = config[part]; numbers = p["out"] * p["in"] + p["out"] * p["bias"] + (p["hidden"] * p["in"] + p["hidden"] + p["out"] * p["hidden"]) * p["mlp"]
    assert (src / p["file"]).stat().st_size == 4 * numbers, f"{p['file']} does not have the expected size"
assert hashlib.sha256(b"".join((src / f).read_bytes() for f in files)).hexdigest()[:12] == config["version"], "these files do not belong together"

models.mkdir(parents=True, exist_ok=True)
for f in files: shutil.copyfile(src / f, models / f)
for key, line in {"same": "real photos", "other": "false photos", "otherNotListed": "false, other animal not listed on the site", "lookAlike": "look-alikes (same listed colours)"}.items():
    if key in config.get("measured", {}): assert abs(config["measured"][key]["accepted"] - results["lines"][line]["accepted"]) < 1e-4; config["measured"][key] = results["lines"][line]   # exact figures: rounding a rounded figure moves it
config["totalBytes"] = sum((models / f).stat().st_size for f in files); (models / "config.json").write_text(json.dumps(config, indent=1) + "\n"); (models / "samples.json").unlink(missing_ok=True); print(json.dumps(config, indent=1))

try: import onnxruntime
except ImportError: sys.exit("Installed. The sample photos were not described in advance, because onnxruntime is missing.")
sys.path.insert(0, str(root / "server")); import check
photos = [u for p in json.loads((site / "data/pets.json").read_text()) for u in p["listing"] if (site / u).exists()]; judge = check.Check(models, threads=4); known = {}
for u in photos:
    seen = judge.study(check.load(site / u)); known[u] = {"print": "".join(str(int(b)) for b in seen["print"]), "vector": None if seen["vector"] is None else base64.b64encode(seen["vector"].astype("<f4").tobytes()).decode()}
(models / "samples.json").write_text(json.dumps({"version": config["version"], "photos": known}) + "\n"); print(f"Installed. {len(known)} sample photos described in advance.")
