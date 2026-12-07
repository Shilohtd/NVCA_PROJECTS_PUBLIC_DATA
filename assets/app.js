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
  // One data file. A failed or stalled request is retried once and never cached, so a bad connection
  // cannot leave a page stuck on "Loading": the caller gets an error naming the file.
  async function load(slug) {
    if (!cache[slug]) {
      const get = async () => {
        const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 30000);
        try {
          const r = await fetch(`data/${slug}.json`, { signal: ctl.signal });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return await r.json();
        } finally { clearTimeout(timer); }
      };
      cache[slug] = get().catch(get).catch(e => { delete cache[slug]; throw new Error(`data/${slug}.json did not load (${e.name === "AbortError" ? "timed out" : e.message})`); });
    }
    return cache[slug];
  }
  const failed = e => `<p class="none">Could not load this: ${esc(e.message)}. <a href="javascript:location.reload()">Reload</a></p>`;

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

  // Search, filter and sort for a subject page (v=lobbying, v=holdings): one search box over every table on the page,
  // a lobbying-shop filter where the tables have that column, jump links to each table, and click-to-sort headers.
  function enhance(main, q0) {
    const secs = [...main.querySelectorAll("section")].filter(x => x.querySelector("table"));
    if (!secs.length) return;
    const shops = new Map();   // key -> name as first shown (the tables spell and case shop names differently)
    const skey = x => x.toLowerCase().split(" (")[0].replace(/[^a-z0-9]+/g, " ").trim();
    secs.forEach(sec => {
      const ths = [...sec.querySelectorAll("th")];
      const si = ths.findIndex(th => th.textContent === "Lobbying shop");
      const trs = [...sec.querySelectorAll("tbody tr")];
      sec._n = trs.length;
      trs.forEach(tr => { tr._t = tr.textContent.toLowerCase(); if (si >= 0) { const nm = tr.children[si].textContent; tr._s = skey(nm); if (!shops.has(tr._s)) shops.set(tr._s, nm); } });
      ths.forEach((th, j) => {
        th.classList.add("sortable"); th.title = "Sort";
        th.addEventListener("click", () => {
          const dir = th._d = -(th._d || -1), body = sec.querySelector("tbody");
          const key = tr => { const v = tr.children[j].textContent.trim(), n = parseFloat(v.replace(/[$,]/g, "")); return /^\$?[\d,.]+$/.test(v) && !isNaN(n) ? n : v.toLowerCase(); };
          [...body.children].sort((a, b) => { const x = key(a), y = key(b); if (x === "" || y === "") return x === y ? 0 : x === "" ? 1 : -1;   // blanks always last
            return (typeof x === typeof y ? (x < y ? -1 : x > y ? 1 : 0) : (typeof x === "number" ? -1 : 1)) * dir; }).forEach(tr => body.appendChild(tr));
          ths.forEach(o => o.removeAttribute("data-sort")); th.dataset.sort = dir > 0 ? "up" : "down";
        });
      });
    });
    const bar = document.createElement("div");
    bar.className = "controls viewbar";
    bar.innerHTML = `<input id="vq" type="search" placeholder="Search this page: a lobbyist, shop, issue or office" value="${esc(q0)}">`
      + (shops.size > 1 ? `<select id="vs"><option value="">All lobbying shops (${shops.size})</option>${[...shops].sort((a, b) => a[1].localeCompare(b[1])).map(([k, nm]) => `<option value="${esc(k)}">${esc(nm)}</option>`).join("")}</select>` : "")
      + `<button id="vx" type="button" hidden>Clear</button><span class="count" id="vc"></span>`
      + (secs.length > 1 ? `<span class="jump">Jump to: ${secs.map(x => `<a href="javascript:void 0" data-j="${x.id}">${esc(x.querySelector("h3").firstChild.textContent.trim())}</a>`).join(" · ")}</span>` : "");
    main.prepend(bar);
    const vq = $("#vq"), vs = $("#vs"), vx = $("#vx"), vc = $("#vc");
    const apply = () => {
      const words = vq.value.toLowerCase().split(/\s+/).filter(Boolean), shop = vs ? vs.value : "";
      let hit = 0, all = 0;
      secs.forEach(sec => {
        let k = 0;
        sec.querySelectorAll("tbody tr").forEach(tr => {
          const ok = words.every(w => tr._t.includes(w)) && (!shop || tr._s === undefined || tr._s === shop);
          tr.hidden = !ok; if (ok) k++;
        });
        hit += k; all += sec._n;
        sec.querySelector("h3 .see").textContent = k === sec._n ? `${k} row${k === 1 ? "" : "s"}` : `${k} of ${sec._n} rows`;
        sec.querySelector(".wrap").hidden = !k;
        let none = sec.querySelector(".nomatch"); if (!none) { none = document.createElement("p"); none.className = "none nomatch"; none.textContent = "No rows match."; sec.appendChild(none); }
        none.hidden = !!k;
      });
      const on = words.length || shop;
      vx.hidden = !on; vc.textContent = on ? `${hit} of ${all} rows match` : "";
    };
    vq.addEventListener("input", apply); if (vs) vs.addEventListener("change", apply);
    vx.addEventListener("click", () => { vq.value = ""; if (vs) vs.value = ""; apply(); vq.focus(); });
    bar.querySelectorAll("[data-j]").forEach(a => a.addEventListener("click", () => document.getElementById(a.dataset.j).scrollIntoView()));
    // "N named" on a shop row stays on this page: it filters every table to that shop and jumps to its lobbyists.
    main.querySelectorAll("tbody a").forEach(a => {
      const tr = a.closest("tr"), target = secs.find(x => x.id.startsWith("sec-lobbyists"));
      if (vs && tr._s !== undefined && target && /#t=lobbyists/.test(a.getAttribute("href") || "")) a.addEventListener("click", ev => { ev.preventDefault(); vs.value = tr._s; apply(); target.scrollIntoView(); });
    });
    apply();
  }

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
    // v=lobbying or v=holdings narrows the firm file to that subject's tabs (the Lobbying and Public Holdings monitors link this way).
    const VIEWS = { lobbying: ["Lobbying", /^lobby/, "Federal lobbying registrations, named lobbyists and issues, from LDA filings"], holdings: ["Public filings", /^public-filings/, "13F holdings and other public-company filings, from SEC EDGAR"] };
    const view = VIEWS[p.v];
    if (view) {
      // Its own page: the subject as the title, no tab strip, no picker, one link back to the whole firm file.
      document.title = `${names.join(" and ")}: ${view[0]}`;
      const h = $("header"); if (h) h.innerHTML = `<div class="crumb"><a href="../">NVCA public data</a></div><h1>${esc(names.join(" and "))}: ${esc(view[0])}</h1><p class="sub">${esc(view[2])}${p.m ? ", as of " + esc(p.m) : ""}. <a href="#firm=${encodeURIComponent(p.firm)}${p.m ? "&m=" + encodeURIComponent(p.m) : ""}">Whole firm file</a></p>`;
      const nav = $(".tabs"); if (nav) nav.remove();
      html = "";
    }
    for (const t of M.tabs.filter(t => t.card && (!view || view[1].test(t.slug)))) {
      if (!t.month) { picked.push(t); continue; }
      if (seen.has(t.card)) continue;
      const same = M.tabs.filter(x => x.card === t.card && x.month);
      picked.push(same.find(x => x.month === p.m) || same[0]); seen.add(t.card);
    }
    // All of the firm's tabs are requested at once (the largest is over 1 MB); one that fails shows its error in place.
    const got = await Promise.all(picked.map(t => load(t.slug).catch(e => e)));
    for (const [k, t] of picked.entries()) {
      const d = got[k];
      if (d instanceof Error) { html += `<section><h3>${esc(t.card)}</h3>${failed(d)}</section>`; continue; }
      const fi = d.header.indexOf(t.firm), mi = d.header.indexOf("Month");
      let rows = d.rows.filter(r => set.has(txt(r[fi + 1])));
      if (p.m && t.monthly && mi >= 0) rows = rows.filter(r => txt(r[mi + 1]) === p.m);
      const keep = d.header.map((h, j) => !(view && (j === mi || (j === fi && names.length === 1))));
      html += `<section id="sec-${t.slug}"><h3>${esc(t.card)}${view ? ` <span class="see">${rows.length} row${rows.length === 1 ? "" : "s"}</span>` : ` <a class="see" href="#t=${t.slug}&firm=${encodeURIComponent(names[0])}">open tab</a>`}</h3>`;
      html += rows.length ? `<div class="wrap"><table><thead><tr>${d.header.map((h, j) => keep[j] ? `<th>${esc(h)}</th>` : "").join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.slice(1).map((c, j) => keep[j] ? `<td>${cell(c)}</td>` : "").join("")}</tr>`).join("")}</tbody></table></div>` : `<p class="none">None</p>`;
      html += `</section>`;
    }
    main.innerHTML = (view ? "" : picker) + html;
    if ($("#pick")) $("#pick").addEventListener("change", e => go({ firm: e.target.value, m: p.m }));
    if (view) enhance(main, p.q || "");
    const sec = p.s && [...main.querySelectorAll("section")].find(x => x.id.startsWith("sec-" + p.s));
    if (sec) { sec.scrollIntoView(); return true; }
  }

  async function route() {
    const p = params();
    document.title = M.title;
    try {
      if ("firm" in p && !("t" in p) && M.firm_view) { if (await showFirm(p)) return; }
      else await showTab(p);
    } catch (e) { ($("#main") || app).innerHTML = failed(e); }
    window.scrollTo(0, 0);
  }

  fetch("manifest.json").then(r => r.json()).then(m => {
    M = m;
    document.title = M.title;
    window.addEventListener("hashchange", route);
    route();
  });
})();
