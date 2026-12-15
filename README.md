# DeepBench project page

Project page for *Domain-Specific Robustness Evaluation of Vision-Language Models*
(Koddenbrock, Hoffmann, Brodmann, Rodner; under review). Preprint: https://arxiv.org/abs/2612.20727.
The page is live at https://ml-lab-htw.github.io/deepbench_paper/. The framework itself is at
https://github.com/ml-lab-htw/deepbench.

The page is static (HTML, CSS, one script using d3 from cdnjs). GitHub Pages serves the
repository root of `main`.

## Layout

| Path | Content |
|---|---|
| `index.html` | the page |
| `assets/css/style.css`, `assets/js/app.js` | style and all charts and tables |
| `data/curves.json` | accuracy and label-flip probability of the five foundation VLMs per domain, corruption and severity |
| `data/paper.json` | the paper's result tables, parsed from its LaTeX sources |
| `data/selection.json` | GPT-4o corruption selections, 10 runs per domain |
| `assets/corruptions/` | each domain's example image at every severity of the main experiment |
| `assets/img/domains/` | four example images per domain |
| `tools/` | the build scripts below |
| `tests/test_data.py` | checks the data and text against the paper |

## Rebuild after a paper change

```bash
DB=~/Repository/deepbench
PAPER=~/Library/CloudStorage/OneDrive-Personal/HTW/Overleaf/Deepbench_IVC

# curves from the raw runs, tables from the paper's .tex files, GPT-4o selections
PAPER_DIR=$PAPER $DB/.venv/bin/python tools/build_data.py

# corruption images, rendered with DeepBench's own corruption functions
PYTHONPATH=$DB/src $DB/.venv/bin/python tools/build_corruptions.py

# checks: curves reproduce the main table, pooled r, abstract identical to the paper
PAPER_DIR=$PAPER python -m pytest -q -p no:cacheprovider tests
```

`build_data.py` reads the raw runs from `deepbench/paper/CVIU_raw/experiment_main` and the
selections from `deepbench/paper/augmentation_selection`. Preview locally with
`python3 -m http.server` in the repository root.
