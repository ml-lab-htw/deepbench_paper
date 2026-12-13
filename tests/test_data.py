"""Checks that the page data and text agree with the paper.

    PAPER_DIR=<Overleaf Deepbench_IVC> python -m pytest -q -p no:cacheprovider tests
"""

import json
import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAPER = Path(os.path.expanduser(os.environ["PAPER_DIR"]))
CURVES = json.loads((ROOT / "data" / "curves.json").read_text())
PAPER_DATA = json.loads((ROOT / "data" / "paper.json").read_text())
SELECTION = json.loads((ROOT / "data" / "selection.json").read_text())
HTML = (ROOT / "index.html").read_text()
BASE = "CLIP (ViT-L/14)"


def test_curves_reproduce_main_table():
    """Clean accuracy and mCE recomputed from the curves match the paper's main table to 2 decimals."""
    for dom in CURVES["domains"]:
        for model in CURVES["models"]:
            clean, ratios = [], []
            for c in dom["corruptions"]:
                m, b = c["models"][model]["acc"], c["models"][BASE]["acc"]
                clean += [a for v, a in zip(c["values"], m) if v == 0]
                ratios.append(sum(1 - a for a in m) / sum(1 - a for a in b))
            pub = PAPER_DATA["main"][model][dom["name"]]
            assert abs(sum(clean) / len(clean) - pub["acc"]["v"]) <= 0.005 + 1e-9, (dom["name"], model)
            assert abs(sum(ratios) / len(ratios) - pub["mce"]["v"]) <= 0.005 + 1e-9, (dom["name"], model)


def test_pooled_correlation_matches_paper():
    assert round(CURVES["pooled_r"], 2) == -0.90
    assert "pooled Pearson" in (ROOT / "assets" / "js" / "app.js").read_text()


def test_every_corruption_image_exists():
    for dom in CURVES["domains"]:
        for c in dom["corruptions"]:
            for i in range(len(c["values"])):
                assert (ROOT / "assets" / "corruptions" / dom["key"] / f"{c['key']}_{i}.jpg").exists()


def test_gpt4o_majority_vote_has_no_violation():
    """GPT-4o has zero rule violations in the paper; the selection counts must agree."""
    white = {"Brightness": "*", "Contrast": "*", "GaussianNoise": "*", "CloudGenerator": ["Satellite"],
             "ImageFlipHorizontal": ["People", "Satellite", "Handheld"], "MotionBlur": ["Driving", "Satellite", "People"],
             "PerspectiveTransform": ["Medical", "People", "Handheld"], "Rain": ["Driving"], "Shadow": ["Driving"]}
    black = {"CloudGenerator": ["Medical", "Manufacturing", "People"], "ImageFlipVertical": ["Driving", "People"],
             "Rain": ["Medical", "Manufacturing"]}
    for dom, counts in SELECTION["counts"].items():
        runs = SELECTION["runs"][dom]
        for c, n in counts.items():
            if white.get(c) == "*" or dom in white.get(c, []):
                assert n > runs / 2, (dom, c)
            if dom in black.get(c, []):
                assert n <= runs / 2, (dom, c)
    assert next(v["total"] for v in PAPER_DATA["violations"] if v["llm"] == "gpt-4o") == 0


def test_numbers_quoted_in_page_text_are_in_the_tables():
    sat = {r["model"]: r for r in PAPER_DATA["specialists_satellite"]}
    assert sat["CLIP-RSICD"]["rce"] == 22.15 and "22.15" in HTML
    assert (sat["CLIP (baseline)"]["ce"], sat["CLIP-RSICD"]["ce"]) == (0.33, 0.36)
    assert "from 0.33\nto 0.36" in HTML or "from 0.33 to 0.36" in HTML
    assert [s["rho"] for s in PAPER_DATA["llm_sensitivity"]].count(1.0) == 5
    arch = PAPER_DATA["architecture"]
    assert all(arch["ViT-L/14-336"][d]["mce"] < 1 for d in arch["ViT-L/14-336"])
    assert PAPER_DATA["lfp_family"][-1]["n"] == 120 and "<b>120</b>" in HTML
    drops = [r["drop"]["v"] for r in PAPER_DATA["codan"]]
    assert round(min(drops), 2) == -0.03 and round(max(drops), 2) == 0.03


def _plain(s):
    s = re.sub(r"<[^>]+>", "", s)
    s = s.replace("—", "-").replace("–", "-")
    return " ".join(s.split())


def test_abstract_matches_paper():
    tex = re.sub(r"(?<!\\)%.*", "", (PAPER / "sections_abstract.tex").read_text())
    for macro, name in [("deepbench", "DeepBench"), ("clip", "CLIP"), ("siglip", "SigLIP"),
                        ("alignmodel", "ALIGN"), ("llava", "LLaVA"), ("gemma", "Gemma 3")]:
        tex = re.sub(r"\\" + macro + r"(\{\})?", name, tex)
    tex = re.sub(r"\\rev\{", "", tex)
    tex = re.sub(r"\\url\{([^}]*)\}", r"\1", tex).replace("}", "")
    # the page drops the closing code-release sentence; the Code button links the repository
    paper = _plain(tex).replace(" We release our framework as open-source software on https://github.com/ml-lab-htw/deepbench.", "")
    page = _plain(re.search(r'<section id="abstract".*?<p>(.*?)</p>', HTML, re.S).group(1))
    assert page == paper
