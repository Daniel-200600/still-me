# Third-party work

Our own code is under the [MIT licence](LICENSE). Our own texts are under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The items below keep their own terms.

| What | Where | Licence |
|---|---|---|
| [DINOv2-small](https://huggingface.co/facebook/dinov2-small) (Meta), changed by us | `site/models/model.onnx` | Apache 2.0 |
| [Open Images V7](https://storage.googleapis.com/openimages/web/index.html), outlines and labels by Google | used to train `site/models/finder.bin` | CC BY 4.0 |
| Open Images V7, 4,871 photos by their authors on Flickr | used to train and measure `site/models/finder.bin`, **not in this repository** | listed as CC BY 2.0; every author is named in `notebook/open_images_credits.csv` |
| [ONNX Runtime Web](https://onnxruntime.ai) | loaded from jsDelivr | MIT |
| [Gabarito](https://fonts.google.com/specimen/Gabarito) and [Atkinson Hyperlegible Next](https://fonts.google.com/specimen/Atkinson+Hyperlegible+Next) | loaded from Google Fonts | SIL Open Font License 1.1 |
| [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M), the synthetic voice of the video | video only | Apache 2.0 |
| [PetFinder.my Adoption Prediction](https://www.kaggle.com/c/petfinder-adoption-prediction) photos and listings | used to train `site/models/model.onnx` and `head.bin`, **not in this repository** | competition terms |

`site/models/finder.bin` and `site/models/head.bin` are ours. They hold numbers only: no photo and no listing.

**Changes made to DINOv2-small.** We trained its last four blocks again, on animals from the PetFinder.my dataset. We then exported it to ONNX. Its weights are stored on 8 bits. Its first three blocks calculate with full numbers, the other nine with 8-bit numbers. It gives two outputs: numbers for the whole picture, and numbers for each of its 256 squares.
