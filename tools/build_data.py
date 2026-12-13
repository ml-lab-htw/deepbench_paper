"""Build the page data from the paper's raw runs and LaTeX tables.

    DEEPBENCH=~/Repository/deepbench PAPER_DIR=<Overleaf Deepbench_IVC> \
        ~/Repository/deepbench/.venv/bin/python tools/build_data.py

Writes
  data/curves.json     accuracy and label-flip probability of the five foundation VLMs for every
                       domain, corruption and severity (experiment_main, the runs behind Section 4.2)
  data/paper.json      every result table the page shows, parsed from the paper's .tex files
  data/selection.json  GPT-4o corruption selection counts over 10 runs per domain (Fig. 3)
"""

import csv
import glob
import json
import os
import re

DEEPBENCH = os.path.expanduser(os.environ.get("DEEPBENCH", "~/Repository/deepbench"))
PAPER = os.path.expanduser(os.environ["PAPER_DIR"])
RAW = os.path.join(DEEPBENCH, "paper", "CVIU_raw", "experiment_main")
SEL = os.path.join(DEEPBENCH, "paper", "augmentation_selection", "augmentation_selection_gpt-4o.csv")
OUT = os.path.join(os.path.dirname(__file__), "..", "data")

DOMAINS = {  # run use_case -> name used in the paper
    "AutonomousDriving": "Driving",
    "Handheld": "Handheld",
    "ManufacturingQuality": "Manufacturing",
    "MedicalDiagnosis": "Medical",
    "PeopleRecognition": "People",
    "SatelliteImaging": "Satellite",
}
MODELS = {  # run model_name -> paper label (Table 2 order is alphabetical, the page uses this order)
    "openai/clip-vit-large-patch14": "CLIP (ViT-L/14)",
    "google/siglip-base-patch16-224": "SigLIP (B/16)",
    "kakaobrain/align-base": "ALIGN (B)",
    "llava-hf/llava-v1.6-mistral-7b-hf": "LLaVA-1.6 7B",
    "google/gemma-3-4b-it": "Gemma 3-4B",
}
CORRUPTION_TITLES = {  # titles of the paper's per-domain figures
    "ImageRotation": "Rotation",
    "PerspectiveTransformation": "PerspectiveTransform",
    "GridElasticDeformation": "GridElasticDeform",
}


def read_settings(path):
    with open(path) as f:
        return {row[0]: row[1] for row in csv.reader(f) if len(row) >= 2}


def build_curves():
    domains = {uc: {"name": name, "classes": None, "corruptions": {}} for uc, name in DOMAINS.items()}
    runs = sorted(glob.glob(os.path.join(RAW, "*", "score.csv")))
    for i, score_path in enumerate(runs, 1):
        settings = read_settings(os.path.join(os.path.dirname(score_path), "settings.csv"))
        uc, model = settings["use_case"], MODELS[settings["model_name"]]
        n_classes = sum(1 for k in settings if k.startswith("classes_"))
        dom = domains[uc]
        dom["classes"] = n_classes
        with open(score_path) as f:
            rows = list(csv.DictReader(f))
        for r in rows:
            assert r["UseCase"] == uc, score_path
            c = dom["corruptions"].setdefault(r["Augmentation"], {
                "title": CORRUPTION_TITLES.get(r["Augmentation"], r["Augmentation"]),
                "parameter": r["Parameter"], "values": [], "models": {}})
            v = float(r["Value"])
            v = int(v) if v.is_integer() else v
            if v not in c["values"]:
                c["values"].append(v)
            m = c["models"].setdefault(model, {})
            m[v] = (float(r["acc"]), float(r["flip"]))
        print(f"  run {i}/{len(runs)}: {DOMAINS[uc]} / {model}", flush=True)

    out = {"models": list(MODELS.values()), "domains": []}
    for uc, dom in domains.items():
        corrs = []
        for key in sorted(dom["corruptions"]):
            c = dom["corruptions"][key]
            values = sorted(c["values"])
            models = {}
            for model in MODELS.values():
                pts = c["models"][model]
                assert sorted(pts) == values, (uc, key, model)
                models[model] = {"acc": [round(pts[v][0], 4) for v in values],
                                 "lfp": [round(pts[v][1], 4) for v in values]}
            corrs.append({"key": key, "title": c["title"], "parameter": c["parameter"],
                          "values": values, "models": models})
        out["domains"].append({"key": uc, "name": dom["name"], "classes": dom["classes"],
                               "corruptions": corrs})
    return out


def summarize(curves):
    """Clean accuracy, mCE (baseline CLIP) and the pooled Acc-LFP Pearson r, as in paper/utils.py."""
    base = "CLIP (ViT-L/14)"
    summary, acc_all, lfp_all = {}, [], []
    for dom in curves["domains"]:
        res = {}
        for model in curves["models"]:
            clean, ratios = [], []
            for c in dom["corruptions"]:
                m, b = c["models"][model], c["models"][base]
                clean += [a for v, a in zip(c["values"], m["acc"]) if v == 0]
                ratios.append(sum(1 - a for a in m["acc"]) / sum(1 - a for a in b["acc"]))
                acc_all += m["acc"]
                lfp_all += m["lfp"]
            res[model] = {"acc": sum(clean) / len(clean), "mce": sum(ratios) / len(ratios)}
        summary[dom["name"]] = res
    n = len(acc_all)
    ma, ml = sum(acc_all) / n, sum(lfp_all) / n
    cov = sum((a - ma) * (b - ml) for a, b in zip(acc_all, lfp_all))
    va = sum((a - ma) ** 2 for a in acc_all)
    vl = sum((b - ml) ** 2 for b in lfp_all)
    return summary, cov / (va * vl) ** 0.5, n


# ---------------------------------------------------------------- LaTeX tables

def tex(name):
    with open(os.path.join(PAPER, name)) as f:
        return re.sub(r"(?<!\\)%.*", "", f.read())


NAMES = {  # paper table spellings -> the page's names (as in the paper's text and figures)
    "SigLip (B/16)": "SigLIP (B/16)", "LLAVA-1.6 7B": "LLaVA-1.6 7B", "GEMMA 3-4B": "Gemma 3-4B",
    "Manufact.": "Manufacturing",
}


def clean_cell(s):
    s = s.strip()
    if s.startswith("\\multicolumn"):  # keep the content: the last top-level brace group
        depth, i = 0, len(s) - 1
        for i in range(len(s) - 1, -1, -1):
            depth += {"}": 1, "{": -1}.get(s[i], 0)
            if depth == 0:
                break
        s = s[i + 1:-1]
    s = re.sub(r"\\textbf\{([^}]*)\}", r"\1", s)
    s = re.sub(r"\\mathbf\{([^}]*)\}", r"\1", s)
    s = re.sub(r"\\multicolumn\{\d+\}\{[^}]*\}\{(.*)\}$", r"\1", s)
    s = re.sub(r"\{\\scriptsize\s*\((\d+)\)\}", r"(\1)", s)
    s = s.replace("$\\pm$", "±").replace("$", "").replace("\\,", "").replace("\\ ", " ")
    s = re.sub(r"\\autoref\{[^}]*\}", "", s)
    s = re.sub(r"\\texttt\{([^}]*)\}", r"\1", s)
    s = s.replace("{", "").replace("}", "").replace("\\", "").replace(" ()", "")
    s = " ".join(s.split())
    return NAMES.get(s, s)


def tabular_rows(body):
    """Data rows of a tabular: lines with '&' ending in '\\\\', rules dropped."""
    body = body.split("\\begin{tabular}", 1)[1].split("\\end{tabular}", 1)[0]
    body = body.split("\\toprule", 1)[1] if "\\toprule" in body else body.split("\n", 1)[1]
    rows = []
    for line in re.split(r"\\\\", body):
        line = re.sub(r"\\(toprule|midrule|bottomrule|cmidrule\([a-z]*\)\{[^}]*\})", "", line).strip()
        if "&" in line:
            rows.append([clean_cell(c) for c in line.split("&")])
    return rows


def num(s):
    s = s.replace("−", "-").replace("+", "")
    return float(s) if s not in ("", "-") else None


def split_blocks(name):
    """Tables with two stacked blocks of three domains (Acc, mCE per domain)."""
    rows = tabular_rows(tex(name))
    out, domains = {}, None
    for r in rows:
        if r[0] == "" and len(r) == 4:
            domains = r[1:]
        elif r[0] in ("Model", "Dataset"):
            continue
        else:
            entry = out.setdefault(r[0], {})
            for j, d in enumerate(domains):
                entry[d] = {"acc": r[1 + 2 * j], "mce": r[2 + 2 * j]}
    return out


def parse_ci(cell):
    v, h = cell.split("±")
    return {"v": float(v), "h": float(h)}


def build_paper():
    p = {}
    main_ci = split_blocks("tables_IVC_experiment_main_ci.tex")
    p["main"] = {m: {d: {"acc": parse_ci(x["acc"]), "mce": parse_ci(x["mce"])} for d, x in ds.items()}
                 for m, ds in main_ci.items()}
    for key, name in [("architecture", "tables_CVIU_experiment_architecture_condensed.tex"),
                      ("pretraining", "tables_CVIU_experiment_pretraining_condensed.tex"),
                      ("adapt", "tables_IVC_experiment_adapt_compress.tex")]:
        p[key] = {m: {d: {"acc": num(x["acc"]), "mce": num(x["mce"])} for d, x in ds.items()}
                  for m, ds in split_blocks(name).items()}

    for key, name in [("specialists_medical", "tables_IVC_experiment_specialists_medical.tex"),
                      ("specialists_satellite", "tables_IVC_experiment_specialists_satellite.tex")]:
        rows = tabular_rows(tex(name))
        cols = ["acc", "ce", "mce", "rce", "mfr"]
        p[key] = [{"model": r[0], **{c: num(x) for c, x in zip(cols, r[1:])}} for r in rows[1:]]

    rows = tabular_rows(tex("tables_IVC_experiment_codan.tex"))
    codan = []
    for r in rows[1:]:
        vals = [re.match(r"([+-]?[\d.]+)\s*\((\d)\)", c).groups() for c in r[1:]]
        codan.append({"model": r[0], **{k: {"v": float(v), "rank": int(rk)} for k, (v, rk) in
                      zip(["day", "night", "drop", "mce", "lfp"], vals)}})
    p["codan"] = codan

    rows = tabular_rows(tex("tables_IVC_llm_sensitivity.tex"))
    models = [m for m in rows[0][1:] if m and m != "rho"]
    sens = []
    for r in rows[1:]:
        ranks = [int(x) for x in r[1:-1]]
        sens.append({"domain": r[0], "rho": num(r[-1]),
                     "ranks": {m: {"gpt4o": ranks[2 * i], "llama": ranks[2 * i + 1]}
                               for i, m in enumerate(models)}})
    p["llm_sensitivity"] = sens

    rows = tabular_rows(tex("tables_IVC_rank_agreement.tex"))
    p["rank_agreement"] = [{"domain": r[0], "acc_lfp": num(r[1]), "mce_lfp": num(r[2]),
                            "mce_mfr": num(r[3])} for r in rows[1:]]

    rows = tabular_rows(tex("tables_IVC_lfp_family_summary.tex"))
    p["lfp_family"] = [{"family": r[0], "n": int(num(r[1])), "mean": num(r[2]), "median": num(r[3]),
                        "weakest": num(r[4])} for r in rows[1:]]

    body = tex("tables_combined_violation_details.tex")
    llms = [c.replace("rotatebox45", "") for c in tabular_rows(body)[0][3:]]
    totals = re.search(r"Total violations\}\}(.*?)\\\\", body, re.S).group(1)
    totals = [int(x) for x in re.findall(r"\\multirow\{2\}\{\*\}\{(?:\\textbf\{)?(\d+)", totals)]
    assert len(totals) == len(llms), (llms, totals)
    p["violations"] = [{"llm": l, "total": t} for l, t in zip(llms, totals)]
    return p


def build_selection():
    with open(SEL) as f:
        rows = list(csv.DictReader(f))
    meta = {"Run", "UseCase", "Model", "UseCaseName"}
    corruptions = [c for c in rows[0] if c not in meta]
    counts = {}
    for r in rows:
        d = counts.setdefault(r["UseCase"], {c: 0 for c in corruptions})
        for c in corruptions:
            d[c] += r[c].strip() == "X"
    runs = {uc: sum(1 for r in rows if r["UseCase"] == uc) for uc in counts}
    return {"corruptions": corruptions, "runs": runs, "counts": counts}


def main():
    os.makedirs(OUT, exist_ok=True)
    print("[1/3] curves from experiment_main", flush=True)
    curves = build_curves()
    summary, r, n = summarize(curves)
    curves["pooled_r"] = round(r, 4)
    curves["pooled_n"] = n
    with open(os.path.join(OUT, "curves.json"), "w") as f:
        json.dump(curves, f, separators=(",", ":"))
    print("[2/3] paper tables", flush=True)
    paper = build_paper()
    paper["recomputed_main"] = {d: {m: {k: round(v, 4) for k, v in x.items()} for m, x in ms.items()}
                                for d, ms in summary.items()}
    with open(os.path.join(OUT, "paper.json"), "w") as f:
        json.dump(paper, f, indent=1)
    print("[3/3] GPT-4o selection", flush=True)
    sel = build_selection()
    with open(os.path.join(OUT, "selection.json"), "w") as f:
        json.dump(sel, f, indent=1)
    n_pts = sum(len(c["values"]) for d in curves["domains"] for c in d["corruptions"])
    print(f"done: {len(curves['domains'])} domains, {n_pts} corruption-severity points per model, "
          f"pooled Acc-LFP r = {r:.3f} over {n} cells, {len(paper['violations'])} LLMs, "
          f"{len(sel['counts'])} selection domains")


if __name__ == "__main__":
    main()
