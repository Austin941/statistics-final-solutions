/* ==========================================================================
   統計學期末考詳解 — Interactive One-Question-Per-Page Engine
   ========================================================================== */

(function () {
  "use strict";

  const QUESTIONS = window.STATS_QUESTIONS || [];
  const CHAPTERS = window.STATS_CHAPTERS || {};

  const STORAGE_KEYS = {
    review: "stats_final_review_v1",
    theme: "stats_final_theme_v1"
  };

  const state = {
    index: 0,
    selfTest: false,
    revealedIds: new Set(),
    review: loadReview(),
    drawerOpen: false,
    drawerFilter: "all"
  };

  /* ------------------------------------------------------------------------
     DOM References
     ------------------------------------------------------------------------ */
  const el = {
    stage: document.getElementById("stage"),
    questionPage: document.getElementById("questionPage"),
    progressFill: document.getElementById("progressFill"),
    prevBtn: document.getElementById("prevBtn"),
    nextBtn: document.getElementById("nextBtn"),
    prevLabel: document.getElementById("prevLabel"),
    nextLabel: document.getElementById("nextLabel"),
    pageFraction: document.getElementById("pageFraction"),
    pageChapterTag: document.getElementById("pageChapterTag"),
    reviewChip: document.getElementById("reviewChip"),
    reviewCount: document.getElementById("reviewCount"),
    reviewFilterChip: document.getElementById("reviewFilterChip"),
    selfTestToggle: document.getElementById("selfTestToggle"),
    themeToggle: document.getElementById("themeToggle"),
    printBtn: document.getElementById("printBtn"),
    printAllContainer: document.getElementById("printAllContainer"),
    drawerToggle: document.getElementById("drawerToggle"),
    drawerClose: document.getElementById("drawerClose"),
    drawerBackdrop: document.getElementById("drawerBackdrop"),
    indexDrawer: document.getElementById("indexDrawer"),
    drawerList: document.getElementById("drawerList"),
    openIndexFromFooter: document.getElementById("openIndexFromFooter"),
    chapterPills: Array.from(document.querySelectorAll(".chapter-pill")),
    filterChips: Array.from(document.querySelectorAll(".filter-chip"))
  };

  /* ------------------------------------------------------------------------
     Storage Helpers
     ------------------------------------------------------------------------ */
  function loadReview() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.review);
      return new Set(raw ? JSON.parse(raw) : []);
    } catch {
      return new Set();
    }
  }

  function saveReview() {
    try {
      localStorage.setItem(STORAGE_KEYS.review, JSON.stringify(Array.from(state.review)));
    } catch {
      /* ignore quota errors */
    }
  }

  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem(STORAGE_KEYS.theme);
    } catch {
      saved = null;
    }
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = saved || (prefersDark ? "dark" : "light");
    document.documentElement.setAttribute("data-theme", theme);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme");
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem(STORAGE_KEYS.theme, next);
    } catch {
      /* ignore */
    }
  }

  /* ------------------------------------------------------------------------
     KaTeX Rendering
     ------------------------------------------------------------------------ */
  function renderMath(root) {
    if (typeof window.renderMathInElement === "function") {
      window.renderMathInElement(root, {
        delimiters: [
          { left: "\\[", right: "\\]", display: true },
          { left: "\\(", right: "\\)", display: false }
        ],
        throwOnError: false,
        strict: false
      });
    }
  }

  /* ------------------------------------------------------------------------
     Mathematical SVG Visualizers (Zero Dependencies, Crisp Vector Math)
     ------------------------------------------------------------------------ */
  function normalPDF(x) {
    return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
  }

  function buildCurvePoints(zMin, zMax, xMap, yMap, steps) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const z = zMin + ((zMax - zMin) * i) / steps;
      pts.push([xMap(z), yMap(normalPDF(z))]);
    }
    return pts;
  }

  function buildAreaPath(zStart, zEnd, xMap, yMap, baseY) {
    const a = Math.max(-3.6, Math.min(3.6, zStart));
    const b = Math.max(-3.6, Math.min(3.6, zEnd));
    if (b <= a) return "";
    const pts = buildCurvePoints(a, b, xMap, yMap, 60);
    const d = [`M ${xMap(a).toFixed(2)} ${baseY.toFixed(2)}`];
    for (const [px, py] of pts) {
      d.push(`L ${px.toFixed(2)} ${py.toFixed(2)}`);
    }
    d.push(`L ${xMap(b).toFixed(2)} ${baseY.toFixed(2)} Z`);
    return d.join(" ");
  }

  function renderNormalSVG(chart) {
    const W = 640, H = 188;
    const padL = 28, padR = 28, padT = 20, baseY = 148;
    const zMin = -3.6, zMax = 3.6;
    const xMap = (z) => padL + ((z - zMin) / (zMax - zMin)) * (W - padL - padR);
    const yMap = (y) => baseY - (y / 0.42) * (baseY - padT);

    const curvePts = buildCurvePoints(zMin, zMax, xMap, yMap, 120);
    const curveD = "M " + curvePts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join(" L ");

    let shadedPaths = "";
    const markers = [];

    if (chart.mode === "right") {
      shadedPaths = `<path d="${buildAreaPath(chart.z1, zMax, xMap, yMap, baseY)}" fill="var(--accent)" fill-opacity="0.24" />`;
      markers.push({ z: chart.z1, label: chart.customLabel || `z = ${chart.z1}` });
    } else if (chart.mode === "left") {
      shadedPaths = `<path d="${buildAreaPath(zMin, chart.z1, xMap, yMap, baseY)}" fill="var(--accent)" fill-opacity="0.24" />`;
      markers.push({ z: chart.z1, label: `z = ${chart.z1}` });
    } else if (chart.mode === "between") {
      shadedPaths = `<path d="${buildAreaPath(chart.z1, chart.z2, xMap, yMap, baseY)}" fill="var(--accent)" fill-opacity="0.24" />`;
      markers.push({ z: chart.z1, label: `z = ${chart.z1}` });
      markers.push({ z: chart.z2, label: `z = ${chart.z2}` });
    }

    const markerSvg = markers
      .map((m) => {
        const cx = xMap(Math.max(-3.45, Math.min(3.45, m.z)));
        const cy = yMap(normalPDF(Math.max(-3.45, Math.min(3.45, m.z))));
        return `
          <line x1="${cx.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${baseY}" stroke="var(--accent)" stroke-width="1.8" stroke-dasharray="4 3" />
          <circle cx="${cx.toFixed(1)}" cy="${baseY}" r="3.5" fill="var(--accent)" />
          <text x="${cx.toFixed(1)}" y="${baseY + 20}" text-anchor="middle" font-size="11.5" font-weight="600" fill="var(--accent)" font-family="var(--font-mono)">${m.label}</text>`;
      })
      .join("");

    return `
      <div class="viz-box">
        <div class="viz-header">
          <span class="viz-title">${chart.title}</span>
          <span class="viz-legend">
            <span class="viz-legend-item"><span class="legend-swatch" style="background:var(--accent);opacity:0.35"></span>${chart.areaText || "目標機率區域"}</span>
          </span>
        </div>
        <div class="viz-svg-wrap">
          <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${chart.title}">
            ${shadedPaths}
            <line x1="${padL}" y1="${baseY}" x2="${W - padR}" y2="${baseY}" stroke="var(--hairline-strong)" stroke-width="1.2" />
            <line x1="${xMap(0).toFixed(1)}" y1="${padT}" x2="${xMap(0).toFixed(1)}" y2="${baseY}" stroke="var(--hairline-strong)" stroke-width="1" stroke-dasharray="3 3" />
            <path d="${curveD}" fill="none" stroke="var(--ink-primary)" stroke-width="2" stroke-linecap="round" />
            <text x="${xMap(0).toFixed(1)}" y="${baseY + 34}" text-anchor="middle" font-size="11" fill="var(--ink-muted)" font-family="var(--font-mono)">0 (μ)</text>
            ${markerSvg}
          </svg>
        </div>
      </div>`;
  }

  function renderHypothesisSVG(chart) {
    const W = 640, H = 196;
    const padL = 28, padR = 28, padT = 22, baseY = 148;
    const zMin = -3.6, zMax = 3.6;
    const xMap = (z) => padL + ((z - zMin) / (zMax - zMin)) * (W - padL - padR);
    const yMap = (y) => baseY - (y / 0.42) * (baseY - padT);

    const curvePts = buildCurvePoints(zMin, zMax, xMap, yMap, 120);
    const curveD = "M " + curvePts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join(" L ");

    let rejPaths = "";
    const crits = [];
    if (chart.tail === "right") {
      rejPaths = `<path d="${buildAreaPath(chart.crit, zMax, xMap, yMap, baseY)}" fill="var(--crimson)" fill-opacity="0.24" />`;
      crits.push(chart.crit);
    } else if (chart.tail === "left") {
      rejPaths = `<path d="${buildAreaPath(zMin, chart.crit, xMap, yMap, baseY)}" fill="var(--crimson)" fill-opacity="0.24" />`;
      crits.push(chart.crit);
    } else {
      const c = Math.abs(chart.crit);
      rejPaths =
        `<path d="${buildAreaPath(zMin, -c, xMap, yMap, baseY)}" fill="var(--crimson)" fill-opacity="0.24" />` +
        `<path d="${buildAreaPath(c, zMax, xMap, yMap, baseY)}" fill="var(--crimson)" fill-opacity="0.24" />`;
      crits.push(-c, c);
    }

    const critSvg = crits
      .map((c) => {
        const cx = xMap(c);
        const cy = yMap(normalPDF(c));
        return `
          <line x1="${cx.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${baseY}" stroke="var(--crimson)" stroke-width="1.6" stroke-dasharray="4 3" />
          <text x="${cx.toFixed(1)}" y="${baseY + 18}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--crimson)" font-family="var(--font-mono)">${c > 0 ? "+" : ""}${c}</text>`;
      })
      .join("");

    const statClamped = Math.max(-3.45, Math.min(3.45, chart.stat));
    const sx = xMap(statClamped);
    const pinColor = chart.reject ? "var(--crimson)" : "var(--emerald)";
    const statText = chart.statLabel || `${chart.dist} = ${chart.stat}`;
    const anchor = sx > W - 110 ? "end" : sx < 110 ? "start" : "middle";

    return `
      <div class="viz-box">
        <div class="viz-header">
          <span class="viz-title">${chart.title}</span>
          <span class="viz-legend">
            <span class="viz-legend-item"><span class="legend-swatch" style="background:var(--crimson);opacity:0.45"></span>拒絕域</span>
            <span class="viz-legend-item"><span class="legend-swatch" style="background:${pinColor}"></span>檢定統計量（${chart.reject ? "拒絕 H₀" : "不拒絕 H₀"}）</span>
          </span>
        </div>
        <div class="viz-svg-wrap">
          <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${chart.title}">
            ${rejPaths}
            <line x1="${padL}" y1="${baseY}" x2="${W - padR}" y2="${baseY}" stroke="var(--hairline-strong)" stroke-width="1.2" />
            <line x1="${xMap(0).toFixed(1)}" y1="${padT + 14}" x2="${xMap(0).toFixed(1)}" y2="${baseY}" stroke="var(--hairline)" stroke-width="1" stroke-dasharray="3 3" />
            <path d="${curveD}" fill="none" stroke="var(--ink-primary)" stroke-width="2" stroke-linecap="round" />
            ${critSvg}
            <line x1="${sx.toFixed(1)}" y1="22" x2="${sx.toFixed(1)}" y2="${baseY}" stroke="${pinColor}" stroke-width="2.2" />
            <circle cx="${sx.toFixed(1)}" cy="${baseY}" r="4.5" fill="${pinColor}" />
            <text x="${sx.toFixed(1)}" y="15" text-anchor="${anchor}" font-size="11.5" font-weight="700" fill="${pinColor}" font-family="var(--font-mono)">${statText}</text>
            <text x="${xMap(0).toFixed(1)}" y="${baseY + 34}" text-anchor="middle" font-size="10.5" fill="var(--ink-muted)" font-family="var(--font-mono)">0</text>
          </svg>
        </div>
      </div>`;
  }

  function renderCISVG(chart) {
    const W = 640, H = 112;
    const padL = 46, padR = 46, axisY = 62;
    const vals = [chart.low, chart.est, chart.high];
    if (typeof chart.claim === "number") vals.push(chart.claim);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = Math.max(maxV - minV, 1e-6);
    const dMin = minV - span * 0.2;
    const dMax = maxV + span * 0.2;
    const xMap = (v) => padL + ((v - dMin) / (dMax - dMin)) * (W - padL - padR);
    const fmt = (v) => {
      const s = Math.abs(v) >= 100 ? v.toLocaleString("en-US", { maximumFractionDigits: 2 }) : v.toString();
      return chart.prefix ? `${chart.unit}${s}` : `${s}${chart.unit}`;
    };

    const xLow = xMap(chart.low);
    const xEst = xMap(chart.est);
    const xHigh = xMap(chart.high);

    let claimSvg = "";
    if (typeof chart.claim === "number") {
      const xClaim = xMap(chart.claim);
      const inside = chart.claim >= chart.low && chart.claim <= chart.high;
      const color = inside ? "var(--emerald)" : "var(--crimson)";
      const anchor = xClaim > W - 120 ? "end" : xClaim < 120 ? "start" : "middle";
      claimSvg = `
        <line x1="${xClaim.toFixed(1)}" y1="22" x2="${xClaim.toFixed(1)}" y2="${axisY + 12}" stroke="${color}" stroke-width="2" stroke-dasharray="4 2" />
        <polygon points="${xClaim.toFixed(1)},${axisY - 12} ${(xClaim - 5).toFixed(1)},${axisY - 20} ${(xClaim + 5).toFixed(1)},${axisY - 20}" fill="${color}" />
        <text x="${xClaim.toFixed(1)}" y="15" text-anchor="${anchor}" font-size="11" font-weight="700" fill="${color}">${chart.claimLabel || fmt(chart.claim)}</text>`;
    }

    return `
      <div class="viz-box">
        <div class="viz-header">
          <span class="viz-title">${chart.title}</span>
          <span class="viz-legend">
            <span class="viz-legend-item"><span class="legend-swatch" style="background:var(--accent)"></span>信賴區間</span>
          </span>
        </div>
        <div class="viz-svg-wrap">
          <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${chart.title}">
            <line x1="${padL - 12}" y1="${axisY}" x2="${W - padR + 12}" y2="${axisY}" stroke="var(--hairline-strong)" stroke-width="1.4" />
            <rect x="${xLow.toFixed(1)}" y="${axisY - 7}" width="${Math.max(4, xHigh - xLow).toFixed(1)}" height="14" rx="7" fill="var(--accent)" fill-opacity="0.22" stroke="var(--accent)" stroke-width="1.8" />
            <circle cx="${xEst.toFixed(1)}" cy="${axisY}" r="5" fill="var(--accent)" />
            <text x="${xLow.toFixed(1)}" y="${axisY + 26}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--ink-secondary)" font-family="var(--font-mono)">${fmt(chart.low)}</text>
            <text x="${xEst.toFixed(1)}" y="${axisY - 15}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--accent)" font-family="var(--font-mono)">點估計 ${fmt(chart.est)}</text>
            <text x="${xHigh.toFixed(1)}" y="${axisY + 26}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--ink-secondary)" font-family="var(--font-mono)">${fmt(chart.high)}</text>
            ${claimSvg}
          </svg>
        </div>
      </div>`;
  }

  function renderCompareBarsSVG(chart) {
    const W = 640, H = 186;
    const renderPanel = (bars, offsetX, panelW, panelTitle, isCount) => {
      const padT = 30, baseY = 152, maxH = 98;
      const maxVal = Math.max(...bars.map((b) => b.value), 0.1);
      const step = panelW / bars.length;
      const barW = Math.min(34, step * 0.62);
      const rects = bars
        .map((b, idx) => {
          const bh = (b.value / maxVal) * maxH;
          const bx = offsetX + idx * step + (step - barW) / 2;
          const by = baseY - bh;
          const valLbl = isCount ? `${b.value}` : b.value.toFixed(2);
          return `
            <rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1, bh).toFixed(1)}" rx="4" fill="var(--accent)" fill-opacity="0.72" />
            ${b.value > 0 ? `<text x="${(bx + barW / 2).toFixed(1)}" y="${(by - 5).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="var(--ink-muted)" font-family="var(--font-mono)">${valLbl}</text>` : ""}
            <text x="${(bx + barW / 2).toFixed(1)}" y="${baseY + 16}" text-anchor="middle" font-size="10.5" fill="var(--ink-secondary)" font-family="var(--font-mono)">${b.label}</text>`;
        })
        .join("");

      return `
        <text x="${(offsetX + panelW / 2).toFixed(1)}" y="16" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--ink-secondary)">${panelTitle}</text>
        <line x1="${offsetX}" y1="${baseY}" x2="${offsetX + panelW}" y2="${baseY}" stroke="var(--hairline-strong)" stroke-width="1.2" />
        ${rects}`;
    };

    return `
      <div class="viz-box">
        <div class="viz-header">
          <span class="viz-title">${chart.title}</span>
        </div>
        <div class="viz-svg-wrap">
          <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${chart.title}">
            ${renderPanel(chart.leftBars, 16, 286, chart.leftTitle, false)}
            <line x1="320" y1="16" x2="320" y2="168" stroke="var(--hairline)" stroke-width="1" stroke-dasharray="4 4" />
            ${renderPanel(chart.rightBars, 338, 286, chart.rightTitle, Boolean(chart.rightIsCount))}
          </svg>
        </div>
      </div>`;
  }

  function renderScatterSVG(chart) {
    const W = 640, H = 228;
    const padL = 56, padR = 26, padT = 20, padB = 42;
    const pts = chart.points || [];
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const xMinRaw = Math.min(...xs), xMaxRaw = Math.max(...xs);
    const yMinRaw = Math.min(...ys), yMaxRaw = Math.max(...ys);
    const xSpan = Math.max(xMaxRaw - xMinRaw, 1e-6);
    const ySpan = Math.max(yMaxRaw - yMinRaw, 1e-6);
    const xMin = xMinRaw - xSpan * 0.12;
    const xMax = xMaxRaw + xSpan * 0.12;
    const yMin = yMinRaw - ySpan * 0.14;
    const yMax = yMaxRaw + ySpan * 0.14;

    const xMap = (x) => padL + ((x - xMin) / (xMax - xMin)) * (W - padL - padR);
    const yMap = (y) => (H - padB) - ((y - yMin) / (yMax - yMin)) * (H - padT - padB);

    // 4 clean gridlines on X and Y
    let gridSvg = "";
    for (let i = 0; i <= 4; i++) {
      const xv = xMin + ((xMax - xMin) * i) / 4;
      const yv = yMin + ((yMax - yMin) * i) / 4;
      const gx = xMap(xv);
      const gy = yMap(yv);
      gridSvg += `<line x1="${gx.toFixed(1)}" y1="${padT}" x2="${gx.toFixed(1)}" y2="${H - padB}" stroke="var(--hairline)" stroke-width="1" />`;
      gridSvg += `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}" stroke="var(--hairline)" stroke-width="1" />`;
      const xLbl = Math.abs(xMax) < 10 ? xv.toFixed(1) : Math.round(xv).toString();
      const yLbl = Math.abs(yMax) < 15 ? yv.toFixed(1) : Math.round(yv).toString();
      gridSvg += `<text x="${gx.toFixed(1)}" y="${H - padB + 16}" text-anchor="middle" font-size="10" fill="var(--ink-muted)" font-family="var(--font-mono)">${xLbl}</text>`;
      gridSvg += `<text x="${padL - 8}" y="${(gy + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--ink-muted)" font-family="var(--font-mono)">${yLbl}</text>`;
    }

    // Optional regression line
    let regSvg = "";
    if (chart.reg) {
      const { a, b } = chart.reg;
      const x1 = xMinRaw, x2 = xMaxRaw;
      const y1 = a + b * x1, y2 = a + b * x2;
      regSvg = `<line x1="${xMap(x1).toFixed(1)}" y1="${yMap(y1).toFixed(1)}" x2="${xMap(x2).toFixed(1)}" y2="${yMap(y2).toFixed(1)}" stroke="var(--crimson)" stroke-width="2" stroke-dasharray="6 4" />`;
    }

    const dotsSvg = pts
      .map(([x, y]) => `<circle cx="${xMap(x).toFixed(1)}" cy="${yMap(y).toFixed(1)}" r="4.8" fill="var(--accent)" fill-opacity="0.88" stroke="var(--bg-surface)" stroke-width="1.5" />`)
      .join("");

    return `
      <div class="viz-box">
        <div class="viz-header">
          <span class="viz-title">${chart.title}</span>
          <span class="viz-legend">
            <span class="viz-legend-item"><span class="legend-swatch" style="background:var(--accent);border-radius:50%"></span>樣本觀測值 (n=${pts.length})</span>
            ${chart.reg ? `<span class="viz-legend-item"><span class="legend-swatch" style="background:var(--crimson)"></span>${chart.reg.label || "迴歸直線"}</span>` : ""}
          </span>
        </div>
        <div class="viz-svg-wrap">
          <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${chart.title}">
            ${gridSvg}
            <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="var(--hairline-strong)" stroke-width="1.4" />
            <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="var(--hairline-strong)" stroke-width="1.4" />
            ${regSvg}
            ${dotsSvg}
            <text x="${((padL + W - padR) / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--ink-secondary)">${chart.xLabel || "X"}</text>
            <text x="15" y="${((padT + H - padB) / 2).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--ink-secondary)" transform="rotate(-90 15 ${((padT + H - padB) / 2).toFixed(1)})">${chart.yLabel || "Y"}</text>
          </svg>
        </div>
      </div>`;
  }

  function renderChart(chart) {
    if (!chart) return "";
    if (chart.type === "normal") return renderNormalSVG(chart);
    if (chart.type === "hypothesis") return renderHypothesisSVG(chart);
    if (chart.type === "ci") return renderCISVG(chart);
    if (chart.type === "compareBars") return renderCompareBarsSVG(chart);
    if (chart.type === "scatter") return renderScatterSVG(chart);
    return "";
  }

  /* ------------------------------------------------------------------------
     Question Page Markup Builder (Shared by Live View & Print-All View)
     ------------------------------------------------------------------------ */
  function buildQuestionMarkup(q, pageNum, opts) {
    const isPrint = opts && opts.forPrint;
    const isReview = state.review.has(q.id);
    const hideSolution = !isPrint && state.selfTest && !state.revealedIds.has(q.id);
    const sourceClass = q.source === "both" ? "badge-source-both" : "badge-source-diff";

    const subHtml = q.subquestions
      ? `<ul class="q-sublist">${q.subquestions
          .map((s) => `<li><span class="sub-key">${s.key}</span><span>${s.text}</span></li>`)
          .join("")}</ul>`
      : "";

    const rawChipsHtml = q.rawChips
      ? `<div class="data-box">
           <div class="data-box-caption">${q.rawChips.caption}</div>
           <div class="data-chips">${q.rawChips.items.map((v) => `<span class="data-chip">${v}</span>`).join("")}</div>
         </div>`
      : "";

    const rawTableHtml = q.rawTable
      ? `<div class="data-box">
           <div class="data-box-caption">${q.rawTable.caption}</div>
           <table class="data-table">
             <thead><tr>${q.rawTable.headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead>
             <tbody>${q.rawTable.rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody>
           </table>
         </div>`
      : "";

    const givenHtml = q.given
      ? `<div class="given-strip">${q.given.map((g) => `<span class="given-pill">${g}</span>`).join("")}</div>`
      : "";

    const solutionInner = hideSolution
      ? `<div class="solution-hidden-panel">
           <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
             <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"></path>
             <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"></path>
             <line x1="1" y1="1" x2="23" y2="23"></line>
           </svg>
           <p>自我測驗模式已隱藏詳解，建議先動筆計算後再展開核對。</p>
           <button type="button" class="reveal-btn" data-action="reveal">
             <span>顯示本題完整詳解</span>
             <kbd style="background:rgba(255,255,255,0.18);border-color:transparent;color:inherit">Space</kbd>
           </button>
         </div>`
      : `${
          q.formula
            ? `<div class="formula-banner">
                 <span class="formula-banner-label">核心公式</span>
                 <div class="formula-banner-math">${q.formula}</div>
               </div>`
            : ""
        }
         ${renderChart(q.chart)}
         <div class="steps-stack">
           ${q.steps
             .map(
               (st, idx) => `
                 <section class="step-block">
                   <h3 class="step-title"><span class="step-index">STEP ${idx + 1}</span><span>${st.title}</span></h3>
                   <div class="step-body">${st.html}</div>
                 </section>`
             )
             .join("")}
         </div>
         <div class="answer-callout">
           <div class="answer-callout-head">
             <span class="answer-callout-title">
               <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>
               最終解答（已核對附錄 D）
             </span>
           </div>
           <div class="answer-callout-body">${q.answer}</div>
         </div>
         ${q.tip ? `<div class="exam-tip"><strong>考場提醒：</strong>${q.tip}</div>` : ""}`;

    return `
      <section class="sheet-card">
        <div class="q-meta-row">
          <div class="q-badges">
            <span class="badge badge-chapter">第 ${q.chapter} 章 · 第 ${pageNum} / ${QUESTIONS.length} 頁</span>
            <span class="badge ${sourceClass}">${q.sourceLabel}</span>
            <span class="badge badge-page">課本 ${q.page}</span>
          </div>
          ${
            !isPrint
              ? `<button type="button" class="review-btn ${isReview ? "is-review" : ""}" data-action="toggle-review" aria-pressed="${isReview}">
                   <svg width="15" height="15" viewBox="0 0 24 24" fill="${isReview ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                     <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
                   </svg>
                   <span>${isReview ? "已標記待複習" : "標記待複習"}</span>
                 </button>`
              : ""
          }
        </div>
        <div class="q-header-line">
          <span class="q-num-badge">Ch.${q.chapter} #${q.number}</span>
          <h1 class="q-topic-title">${q.title}</h1>
        </div>
        <div class="q-statement">
          <p>${q.statement}</p>
          ${subHtml}
        </div>
        ${rawChipsHtml}
        ${rawTableHtml}
        ${givenHtml}
      </section>

      <section class="sheet-card solution-card">
        <div class="solution-header">
          <h2 class="section-heading">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>
            </svg>
            <span>詳解與推導過程</span>
          </h2>
          ${
            !isPrint && state.selfTest && !hideSolution
              ? `<button type="button" class="filter-chip" data-action="hide">重新遮蓋詳解</button>`
              : ""
          }
        </div>
        ${solutionInner}
      </section>`;
  }

  /* ------------------------------------------------------------------------
     Render Active Page & Navigation Controls
     ------------------------------------------------------------------------ */
  function renderCurrentPage(scrollTop) {
    const q = QUESTIONS[state.index];
    if (!q) return;

    // Re-trigger smooth subtle page enter animation
    el.questionPage.style.animation = "none";
    el.questionPage.innerHTML = buildQuestionMarkup(q, state.index + 1, { forPrint: false });
    renderMath(el.questionPage);
    requestAnimationFrame(() => {
      el.questionPage.style.animation = "";
    });

    // Update topbar & bottom navigation
    const ratio = (state.index + 1) / QUESTIONS.length;
    el.progressFill.style.transform = `scaleX(${ratio.toFixed(4)})`;
    el.pageFraction.textContent = `${state.index + 1} / ${QUESTIONS.length}`;
    el.pageChapterTag.textContent = `第 ${q.chapter} 章 · #${q.number}`;

    el.chapterPills.forEach((pill) => {
      pill.classList.toggle("is-active", Number(pill.dataset.chapter) === q.chapter);
    });

    const prevQ = QUESTIONS[state.index - 1];
    const nextQ = QUESTIONS[state.index + 1];
    el.prevBtn.disabled = !prevQ;
    el.nextBtn.disabled = !nextQ;
    el.prevLabel.textContent = prevQ ? `Ch.${prevQ.chapter} #${prevQ.number}` : "已是第一題";
    el.nextLabel.textContent = nextQ ? `Ch.${nextQ.chapter} #${nextQ.number}` : "已是最後一題";

    updateReviewCounter();
    syncHash(q.id);
    if (state.drawerOpen) renderDrawerList();

    if (scrollTop) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function updateReviewCounter() {
    const count = state.review.size;
    el.reviewCount.textContent = `待複習 ${count}`;
    el.reviewChip.classList.toggle("has-items", count > 0);
    if (el.reviewFilterChip) {
      el.reviewFilterChip.textContent = `待複習 (${count})`;
    }
  }

  function syncHash(id) {
    if (window.location.hash !== `#${id}`) {
      history.replaceState(null, "", `#${id}`);
    }
  }

  function goToIndex(idx, scrollTop = true) {
    if (idx < 0 || idx >= QUESTIONS.length) return;
    state.index = idx;
    renderCurrentPage(scrollTop);
  }

  function goToChapter(chapterNum) {
    const idx = QUESTIONS.findIndex((q) => q.chapter === chapterNum);
    if (idx !== -1) goToIndex(idx, true);
  }

  function syncFromHash() {
    const hash = window.location.hash.replace(/^#/, "");
    const idx = QUESTIONS.findIndex((q) => q.id === hash);
    if (idx !== -1 && idx !== state.index) {
      state.index = idx;
      renderCurrentPage(true);
    }
  }

  /* ------------------------------------------------------------------------
     Drawer Index
     ------------------------------------------------------------------------ */
  function openDrawer() {
    state.drawerOpen = true;
    renderDrawerList();
    el.drawerBackdrop.hidden = false;
    el.indexDrawer.setAttribute("aria-hidden", "false");
    el.drawerToggle.setAttribute("aria-expanded", "true");
    requestAnimationFrame(() => {
      el.drawerBackdrop.classList.add("is-open");
      el.indexDrawer.classList.add("is-open");
    });
  }

  function closeDrawer() {
    state.drawerOpen = false;
    el.drawerBackdrop.classList.remove("is-open");
    el.indexDrawer.classList.remove("is-open");
    el.indexDrawer.setAttribute("aria-hidden", "true");
    el.drawerToggle.setAttribute("aria-expanded", "false");
    setTimeout(() => {
      if (!state.drawerOpen) el.drawerBackdrop.hidden = true;
    }, 260);
  }

  function renderDrawerList() {
    const filtered = QUESTIONS.map((q, idx) => ({ q, idx })).filter(({ q }) => {
      if (state.drawerFilter === "all") return true;
      if (state.drawerFilter === "review") return state.review.has(q.id);
      if (state.drawerFilter === "diff") return q.source !== "both";
      return q.chapter === Number(state.drawerFilter);
    });

    if (filtered.length === 0) {
      const emptyMsg =
        state.drawerFilter === "review"
          ? "目前尚未標記任何待複習題目。可在各題右上角點擊「標記待複習」或按 R 鍵加入。"
          : "此篩選條件目前沒有題目。";
      el.drawerList.innerHTML = `<p style="padding:24px 14px;text-align:center;color:var(--ink-muted);font-size:0.86rem;line-height:1.6;">${emptyMsg}</p>`;
      return;
    }

    let html = "";
    let lastCh = null;
    for (const { q, idx } of filtered) {
      if (q.chapter !== lastCh) {
        lastCh = q.chapter;
        html += `<div class="drawer-group-label">${CHAPTERS[q.chapter].name}</div>`;
      }
      const isCurr = idx === state.index;
      const isRev = state.review.has(q.id);
      const diffNote = q.source !== "both" ? ` · <span style="color:var(--amber)">${q.sourceLabel.split("（")[0]}</span>` : "";
      html += `
        <button type="button" class="drawer-item ${isCurr ? "is-current" : ""} ${isRev ? "is-review" : ""}" data-idx="${idx}">
          <span class="drawer-item-num">Ch.${q.chapter} #${q.number}</span>
          <span class="drawer-item-body">
            <span class="drawer-item-title">${q.title}</span>
            <span class="drawer-item-meta">第 ${idx + 1} 頁 · ${q.page}${diffNote}</span>
          </span>
          <span class="drawer-review-flag" aria-hidden="true">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="${isRev ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>
          </span>
        </button>`;
    }

    el.drawerList.innerHTML = html;
    renderMath(el.drawerList);
    const currentItem = el.drawerList.querySelector(".drawer-item.is-current");
    if (currentItem) currentItem.scrollIntoView({ block: "nearest" });
  }

  /* ------------------------------------------------------------------------
     Self-Test & Review Flag Controls
     ------------------------------------------------------------------------ */
  function toggleSelfTest() {
    state.selfTest = !state.selfTest;
    state.revealedIds.clear();
    el.selfTestToggle.setAttribute("aria-pressed", String(state.selfTest));
    el.selfTestToggle.querySelector(".btn-label").textContent = state.selfTest ? "自我測驗中" : "詳解顯示中";
    renderCurrentPage(false);
  }

  function toggleReviewCurrent() {
    const q = QUESTIONS[state.index];
    if (!q) return;
    if (state.review.has(q.id)) {
      state.review.delete(q.id);
    } else {
      state.review.add(q.id);
    }
    saveReview();
    renderCurrentPage(false);
  }

  /* ------------------------------------------------------------------------
     Print All Questions (Literally 1 Question Per Physical Page)
     ------------------------------------------------------------------------ */
  function prepareAndPrintAll() {
    el.printAllContainer.innerHTML = QUESTIONS.map(
      (q, i) => `<article class="print-sheet">${buildQuestionMarkup(q, i + 1, { forPrint: true })}</article>`
    ).join("");
    renderMath(el.printAllContainer);
    setTimeout(() => {
      window.print();
    }, 120);
  }

  /* ------------------------------------------------------------------------
     Touch Swipe Navigation (Mobile)
     ------------------------------------------------------------------------ */
  function bindSwipe() {
    let startX = 0, startY = 0, tracking = false;
    el.stage.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches.length !== 1) return;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        tracking = true;
      },
      { passive: true }
    );

    el.stage.addEventListener(
      "touchend",
      (e) => {
        if (!tracking || e.changedTouches.length !== 1) return;
        tracking = false;
        const dx = e.changedTouches[0].clientX - startX;
        const dy = e.changedTouches[0].clientY - startY;
        if (Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 1.6) {
          if (dx < 0) goToIndex(state.index + 1, true);
          else goToIndex(state.index - 1, true);
        }
      },
      { passive: true }
    );
  }

  /* ------------------------------------------------------------------------
     Event Bindings & Initialization
     ------------------------------------------------------------------------ */
  function bindEvents() {
    el.prevBtn.addEventListener("click", () => goToIndex(state.index - 1, true));
    el.nextBtn.addEventListener("click", () => goToIndex(state.index + 1, true));
    el.selfTestToggle.addEventListener("click", toggleSelfTest);
    el.themeToggle.addEventListener("click", toggleTheme);
    el.printBtn.addEventListener("click", prepareAndPrintAll);

    el.drawerToggle.addEventListener("click", () => (state.drawerOpen ? closeDrawer() : openDrawer()));
    el.openIndexFromFooter.addEventListener("click", openDrawer);
    el.drawerClose.addEventListener("click", closeDrawer);
    el.drawerBackdrop.addEventListener("click", closeDrawer);
    el.reviewChip.addEventListener("click", () => {
      state.drawerFilter = "review";
      el.filterChips.forEach((c) => c.classList.toggle("is-active", c.dataset.filter === "review"));
      openDrawer();
    });

    el.chapterPills.forEach((pill) => {
      pill.addEventListener("click", () => goToChapter(Number(pill.dataset.chapter)));
    });

    el.filterChips.forEach((chip) => {
      chip.addEventListener("click", () => {
        state.drawerFilter = chip.dataset.filter;
        el.filterChips.forEach((c) => c.classList.toggle("is-active", c === chip));
        renderDrawerList();
      });
    });

    el.drawerList.addEventListener("click", (e) => {
      const btn = e.target.closest(".drawer-item");
      if (!btn) return;
      goToIndex(Number(btn.dataset.idx), true);
      closeDrawer();
    });

    el.questionPage.addEventListener("click", (e) => {
      const actionEl = e.target.closest("[data-action]");
      if (!actionEl) return;
      const act = actionEl.dataset.action;
      const q = QUESTIONS[state.index];
      if (!q) return;
      if (act === "toggle-review") {
        toggleReviewCurrent();
      } else if (act === "reveal") {
        state.revealedIds.add(q.id);
        renderCurrentPage(false);
      } else if (act === "hide") {
        state.revealedIds.delete(q.id);
        renderCurrentPage(false);
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
      if (e.key === "Escape" && state.drawerOpen) {
        closeDrawer();
        return;
      }
      if (state.drawerOpen) return;

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        goToIndex(state.index - 1, true);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        goToIndex(state.index + 1, true);
      } else if (e.key === " ") {
        e.preventDefault();
        const q = QUESTIONS[state.index];
        if (!state.selfTest) {
          toggleSelfTest();
        } else if (state.revealedIds.has(q.id)) {
          state.revealedIds.delete(q.id);
          renderCurrentPage(false);
        } else {
          state.revealedIds.add(q.id);
          renderCurrentPage(false);
        }
      } else if (e.key.toLowerCase() === "r" || e.key.toLowerCase() === "m") {
        toggleReviewCurrent();
      }
    });

    window.addEventListener("hashchange", syncFromHash);
    window.addEventListener("beforeprint", () => {
      if (!el.printAllContainer.children.length) {
        el.printAllContainer.innerHTML = QUESTIONS.map(
          (q, i) => `<article class="print-sheet">${buildQuestionMarkup(q, i + 1, { forPrint: true })}</article>`
        ).join("");
        renderMath(el.printAllContainer);
      }
    });

    bindSwipe();
  }

  function init() {
    initTheme();
    bindEvents();

    const hash = window.location.hash.replace(/^#/, "");
    const initialIdx = QUESTIONS.findIndex((q) => q.id === hash);
    state.index = initialIdx !== -1 ? initialIdx : 0;
    renderCurrentPage(false);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
