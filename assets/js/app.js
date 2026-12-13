/* DeepBench project page. Data: data/curves.json (main experiment, per corruption and severity),
   data/paper.json (tables parsed from the paper), data/selection.json (GPT-4o selections).
   Colours are CSS variables set through style(), so a theme switch needs no redraw. */
(() => {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const h = (tag, attrs = {}, html = "") => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    if (html) el.innerHTML = html;
    return el;
  };
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const MODELS = ["CLIP (ViT-L/14)", "SigLIP (B/16)", "ALIGN (B)", "LLaVA-1.6 7B", "Gemma 3-4B"];
  const SHORT = { "CLIP (ViT-L/14)": "CLIP", "SigLIP (B/16)": "SigLIP", "ALIGN (B)": "ALIGN", "LLaVA-1.6 7B": "LLaVA", "Gemma 3-4B": "Gemma 3" };
  const COLOR = {
    "CLIP (ViT-L/14)": "var(--m-clip)", "SigLIP (B/16)": "var(--m-siglip)", "ALIGN (B)": "var(--m-align)",
    "LLaVA-1.6 7B": "var(--m-llava)", "Gemma 3-4B": "var(--m-gemma)",
  };
  const byShort = Object.fromEntries(Object.entries(SHORT).map(([k, v]) => [v, k]));
  const DOMAIN_ORDER = ["Driving", "Handheld", "Manufacturing", "Medical", "People", "Satellite"];
  const FLIP_LABELS = { 0: "No", 1: "Horizontal", 2: "Vertical" };

  // ------------------------------------------------------------------ theme
  const root = document.documentElement;
  try { const t = localStorage.getItem("db-theme"); if (t) root.dataset.theme = t; } catch (e) { /* storage blocked */ }
  $("#theme-btn").addEventListener("click", () => {
    const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = dark ? "light" : "dark";
    try { localStorage.setItem("db-theme", root.dataset.theme); } catch (e) { /* storage blocked */ }
  });

  // -------------------------------------------------------------- nav state
  const navLinks = [...document.querySelectorAll(".nav a")];
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) {
      navLinks.forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#" + e.target.id));
    }
  }, { rootMargin: "-45% 0px -50% 0px" });
  navLinks.forEach((a) => { const s = $(a.getAttribute("href")); if (s) io.observe(s); });

  // ---------------------------------------------------------------- tooltip
  const tip = $("#tip");
  const showTip = (ev, html) => {
    tip.innerHTML = html; tip.classList.add("on");
    const x = Math.min(ev.clientX + 14, window.innerWidth - tip.offsetWidth - 8);
    tip.style.left = x + "px"; tip.style.top = (ev.clientY + 14) + "px";
  };
  const hideTip = () => tip.classList.remove("on");

  // ------------------------------------------------------------ copy, zoom
  document.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", () => {
    const pre = document.getElementById(b.dataset.copy);
    const done = () => { b.textContent = "Copied"; setTimeout(() => (b.textContent = "Copy"), 1400); };
    navigator.clipboard.writeText(pre.textContent).then(done, () => {
      const r = document.createRange(); r.selectNodeContents(pre);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    });
  }));
  const lb = $("#lightbox");
  lb.addEventListener("click", () => lb.close());
  const zoom = (src, alt) => { const img = $("img", lb); img.src = src; img.alt = alt; lb.showModal(); };

  // ---------------------------------------------------------------- domains
  const DOMAINS = [
    { name: "Medical", key: "MedicalDiagnosis", text: "Eight datasets for medical domain identification: chest, hand, knee and dental X-rays, ultrasound of nerves, breast and liver, and mammography. Each image is labeled by its medical domain, with 126–999 samples per class." },
    { name: "Driving", key: "AutonomousDriving", text: "KITTI camera images, cropped around non-overlapping object boxes and relabeled into car, person, tram and truck, with 156–4660 samples per class." },
    { name: "Manufacturing", key: "ManufacturingQuality", text: "The MVTec anomaly detection dataset, repurposed as a 15-class classification of industrial items, with 60–391 samples per class." },
    { name: "People", key: "PeopleRecognition", text: "FER13: 35,887 grayscale face images labeled with seven emotion categories, with 751–1093 samples per class." },
    { name: "Satellite", key: "SatelliteImaging", text: "The Aerial Image Dataset (AID): 15 scene categories such as farmland and airport, with 800 high-resolution Google Earth images per class." },
    { name: "Handheld", key: "Handheld", text: "Food-101: 101 food categories with 1,000 images each, photographed under varied real-world conditions." },
  ];
  const cards = $("#domain-cards");
  for (const d of DOMAINS) {
    const card = h("article", { class: "domain" });
    const strip = h("div", { class: "strip" });
    for (let i = 1; i <= 4; i++) {
      const img = h("img", { src: `assets/img/domains/${d.key}_${i}.jpg`, alt: `${d.name} example ${i}`, loading: "lazy", width: 240, height: 240 });
      img.addEventListener("click", () => zoom(img.src, img.alt));
      strip.append(img);
    }
    card.append(strip, h("div", { class: "body" }, `<h3>${d.name}</h3><p>${d.text}</p>`));
    cards.append(card);
  }

  // -------------------------------------------------------------- questions
  const qlist = $("#qlist");
  document.querySelectorAll("section.q").forEach((s, i) => {
    const ans = $(".answer", s).cloneNode(true); ans.querySelector("b").remove();
    const sents = ans.textContent.trim().split(/(?<=\.)\s/);
    const first = sents[0].length < 30 ? sents.slice(0, 2).join(" ") : sents[0];
    qlist.append(h("li", {}, `<span class="n">${i + 1}</span><a href="#${s.id}">${$("h2", s).textContent}<span class="a">${first}</span></a>`));
  });

  // ---------------------------------------------------------------- helpers
  const fmt = (v, d = 2) => (v == null ? "–" : v.toFixed(d));
  const mceStyle = (v) => {
    if (v == null) return "";
    const t = Math.max(-1, Math.min(1, Math.log2(v)));
    const pct = Math.round(Math.abs(t) * 42);
    return pct ? `background:color-mix(in srgb, var(${t < 0 ? "--better" : "--worse"}) ${pct}%, transparent)` : "";
  };
  const imgPath = (dom, key, i) => `assets/corruptions/${dom}/${key}_${i}.jpg`;
  const valLabel = (c, v) => (c.key === "Flip" ? FLIP_LABELS[v] : String(v));

  /* Domain table: rows = models, column groups = domains with Acc and mCE (optionally ± interval). */
  function domainTable(el, data, opts = {}) {
    const rows = opts.rows || Object.keys(data);
    const doms = DOMAIN_ORDER;
    const get = (m, d, k) => { const x = data[m][d][k]; return x == null ? null : (typeof x === "object" ? x.v : x); };
    const best = {};
    for (const d of doms) {
      const acc = rows.map((m) => get(m, d, "acc")), mce = rows.map((m) => get(m, d, "mce"));
      best[d] = { acc: Math.max(...acc), mce: Math.min(...mce) };
    }
    let html = `<table class="t"><thead><tr class="grp"><th></th>${doms.map((d) => `<th colspan="2" class="sep">${d}</th>`).join("")}</tr>
      <tr><th>${opts.label || "Model"}</th>${doms.map(() => `<th class="sep">Acc ↑</th><th>mCE ↓</th>`).join("")}</tr></thead><tbody>`;
    for (const m of rows) {
      html += `<tr class="${opts.base && opts.base === m ? "base" : ""}"><td>${m}</td>`;
      for (const d of doms) {
        const a = data[m][d].acc, c = data[m][d].mce;
        const av = get(m, d, "acc"), cv = get(m, d, "mce");
        const ci = (x) => (typeof x === "object" ? `<span class="ci">±${x.h.toFixed(2)}</span>` : "");
        html += `<td class="sep${av === best[d].acc ? " best" : ""}">${fmt(av)}${ci(a)}</td>`;
        html += `<td class="cell-mce${cv === best[d].mce ? " best" : ""}" style="${mceStyle(cv)}">${fmt(cv)}${ci(c)}</td>`;
      }
      html += "</tr>";
    }
    el.innerHTML = html + "</tbody></table>";
  }

  function plainTable(el, cols, rows, opts = {}) {
    let html = `<table class="t"><thead><tr>${cols.map((c) => `<th>${c.label}</th>`).join("")}</tr></thead><tbody>`;
    const best = {};
    for (const c of cols) if (c.best) {
      const vals = rows.map((r) => c.value(r)).filter((v) => v != null);
      best[c.label] = c.best === "max" ? Math.max(...vals) : Math.min(...vals);
    }
    for (const r of rows) {
      html += `<tr class="${opts.rowClass ? opts.rowClass(r) : ""}">`;
      for (const c of cols) {
        const v = c.value ? c.value(r) : null;
        const cls = c.best && v === best[c.label] ? "best" : "";
        html += `<td class="${cls}" style="${c.style ? c.style(r) : ""}">${c.render ? c.render(r) : fmt(v)}</td>`;
      }
      html += "</tr>";
    }
    el.innerHTML = html + "</tbody></table>";
  }

  // ------------------------------------------------------------- load data
  Promise.all(["curves", "paper", "selection"].map((n) => fetch(`data/${n}.json`).then((r) => r.json())))
    .then(([curves, paper, selection]) => {
      const domains = Object.fromEntries(curves.domains.map((d) => [d.name, d]));
      lens(domains);
      lab(curves, domains);
      tables(paper);
      heatmap(selection);
      violations(paper.violations);
      scatter(curves);
      codan(paper.codan);
    });

  // ------------------------------------------------------------------ lens
  function lens(domains) {
    const SHOW = [["Driving", "Rain"], ["Medical", "SaltPepperNoise"], ["Satellite", "CloudGenerator"],
      ["Handheld", "GaussianNoise"], ["People", "PerspectiveTransformation"], ["Manufacturing", "MotionBlur"], ["Driving", "Brightness"]];
    const bars = $("#lens-bars");
    const fills = {}, vals = {};
    for (const m of MODELS) {
      const row = h("div", { class: "lens-bar" }, `<span class="nm">${SHORT[m]}</span><span class="track"><span class="fill"></span></span><span class="val"></span>`);
      $(".fill", row).style.background = COLOR[m];
      fills[m] = $(".fill", row); vals[m] = $(".val", row);
      bars.append(row);
    }
    let pair = 0, step = 0, playing = !reduceMotion, timer = null;
    const btn = $("#lens-toggle");
    const frames = (p) => { const [dn, ck] = SHOW[p]; const d = domains[dn]; const c = d.corruptions.find((x) => x.key === ck); return { d, c }; };
    const order = (c) => { // sweep from no corruption outwards
      const zero = c.values.indexOf(0);
      if (c.key === "Brightness") return c.values.map((_, i) => i).filter((i) => i <= zero).reverse();
      return c.values.map((_, i) => i).filter((i) => i >= zero);
    };
    const render = () => {
      const { d, c } = frames(pair); const idx = order(c)[step];
      $("#lens-img").src = imgPath(d.key, c.key, idx);
      $("#lens-img").alt = `${d.name} example under ${c.title}, ${c.parameter} = ${valLabel(c, c.values[idx])}`;
      $("#lens-dom").textContent = d.name;
      $("#lens-corr").textContent = c.title;
      $("#lens-param").textContent = `${c.parameter} = ${valLabel(c, c.values[idx])}`;
      for (const m of MODELS) {
        const a = c.models[m].acc[idx];
        fills[m].style.width = (a * 100).toFixed(1) + "%"; vals[m].textContent = a.toFixed(2);
      }
    };
    const preload = (p) => { const { d, c } = frames(p); order(c).forEach((i) => { new Image().src = imgPath(d.key, c.key, i); }); };
    const tick = () => {
      const { c } = frames(pair);
      if (step < order(c).length - 1) { step++; render(); timer = setTimeout(tick, 420); }
      else { timer = setTimeout(() => { pair = (pair + 1) % SHOW.length; step = 0; preload((pair + 1) % SHOW.length); render(); timer = setTimeout(tick, 900); }, 1500); }
    };
    const set = (on) => {
      playing = on; btn.textContent = on ? "Pause" : "Play"; btn.setAttribute("aria-pressed", String(!on));
      clearTimeout(timer); if (on) timer = setTimeout(tick, 500);
    };
    btn.addEventListener("click", () => set(!playing));
    preload(0); preload(1);
    if (!playing) { step = Math.floor(order(frames(0).c).length * .6); }
    render(); set(playing);
    document.addEventListener("visibilitychange", () => { if (document.hidden) clearTimeout(timer); else if (playing) set(true); });
  }

  // ------------------------------------------------------------------- lab
  function lab(curves, domains) {
    const state = { domain: "Driving", metric: "acc", on: new Set(MODELS), corr: null, idx: null };
    const segD = $("#lab-domain");
    for (const d of DOMAIN_ORDER) {
      const b = h("button", { type: "button", "aria-pressed": String(d === state.domain) }, d);
      b.addEventListener("click", () => {
        state.domain = d; state.corr = null;
        segD.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        draw();
      });
      segD.append(b);
    }
    $("#lab-metric").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
      state.metric = b.dataset.m;
      $("#lab-metric").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      draw();
    }));
    const leg = $("#lab-legend");
    for (const m of MODELS) {
      const b = h("button", { type: "button", "aria-pressed": "true" }, `<i style="background:${COLOR[m]}"></i>${m}`);
      b.addEventListener("click", () => {
        if (state.on.has(m) && state.on.size > 1) state.on.delete(m); else state.on.add(m);
        b.setAttribute("aria-pressed", String(state.on.has(m))); draw();
      });
      leg.append(b);
    }
    const chance = h("span", { class: "chance", style: "display:inline-flex;gap:.4rem;align-items:center;color:var(--muted)" }, "<i></i>chance (1 / classes)");
    leg.append(chance);

    const W = 190, H = 132, M = { t: 8, r: 8, b: 26, l: 28 };
    const grid = $("#lab-grid");

    function preview() {
      const d = domains[state.domain]; const c = d.corruptions.find((x) => x.key === state.corr);
      const i = state.idx;
      $("#pv-img").src = imgPath(d.key, c.key, i);
      $("#pv-img").alt = `${d.name} example under ${c.title} at ${c.parameter} = ${valLabel(c, c.values[i])}`;
      $("#pv-cap").innerHTML = `<b>${c.title}</b> · ${c.parameter} = ${valLabel(c, c.values[i])}<br>${state.metric === "acc" ? "accuracy" : "label-flip probability"} on ${d.name}`;
      const bars = $("#pv-bars");
      if (!bars.children.length) for (const m of MODELS) {
        const row = h("div", { class: "lens-bar" }, `<span class="nm">${SHORT[m]}</span><span class="track"><span class="fill"></span></span><span class="val"></span>`);
        $(".fill", row).style.background = COLOR[m]; row.dataset.m = m; bars.append(row);
      }
      for (const row of bars.children) {
        const v = c.models[row.dataset.m][state.metric][i];
        $(".fill", row).style.width = (v * 100).toFixed(1) + "%";
        $(".val", row).textContent = v.toFixed(2);
        row.style.opacity = state.on.has(row.dataset.m) ? 1 : .35;
      }
      grid.querySelectorAll(".mult").forEach((el) => el.classList.toggle("active", el.dataset.key === c.key));
      grid.querySelectorAll(".mult .rule").forEach((r) => r.setAttribute("opacity", 0));
      const active = grid.querySelector(`.mult[data-key="${c.key}"] .rule`);
      if (active) active.setAttribute("x1", active.__x(i)), active.setAttribute("x2", active.__x(i)), active.setAttribute("opacity", 1);
    }

    function draw() {
      const d = domains[state.domain];
      grid.innerHTML = "";
      for (const c of d.corruptions) {
        const box = h("div", { class: "mult" }); box.dataset.key = c.key;
        box.append(h("h5", {}, c.title));
        const svg = d3.select(box).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("role", "img")
          .attr("aria-label", `${c.title}: ${state.metric} of the five models against ${c.parameter}`);
        const isFlip = c.key === "Flip";
        const x = isFlip ? d3.scalePoint().domain(c.values).range([M.l + 14, W - M.r - 14])
          : d3.scaleLinear().domain(d3.extent(c.values)).range([M.l, W - M.r]);
        const y = d3.scaleLinear().domain([0, 1]).range([H - M.b, M.t]);
        svg.append("g").attr("class", "gridl").selectAll("line").data([0, .5, 1]).join("line")
          .attr("x1", M.l).attr("x2", W - M.r).attr("y1", y).attr("y2", y);
        svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - M.b})`)
          .call(isFlip ? d3.axisBottom(x).tickFormat((v) => FLIP_LABELS[v]).tickSize(3)
            : d3.axisBottom(x).ticks(4).tickSize(3)).call((g) => g.select(".domain").remove());
        svg.append("g").attr("class", "axis").attr("transform", `translate(${M.l},0)`)
          .call(d3.axisLeft(y).tickValues([0, .5, 1]).tickFormat(d3.format(".1f")).tickSize(3)).call((g) => g.select(".domain").remove());
        svg.append("text").attr("x", (M.l + W - M.r) / 2).attr("y", H - 2).attr("text-anchor", "middle")
          .attr("class", "axis").style("font", "400 9px var(--font-mono)").style("fill", "var(--faint)").text(c.parameter);
        if (state.metric === "acc") {
          svg.append("line").attr("x1", M.l).attr("x2", W - M.r).attr("y1", y(1 / d.classes)).attr("y2", y(1 / d.classes))
            .style("stroke", "var(--chance)").attr("stroke-dasharray", "3 3");
        }
        const line = d3.line().x((_, i) => x(c.values[i])).y((v) => y(v));
        for (const m of MODELS) {
          if (!state.on.has(m)) continue;
          const vs = c.models[m][state.metric];
          svg.append("path").attr("d", line(vs)).attr("fill", "none").style("stroke", COLOR[m]).attr("stroke-width", 1.6);
          if (c.values.length <= 6) svg.append("g").selectAll("circle").data(vs).join("circle")
            .attr("cx", (_, i) => x(c.values[i])).attr("cy", y).attr("r", 2.4).style("fill", COLOR[m]);
        }
        const rule = svg.append("line").attr("class", "rule").attr("y1", M.t).attr("y2", H - M.b)
          .style("stroke", "var(--ink)").attr("stroke-width", 1).attr("opacity", 0).node();
        rule.__x = (i) => x(c.values[i]);
        const pick = (ev) => {
          const [px] = d3.pointer(ev, svg.node());
          let best = 0, bd = Infinity;
          c.values.forEach((v, i) => { const dd = Math.abs(x(v) - px); if (dd < bd) { bd = dd; best = i; } });
          if (state.corr !== c.key || state.idx !== best) { state.corr = c.key; state.idx = best; preview(); }
        };
        svg.on("pointermove", pick).on("pointerdown", pick);
        grid.append(box);
      }
      if (!state.corr || !d.corruptions.some((c) => c.key === state.corr)) {
        const c = d.corruptions.find((x) => x.key === "GaussianNoise") || d.corruptions[0];
        state.corr = c.key; state.idx = Math.round((c.values.length - 1) * .6);
      }
      preview();
    }
    draw();
  }

  // ---------------------------------------------------------------- tables
  function tables(p) {
    const order = (o, first) => [first, ...Object.keys(o).filter((k) => k !== first)];
    domainTable($("#tab-main"), p.main, { rows: MODELS, base: "CLIP (ViT-L/14)" });
    domainTable($("#tab-adapt"), p.adapt, { rows: ["CLIP (ViT-L/14)", "Tip-Adapter", "MobileCLIP-B", "MobileCLIP-S2"], base: "CLIP (ViT-L/14)" });
    domainTable($("#tab-arch"), p.architecture, { rows: order(p.architecture, "ViT-L/14 (baseline)"), base: "ViT-L/14 (baseline)", label: "Architecture" });
    domainTable($("#tab-pre"), p.pretraining, { rows: order(p.pretraining, "OpenAI (baseline)"), base: "OpenAI (baseline)", label: "Pretraining data" });

    const specCols = [
      { label: "Model", render: (r) => r.model },
      { label: "Acc ↑", value: (r) => r.acc, best: "max" },
      { label: "CE ↓", value: (r) => r.ce, best: "min" },
      { label: "mCE ↓", value: (r) => r.mce, best: "min", style: (r) => mceStyle(r.mce) },
      { label: "rCE ↓", value: (r) => r.rce, best: "min" },
      { label: "mFR ↓", value: (r) => r.mfr, best: "min" },
    ];
    const baseRow = (r) => (/baseline/.test(r.model) ? "base" : "");
    plainTable($("#tab-spec-med"), specCols, p.specialists_medical, { rowClass: baseRow });
    plainTable($("#tab-spec-sat"), specCols, p.specialists_satellite, { rowClass: baseRow });

    const rk = (o, d = 3) => `${o.v.toFixed(d)}<span class="ci">(${o.rank})</span>`;
    plainTable($("#tab-codan"), [
      { label: "Model", render: (r) => r.model },
      { label: "Day Acc", render: (r) => rk(r.day) },
      { label: "Night Acc", render: (r) => rk(r.night) },
      { label: "Real drop", render: (r) => (r.drop.v > 0 ? "+" : "") + rk(r.drop) },
      { label: "Synth. mCE", render: (r) => rk(r.mce) },
      { label: "LFP", render: (r) => rk(r.lfp) },
    ], p.codan);

    const sensModels = ["LLaVA", "Gemma", "CLIP", "ALIGN", "SigLIP"];
    plainTable($("#tab-sens"), [
      { label: "Domain", render: (r) => r.domain },
      ...sensModels.map((m) => ({ label: `${m}<br><span style="font-weight:400">GPT-4o · Llama</span>`, render: (r) => {
        const x = r.ranks[m]; const diff = x.gpt4o !== x.llama;
        return `<span style="${diff ? "color:var(--rust);font-weight:700" : ""}">${x.gpt4o} · ${x.llama}</span>`;
      } })),
      { label: "ρ", render: (r) => r.rho.toFixed(2) },
    ], p.llm_sensitivity);

    const sgn = (v) => (v > 0 ? "+" : "−") + Math.abs(v).toFixed(2);
    plainTable($("#tab-rank"), [
      { label: "Domain", render: (r) => r.domain },
      { label: "Acc vs. LFP", render: (r) => sgn(r.acc_lfp) },
      { label: "mCE vs. LFP", render: (r) => sgn(r.mce_lfp) },
      { label: "mCE vs. mFR", render: (r) => sgn(r.mce_mfr) },
    ], p.rank_agreement, { rowClass: (r) => (r.domain === "Median" ? "base" : "") });

    plainTable($("#tab-family"), [
      { label: "Model family", render: (r) => r.family },
      { label: "n", render: (r) => r.n },
      { label: "mean r", render: (r) => sgn(r.mean) },
      { label: "median r", render: (r) => sgn(r.median) },
      { label: "weakest r", render: (r) => sgn(r.weakest) },
    ], p.lfp_family, { rowClass: (r) => (r.family === "All families" ? "base" : "") });
  }

  // --------------------------------------------------------------- heatmap
  function heatmap(sel) {
    const doms = ["Medical", "Driving", "Manufacturing", "People", "Satellite", "Handheld"];
    const W = { Brightness: "*", Contrast: "*", GaussianNoise: "*", CloudGenerator: ["Satellite"],
      ImageFlipHorizontal: ["People", "Satellite", "Handheld"], MotionBlur: ["Driving", "Satellite", "People"],
      PerspectiveTransform: ["Medical", "People", "Handheld"], Rain: ["Driving"], Shadow: ["Driving"] };
    const B = { CloudGenerator: ["Medical", "Manufacturing", "People"], ImageFlipVertical: ["Driving", "People"],
      Rain: ["Medical", "Manufacturing"] }; // Appendix B, whitelist/blacklist table
    const rule = (c, d) => ((W[c] === "*" || (W[c] || []).includes(d)) ? "w" : (B[c] || []).includes(d) ? "b" : "");
    const cs = sel.corruptions;
    const cw = 64, ch = 21, lw = 150, top = 26;
    const svg = d3.select("#fig-heat").append("svg").attr("viewBox", `0 0 ${lw + doms.length * cw + 4} ${top + cs.length * ch + 4}`)
      .attr("role", "img").attr("aria-label", "Selection frequency of each corruption by GPT-4o per domain");
    svg.selectAll("text.col").data(doms).join("text").attr("x", (_, j) => lw + j * cw + cw / 2).attr("y", 16)
      .attr("text-anchor", "middle").style("fill", "var(--ink)").style("font", "600 10.5px var(--font-body)").text((d) => d);
    cs.forEach((c, i) => {
      svg.append("text").attr("x", lw - 8).attr("y", top + i * ch + ch / 2 + 3.5).attr("text-anchor", "end")
        .style("fill", "var(--muted)").text(c);
      doms.forEach((d, j) => {
        const n = sel.counts[d][c], f = n / sel.runs[d], r = rule(c, d);
        const g = svg.append("g").attr("transform", `translate(${lw + j * cw},${top + i * ch})`);
        g.append("rect").attr("x", 1.5).attr("y", 1.5).attr("width", cw - 3).attr("height", ch - 3).attr("rx", 3)
          .style("fill", `color-mix(in srgb, var(--blue) ${Math.round(f * 85)}%, var(--surface))`)
          .style("stroke", r === "w" ? "var(--m-clip)" : r === "b" ? "var(--m-llava)" : "var(--line)")
          .attr("stroke-width", r ? 2 : .6);
        g.append("text").attr("x", cw / 2).attr("y", ch / 2 + 3.5).attr("text-anchor", "middle")
          .style("fill", f > .55 ? "var(--surface)" : "var(--ink)").text(f.toFixed(1));
        g.on("pointermove", (ev) => showTip(ev, `<b>${c}</b> · ${d}<br>selected in ${n} of ${sel.runs[d]} runs${r === "w" ? "<br>whitelist" : r === "b" ? "<br>blacklist" : ""}`))
          .on("pointerleave", hideTip);
      });
    });
  }

  // ------------------------------------------------------------ violations
  function violations(v) {
    const NAME = { "gpt-4o": "GPT-4o", "gpt-4o-mini": "GPT-4o-mini", "gpt-oss (120b)": "GPT-OSS (120B)", "deepseek-r1 (70b)": "DeepSeek-R1 (70B)",
      "gemma3 (27b)": "Gemma 3 (27B)", "llama3.3 (70b)": "Llama 3.3 (70B)", "llama-4-scout (17b)": "Llama 4 Scout (17B)",
      "mistral (8x7b)": "Mistral (8×7B)", "phi4 (14b)": "Phi-4 (14B)", "qwen3 (8b)": "Qwen (8B)", "qwen (110b)": "Qwen (110B)" };
    const rows = [...v].sort((a, b) => a.total - b.total || NAME[a.llm].localeCompare(NAME[b.llm]));
    const W = 460, bh = 22, lw = 140, H = rows.length * bh + 24;
    const x = d3.scaleLinear().domain([0, 10]).range([lw, W - 30]);
    const svg = d3.select("#fig-viol").append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("role", "img")
      .attr("aria-label", "Total whitelist and blacklist violations per LLM");
    svg.append("g").attr("class", "gridl").selectAll("line").data([0, 5, 10]).join("line")
      .attr("x1", x).attr("x2", x).attr("y1", 0).attr("y2", rows.length * bh);
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${rows.length * bh + 2})`)
      .call(d3.axisBottom(x).tickValues([0, 5, 10]).tickSize(3)).call((g) => g.select(".domain").remove());
    rows.forEach((r, i) => {
      svg.append("text").attr("x", lw - 8).attr("y", i * bh + bh / 2 + 4).attr("text-anchor", "end")
        .style("fill", r.total === 0 ? "var(--ink)" : "var(--muted)").style("font", `${r.total === 0 ? 700 : 400} 12px var(--font-body)`).text(NAME[r.llm]);
      if (r.total > 0) svg.append("rect").attr("x", lw).attr("y", i * bh + 5).attr("width", x(r.total) - lw).attr("height", bh - 10).attr("rx", 3)
        .style("fill", "var(--rust)");
      svg.append("text").attr("x", r.total ? x(r.total) + 5 : lw + 4).attr("y", i * bh + bh / 2 + 4)
        .style("fill", "var(--ink)").style("font", "600 11px var(--font-mono)").text(r.total);
    });
  }

  // --------------------------------------------------------------- scatter
  function scatter(curves) {
    const pts = [];
    for (const d of curves.domains) for (const c of d.corruptions) for (const m of MODELS) {
      c.models[m].acc.forEach((a, i) => pts.push({ m, a, l: c.models[m].lfp[i], d: d.name, ck: c.key, c: c.title, v: valLabel(c, c.values[i]), p: c.parameter }));
    }
    const state = { dom: "all", corr: "all", on: new Set(MODELS) };
    const selDom = $("#sc-dom"), selCorr = $("#sc-corr");
    selDom.innerHTML = `<option value="all">All six</option>` + DOMAIN_ORDER.map((d) => `<option>${d}</option>`).join("");
    const fillCorr = () => {
      const keys = new Map();
      for (const d of curves.domains) if (state.dom === "all" || d.name === state.dom) for (const c of d.corruptions) keys.set(c.key, c.title);
      if (!keys.has(state.corr)) state.corr = "all";
      selCorr.innerHTML = `<option value="all">All</option>` + [...keys].sort((x, y) => x[1].localeCompare(y[1]))
        .map(([k, t]) => `<option value="${k}"${k === state.corr ? " selected" : ""}>${t}</option>`).join("");
    };
    selDom.addEventListener("change", () => { state.dom = selDom.value; fillCorr(); update(); });
    selCorr.addEventListener("change", () => { state.corr = selCorr.value; update(); });
    const leg = $("#sc-legend");
    for (const m of MODELS) {
      const b = h("button", { type: "button", "aria-pressed": "true" }, `<i style="background:${COLOR[m]};height:8px;width:8px;border-radius:50%"></i>${SHORT[m]}`);
      b.addEventListener("click", () => {
        if (state.on.has(m) && state.on.size > 1) state.on.delete(m); else state.on.add(m);
        b.setAttribute("aria-pressed", String(state.on.has(m))); update();
      });
      leg.append(b);
    }

    const W = 460, H = 330, M = { t: 10, r: 10, b: 38, l: 42 };
    const x = d3.scaleLinear().domain([0, 1]).range([M.l, W - M.r]);
    const y = d3.scaleLinear().domain([0, 1]).range([H - M.b, M.t]);
    const svg = d3.select("#fig-scatter").append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("role", "img")
      .attr("aria-label", "Scatter of accuracy against label-flip probability");
    svg.append("g").attr("class", "gridl").selectAll("line").data([0, .25, .5, .75, 1]).join("line")
      .attr("x1", M.l).attr("x2", W - M.r).attr("y1", y).attr("y2", y);
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - M.b})`).call(d3.axisBottom(x).ticks(5).tickSize(3));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${M.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(3));
    svg.append("text").attr("x", (M.l + W) / 2).attr("y", H - 4).attr("text-anchor", "middle").style("fill", "var(--muted)").style("font-size", "12px").text("label-flip probability (no labels needed)");
    svg.append("text").attr("transform", `translate(12,${(H - M.b) / 2}) rotate(-90)`).attr("text-anchor", "middle").style("fill", "var(--muted)").style("font-size", "12px").text("accuracy");
    const back = svg.append("g"), front = svg.append("g");
    const tipFor = (ev, p) => showTip(ev, `<b>${SHORT[p.m]}</b> · ${p.d}<br>${p.c}, ${p.p} = ${p.v}<br>Acc ${p.a.toFixed(3)} · LFP ${p.l.toFixed(3)}`);

    const pearson = (ps) => {
      const n = ps.length; if (n < 3) return null;
      const ma = d3.mean(ps, (p) => p.a), ml = d3.mean(ps, (p) => p.l);
      let cov = 0, va = 0, vl = 0;
      for (const p of ps) { cov += (p.a - ma) * (p.l - ml); va += (p.a - ma) ** 2; vl += (p.l - ml) ** 2; }
      return va && vl ? cov / Math.sqrt(va * vl) : null;
    };
    function update() {
      const inSel = (p) => (state.dom === "all" || p.d === state.dom) && (state.corr === "all" || p.ck === state.corr) && state.on.has(p.m);
      const sel = pts.filter(inSel), rest = pts.filter((p) => !inSel(p));
      back.selectAll("circle").data(rest).join("circle").attr("cx", (p) => x(p.l)).attr("cy", (p) => y(p.a)).attr("r", 1.6)
        .style("fill", "var(--faint)").attr("fill-opacity", .18);
      front.selectAll("circle").data(sel).join("circle").attr("cx", (p) => x(p.l)).attr("cy", (p) => y(p.a))
        .attr("r", sel.length < 400 ? 3 : 2.1).style("fill", (p) => COLOR[p.m]).attr("fill-opacity", sel.length < 400 ? .8 : .5)
        .on("pointermove", tipFor).on("pointerleave", hideTip);
      const r = pearson(sel);
      const all = sel.length === pts.length;
      $("#sc-stat").innerHTML = all
        ? `All ${pts.length.toLocaleString("en")} points: pooled Pearson <b>r = −${Math.abs(curves.pooled_r).toFixed(2)}</b>, as in the paper.`
        : `${sel.length.toLocaleString("en")} points selected: Pearson <b>r = ${r == null ? "–" : (r < 0 ? "−" : "+") + Math.abs(r).toFixed(2)}</b> for this selection, computed here from the plotted points.`;
    }
    fillCorr(); update();
  }

  // ----------------------------------------------------------------- codan
  function codan(rows) {
    const W = 420, H = 230, lx = 120, rx = 300, top = 30, step = 40;
    const svg = d3.select("#fig-codan").append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("role", "img")
      .attr("aria-label", "Rank by synthetic mCE against rank by real day-to-night accuracy drop");
    svg.append("text").attr("x", lx).attr("y", 14).attr("text-anchor", "middle").style("fill", "var(--muted)").style("font", "600 11px var(--font-mono)").text("synthetic mCE");
    svg.append("text").attr("x", rx).attr("y", 14).attr("text-anchor", "middle").style("fill", "var(--muted)").style("font", "600 11px var(--font-mono)").text("real drop");
    const y = (r) => top + (r - 1) * step + 10;
    for (const r of rows) {
      const m = r.model, col = COLOR[m];
      svg.append("line").attr("x1", lx + 8).attr("x2", rx - 8).attr("y1", y(r.mce.rank)).attr("y2", y(r.drop.rank)).style("stroke", col).attr("stroke-width", 2.2);
      svg.append("circle").attr("cx", lx).attr("cy", y(r.mce.rank)).attr("r", 6).style("fill", col);
      svg.append("circle").attr("cx", rx).attr("cy", y(r.drop.rank)).attr("r", 6).style("fill", col);
      svg.append("text").attr("x", lx - 14).attr("y", y(r.mce.rank) + 4).attr("text-anchor", "end").style("fill", "var(--ink)").style("font-size", "12px").text(`${SHORT[m]}  ${r.mce.v.toFixed(2)}`);
      svg.append("text").attr("x", rx + 14).attr("y", y(r.drop.rank) + 4).style("fill", "var(--ink)").style("font-size", "12px").text(`${r.drop.v > 0 ? "+" : ""}${r.drop.v.toFixed(3)}`);
    }
    [1, 5].forEach((r) => svg.append("text").attr("x", 8).attr("y", y(r) + 4).style("fill", "var(--faint)").style("font", "10px var(--font-mono)").text(r === 1 ? "best" : "worst"));
  }
})();
