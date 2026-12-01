/* Viewer for one dataset folder: reads ./manifest.json and ./data/<tab>.json.
   Hash parameters:
     #t=<tab>                 open a tab
     &r=<from>-<to>           only those sheet rows (as numbered in the source workbook)
     &firm=<name>             only that firm's rows on the tab
     &crd=<CRD>               only rows for that SEC adviser number
     &q=<text>                search
     #firm=<A>|<B>&m=<YYYY-MM> firm file: every tab's rows for that firm (monthly tabs limited to month m) */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const app = $("#app");
  const cache = {};
  let M = null;
  const PAGE = 200;

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const txt = c => (Array.isArray(c) ? c[0] : c);
  const isUrl = s => /^https?:\/\/\S+$/.test(s);
  function cell(c) {
    if (Array.isArray(c)) {
      const [t, h] = c;
      const ext = /^https?:/.test(h);
      return `<a href="${esc(h)}"${ext ? ' target="_blank" rel="noopener"' : ""}>${esc(t || (ext ? new URL(h).hostname : "Open"))}</a>`;
    }
    if (isUrl(c)) {
      let host = c; try { host = new URL(c).hostname.replace(/^www\./, ""); } catch (e) {}
      return `<a href="${esc(c)}" target="_blank" rel="noopener" title="${esc(c)}">${esc(host)}</a>`;
    }
    return esc(c);
  }
  const params = () => {
    const p = {};
    location.hash.replace(/^#/, "").split("&").forEach(kv => {
      if (!kv) return;
      const i = kv.indexOf("=");
      p[decodeURIComponent(i < 0 ? kv : kv.slice(0, i))] = i < 0 ? "" : decodeURIComponent(kv.slice(i + 1).replace(/\+/g, " "));
    });
    return p;
  };
  const go = p => {
    const h = Object.entries(p).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
    location.hash = h;
  };
  async function load(slug) {
    if (!cache[slug]) cache[slug] = fetch(`data/${slug}.json`).then(r => r.json());
    return cache[slug];
  }

  function firmList() {
    const t = M.tabs.find(t => t.slug === "firms") || M.tabs.find(t => t.firm);
    return t ? load(t.slug).then(d => {
      const i = d.header.indexOf(t.firm);
      return [...new Set(d.rows.map(r => txt(r[i + 1])).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    }) : Promise.resolve([]);
  }

  function shell(active) {
    const tabs = M.tabs.map(t => `<a class="tab${t.slug === active ? " on" : ""}" href="#t=${t.slug}">${esc(t.name)}</a>`).join("");
    const fv = M.firm_view ? `<a class="tab firmtab${active === "@firm" ? " on" : ""}" href="#firm=">Firm file</a>` : "";
    return `<header><div class="crumb"><a href="../">NVCA public data</a></div><h1>${esc(M.title)}</h1><p class="sub">${esc(M.subtitle || "")}</p></header><nav class="tabs">${fv}${tabs}</nav><main id="main"></main>`;
  }

  async function showTab(p) {
    const t = M.tabs.find(x => x.slug === p.t) || M.tabs[0];
    app.innerHTML = shell(t.slug);
    const main = $("#main");
    main.innerHTML = `<p class="loading">Loading ${esc(t.name)}…</p>`;
    const d = await load(t.slug);
    const fi = t.firm ? d.header.indexOf(t.firm) : -1;
    const ci = d.header.indexOf("CRD");
    const mi = d.header.indexOf("Month") >= 0 ? d.header.indexOf("Month") : d.header.indexOf("Run");
    let rows = d.rows;
    const notes = [];
    if (p.r) {
      const [a, b] = p.r.split("-").map(Number);
      rows = rows.filter(r => r[0] >= a && r[0] <= (b || a));
      notes.push(`rows ${a}${b && b !== a ? "–" + b : ""}`);
    }
    if (p.crd && ci >= 0) { rows = rows.filter(r => String(txt(r[ci + 1])) === p.crd); notes.push(`CRD ${p.crd}`); }
    if (p.firm && fi >= 0) { rows = rows.filter(r => txt(r[fi + 1]) === p.firm); notes.push(p.firm); }
    if (p.m && mi >= 0) { rows = rows.filter(r => txt(r[mi + 1]) === p.m); notes.push(p.m); }
    if (p.q) {
      const q = p.q.toLowerCase();
      rows = rows.filter(r => r.slice(1).some(c => String(txt(c)).toLowerCase().includes(q)));
    }
    const months = mi >= 0 ? [...new Set(d.rows.map(r => txt(r[mi + 1])).filter(Boolean))].sort().reverse() : [];
    const page = Math.max(0, Number(p.p || 0));
    const shown = rows.slice(page * PAGE, page * PAGE + PAGE);
    const pages = Math.ceil(rows.length / PAGE);
    const firms = fi >= 0 ? [...new Set(d.rows.map(r => txt(r[fi + 1])).filter(Boolean))].sort((a, b) => a.localeCompare(b)) : [];
    main.innerHTML = `
      <div class="controls">
        <input id="q" type="search" placeholder="Search this tab" value="${esc(p.q || "")}">
        ${fi >= 0 ? `<input id="firm" list="firms" placeholder="Firm" value="${esc(p.firm || "")}"><datalist id="firms">${firms.map(f => `<option value="${esc(f)}">`).join("")}</datalist>` : ""}
        ${months.length > 1 ? `<select id="m"><option value="">All months</option>${months.map(m => `<option${m === p.m ? " selected" : ""}>${esc(m)}</option>`).join("")}</select>` : ""}
        <span class="count">${rows.length.toLocaleString()} of ${d.rows.length.toLocaleString()} rows${notes.length ? ` · ${esc(notes.join(" · "))} <a href="#t=${t.slug}">show all</a>` : ""}</span>
        <a class="dl" href="csv/${t.slug}.csv" download>Download CSV</a>
      </div>
      <div class="wrap"><table><thead><tr>${d.header.map(h => `<th>${esc(h)}</th>`).join("")}</tr></thead>
      <tbody>${shown.map(r => `<tr>${r.slice(1).map((c, j) => `<td${j === fi && M.firm_view ? ' class="firmcell"' : ""}>${j === fi && M.firm_view && txt(c) ? `<a href="#firm=${encodeURIComponent(txt(c))}">${esc(txt(c))}</a>` : cell(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      ${pages > 1 ? `<div class="pager">${page > 0 ? `<a href="#${pq(p, page - 1)}">‹ Previous</a>` : ""}<span>Page ${page + 1} of ${pages}</span>${page < pages - 1 ? `<a href="#${pq(p, page + 1)}">Next ›</a>` : ""}</div>` : ""}`;
    const upd = () => go({ t: t.slug, r: p.r, crd: p.crd, q: $("#q").value, firm: $("#firm") ? $("#firm").value : undefined, m: $("#m") ? $("#m").value : p.m });
    $("#q").addEventListener("change", upd);
    if ($("#firm")) $("#firm").addEventListener("change", upd);
    if ($("#m")) $("#m").addEventListener("change", upd);
  }
  const pq = (p, n) => Object.entries({ ...p, p: n || undefined }).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");

  async function showFirm(p) {
    app.innerHTML = shell("@firm");
    const main = $("#main");
    const names = (p.firm || "").split("|").filter(Boolean);
    const all = await firmList();
    const picker = `<div class="controls"><input id="pick" list="allfirms" placeholder="Type a firm" value="${esc(names.join(" | "))}"><datalist id="allfirms">${all.map(f => `<option value="${esc(f)}">`).join("")}</datalist>
      ${p.m ? `<span class="count">Monthly items limited to ${esc(p.m)} · <a href="#firm=${encodeURIComponent(p.firm)}">all months</a></span>` : ""}</div>`;
    if (!names.length) {
      main.innerHTML = picker + `<p class="hint">Pick a firm to see everything this workbook holds on it: news, team changes, fund filings, Form D detail, lobbying, public filings and its SEC adviser record.</p>`;
      $("#pick").addEventListener("change", e => go({ firm: e.target.value }));
      return;
    }
    main.innerHTML = picker + `<p class="loading">Loading…</p>`;
    const set = new Set(names);
    let html = `<h2 class="firmname">${esc(names.join(" and "))}</h2>`;
    // A dated tab (Form D 2026-11, Lobbyists 2026-11...) counts only for its own month: the one for m, else the newest.
    const picked = [], seen = new Set();
    for (const t of M.tabs.filter(t => t.card)) {
      if (!t.month) { picked.push(t); continue; }
      if (seen.has(t.card)) continue;
      const same = M.tabs.filter(x => x.card === t.card && x.month);
      picked.push(same.find(x => x.month === p.m) || same[0]); seen.add(t.card);
    }
    for (const t of picked) {
      const d = await load(t.slug);
      const fi = d.header.indexOf(t.firm), mi = d.header.indexOf("Month");
      let rows = d.rows.filter(r => set.has(txt(r[fi + 1])));
      if (p.m && t.monthly && mi >= 0) rows = rows.filter(r => txt(r[mi + 1]) === p.m);
      html += `<section><h3>${esc(t.card)} <a class="see" href="#t=${t.slug}&firm=${encodeURIComponent(names[0])}">open tab</a></h3>`;
      html += rows.length ? `<div class="wrap"><table><thead><tr>${d.header.map(h => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.slice(1).map(c => `<td>${cell(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : `<p class="none">None</p>`;
      html += `</section>`;
    }
    main.innerHTML = picker + html;
    $("#pick").addEventListener("change", e => go({ firm: e.target.value, m: p.m }));
  }

  async function route() {
    const p = params();
    if ("firm" in p && !("t" in p) && M.firm_view) await showFirm(p);
    else await showTab(p);
    window.scrollTo(0, 0);
  }

  fetch("manifest.json").then(r => r.json()).then(m => {
    M = m;
    document.title = M.title;
    window.addEventListener("hashchange", route);
    route();
  });
})();
