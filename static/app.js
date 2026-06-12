(() => {
  const $ = (id) => document.getElementById(id);
  const state = { offset: 0, limit: 20, total: 0, metaLoaded: false };

  function present(v) {
    return v === null || v === undefined || v === "" ? "-" : String(v);
  }

  function setHidden(el, hidden) {
    if (!el) return;
    el.hidden = !!hidden;
  }

  function qsFromUI() {
    const p = new URLSearchParams();
    const q = $("q")?.value?.trim();
    if (q) p.set("q", q);
    const vendor = $("vendor")?.value;
    if (vendor) p.set("vendor", vendor);
    const socket = $("socket")?.value;
    if (socket) p.set("socket", socket);
    const arch = $("arch")?.value;
    if (arch) p.set("arch", arch);
    const igpu = $("igpu")?.value;
    if (igpu) p.set("igpu", igpu);
    const minCores = $("minCores")?.value;
    if (minCores) p.set("min_cores", minCores);
    const maxTdp = $("maxTdp")?.value;
    if (maxTdp) p.set("max_tdp", maxTdp);
    p.set("limit", String(state.limit));
    p.set("offset", String(state.offset));
    return p;
  }

  function setMeta() {
    const totalEl = $("total");
    const pageEl = $("page");
    if (totalEl) totalEl.textContent = "总数: " + state.total;
    const cur = Math.floor(state.offset / state.limit) + 1;
    const pages = Math.max(1, Math.ceil(state.total / state.limit));
    if (pageEl) pageEl.textContent = "第 " + cur + " / " + pages + " 页";
  }

  function igpuText(c) {
    if (c.igpu_present === 1) return c.igpu_name ? String(c.igpu_name) : "有";
    if (c.igpu_present === 0) return "无";
    return "未知";
  }

  function buildRow(c) {
    const tr = document.createElement("tr");
    const link = "/cpu/" + c.id;
    tr.innerHTML = `
      <td><a href="${link}">${present(c.vendor)}</a></td>
      <td><a href="${link}">${present(c.model)}</a></td>
      <td>${present(c.microarchitecture)}</td>
      <td>${present(c.socket)}</td>
      <td class="t-right">${present(c.cores)}</td>
      <td class="t-right">${present(c.threads)}</td>
      <td>${igpuText(c)}</td>
      <td class="t-right">${present(c.base_ghz)}</td>
      <td class="t-right">${present(c.boost_ghz)}</td>
      <td class="t-right">${present(c.tdp_w)}</td>
      <td>${present(c.release_date)}</td>
    `;
    return tr;
  }

  function setRows(items) {
    const tbody = $("rows");
    if (!tbody) return;
    tbody.innerHTML = "";
    for (const c of items) tbody.appendChild(buildRow(c));
    setHidden($("empty"), items.length !== 0);
  }

  async function loadMeta() {
    if (state.metaLoaded) return;
    const r = await fetch("/api/v1/meta", { cache: "no-store" });
    const data = await r.json();

    const vendorSel = $("vendor");
    const socketSel = $("socket");
    const archSel = $("arch");

    function fill(sel, items) {
      if (!sel || !Array.isArray(items)) return;
      for (const v of items) {
        const o = document.createElement("option");
        o.value = v;
        o.textContent = v;
        sel.appendChild(o);
      }
    }

    fill(vendorSel, data.vendors);
    fill(socketSel, data.sockets);
    fill(archSel, data.architectures);
    state.metaLoaded = true;
  }

  async function search() {
    const err = $("err");
    setHidden(err, true);
    try {
      const url = "/api/v1/cpus?" + qsFromUI().toString();
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const data = await r.json();
      state.total = data.total || 0;
      setRows(data.items || []);
      setMeta();
    } catch (e) {
      if (err) {
        err.textContent = "加载失败: " + (e && e.message ? e.message : String(e));
        setHidden(err, false);
      }
    }
  }

  function bind() {
    const btn = $("search");
    const input = $("q");
    const prev = $("prev");
    const next = $("next");
    const filters = ["vendor", "socket", "arch", "igpu", "minCores", "maxTdp"].map($).filter(Boolean);

    btn?.addEventListener("click", () => {
      state.offset = 0;
      search();
    });

    input?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        state.offset = 0;
        search();
      }
    });

    prev?.addEventListener("click", () => {
      state.offset = Math.max(0, state.offset - state.limit);
      search();
    });

    next?.addEventListener("click", () => {
      if (state.offset + state.limit < state.total) state.offset += state.limit;
      search();
    });

    for (const el of filters) {
      el.addEventListener("change", () => {
        state.offset = 0;
        search();
      });
    }
  }

  async function boot() {
    if (!$("rows")) return;
    await loadMeta();
    bind();
    await search();
  }

  boot();
})();
