type CpuRow = {
  id: number
  vendor: string
  model: string
  architecture: string | null
  microarchitecture: string | null
  process_nm: number | null
  socket: string | null
  cores: number | null
  threads: number | null
  base_ghz: number | null
  boost_ghz: number | null
  l3_mb: number | null
  tdp_w: number | null
  igpu_present: number | null
  igpu_name: string | null
  igpu_cores: number | null
  igpu_base_mhz: number | null
  igpu_boost_mhz: number | null
  pcie_version: string | null
  pcie_lanes: number | null
  memory_type: string | null
  memory_channels: number | null
  release_date: string | null
  msrp_usd: number | null
  passmark_single: number | null
  passmark_multi: number | null
  cinebench_r23_single: number | null
  cinebench_r23_multi: number | null
  notes: string | null
  created_at_unix: number
  updated_at_unix: number
}

type Env = {
  DB: D1Database
  ASSETS?: Fetcher
  CPUL_ADMIN_TOKEN?: string
}

const ALLOWED_VENDORS = new Set(["Intel", "AMD"])

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS cpu (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vendor TEXT NOT NULL,
  model TEXT NOT NULL,
  architecture TEXT,
  microarchitecture TEXT,
  process_nm INTEGER,
  socket TEXT,
  cores INTEGER,
  threads INTEGER,
  base_ghz REAL,
  boost_ghz REAL,
  l3_mb REAL,
  tdp_w INTEGER,
  igpu_present INTEGER,
  igpu_name TEXT,
  igpu_cores INTEGER,
  igpu_base_mhz INTEGER,
  igpu_boost_mhz INTEGER,
  pcie_version TEXT,
  pcie_lanes INTEGER,
  memory_type TEXT,
  memory_channels INTEGER,
  release_date TEXT,
  msrp_usd REAL,
  passmark_single INTEGER,
  passmark_multi INTEGER,
  cinebench_r23_single INTEGER,
  cinebench_r23_multi INTEGER,
  notes TEXT,
  created_at_unix INTEGER NOT NULL,
  updated_at_unix INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_cpu_vendor_model ON cpu(vendor, model);
CREATE INDEX IF NOT EXISTS idx_cpu_vendor ON cpu(vendor);
CREATE INDEX IF NOT EXISTS idx_cpu_model ON cpu(model);
CREATE INDEX IF NOT EXISTS idx_cpu_socket ON cpu(socket);
CREATE INDEX IF NOT EXISTS idx_cpu_arch ON cpu(architecture);
CREATE INDEX IF NOT EXISTS idx_cpu_cores ON cpu(cores);
CREATE INDEX IF NOT EXISTS idx_cpu_igpu_present ON cpu(igpu_present);
`

const DEMO_CPUS: Array<Partial<CpuRow> & { vendor: string; model: string }> = [
  {
    vendor: "Intel",
    model: "Core i7-12700K",
    architecture: "x86-64",
    microarchitecture: "Alder Lake",
    process_nm: 10,
    socket: "LGA1700",
    cores: 12,
    threads: 20,
    base_ghz: 3.6,
    boost_ghz: 5.0,
    l3_mb: 25,
    tdp_w: 125,
    pcie_version: "5.0",
    pcie_lanes: 20,
    memory_type: "DDR4/DDR5",
    memory_channels: 2,
    release_date: "2021-11",
  },
  {
    vendor: "AMD",
    model: "Ryzen 9 5950X",
    architecture: "x86-64",
    microarchitecture: "Zen 3",
    process_nm: 7,
    socket: "AM4",
    cores: 16,
    threads: 32,
    base_ghz: 3.4,
    boost_ghz: 4.9,
    l3_mb: 64,
    tdp_w: 105,
    pcie_version: "4.0",
    pcie_lanes: 24,
    memory_type: "DDR4",
    memory_channels: 2,
    release_date: "2020-11",
  },
]

let schemaReady: Promise<void> | null = null

function nowUnix(): number {
  return Math.floor(Date.now() / 1000)
}

function htmlEscape(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v)
  return s.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case "&":
        return "&amp;"
      case "<":
        return "&lt;"
      case ">":
        return "&gt;"
      case '"':
        return "&quot;"
      case "'":
        return "&#39;"
      default:
        return ch
    }
  })
}

function present(v: unknown): string {
  return v === null || v === undefined || v === "" ? "-" : String(v)
}

function json(data: unknown, status = 200, headers?: HeadersInit): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...(headers || {}),
    },
  })
}

function textHtml(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  })
}

function isAdmin(request: Request, env: Env): boolean {
  const token = env.CPUL_ADMIN_TOKEN
  if (!token) return false
  return request.headers.get("X-Admin-Token") === token
}

async function ensureSchema(env: Env): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      await env.DB.exec(SCHEMA_SQL)
      const row = (await env.DB.prepare("SELECT COUNT(1) AS c FROM cpu").first()) as { c: number } | null
      const c = row?.c ? Number(row.c) : 0
      if (c === 0) {
        const now = nowUnix()
        const stmts = DEMO_CPUS.map((cpu) => {
          return env.DB.prepare(
            `
            INSERT INTO cpu (
              vendor, model, architecture, microarchitecture, process_nm, socket, cores, threads,
              base_ghz, boost_ghz, l3_mb, tdp_w, igpu_present, igpu_name, igpu_cores, igpu_base_mhz, igpu_boost_mhz,
              pcie_version, pcie_lanes, memory_type, memory_channels, release_date, msrp_usd,
              passmark_single, passmark_multi, cinebench_r23_single, cinebench_r23_multi, notes,
              created_at_unix, updated_at_unix
            ) VALUES (
              ?, ?, ?, ?, ?, ?, ?, ?,
              ?, ?, ?, ?, ?, ?, ?, ?, ?,
              ?, ?, ?, ?, ?, ?,
              ?, ?, ?, ?, ?,
              ?, ?
            )
            `,
          ).bind(
            cpu.vendor,
            cpu.model,
            cpu.architecture ?? null,
            cpu.microarchitecture ?? null,
            cpu.process_nm ?? null,
            cpu.socket ?? null,
            cpu.cores ?? null,
            cpu.threads ?? null,
            cpu.base_ghz ?? null,
            cpu.boost_ghz ?? null,
            cpu.l3_mb ?? null,
            cpu.tdp_w ?? null,
            cpu.igpu_present ?? null,
            cpu.igpu_name ?? null,
            cpu.igpu_cores ?? null,
            cpu.igpu_base_mhz ?? null,
            cpu.igpu_boost_mhz ?? null,
            cpu.pcie_version ?? null,
            cpu.pcie_lanes ?? null,
            cpu.memory_type ?? null,
            cpu.memory_channels ?? null,
            cpu.release_date ?? null,
            cpu.msrp_usd ?? null,
            cpu.passmark_single ?? null,
            cpu.passmark_multi ?? null,
            cpu.cinebench_r23_single ?? null,
            cpu.cinebench_r23_multi ?? null,
            cpu.notes ?? null,
            now,
            now,
          )
        })
        await env.DB.batch(stmts)
      }
    })()
  }
  await schemaReady
}

async function fetchCpu(env: Env, id: number): Promise<CpuRow | null> {
  await ensureSchema(env)
  const row = (await env.DB.prepare("SELECT * FROM cpu WHERE id = ?").bind(id).first()) as CpuRow | null
  return row
}

function layoutHtml(title: string, content: string): string {
  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${htmlEscape(title)}</title>
    <link rel="stylesheet" href="/styles.css" />
    <script defer src="/app.js"></script>
  </head>
  <body>
    <header class="topbar">
      <div class="container topbar__inner">
        <a class="brand" href="/">
          <span class="brand__mark">CPU</span>
          <span class="brand__name">数据库</span>
        </a>
        <nav class="topnav">
          <a class="topnav__link" href="/">搜索</a>
        </nav>
      </div>
    </header>
    <main class="container">
      ${content}
    </main>
    <footer class="footer">
      <div class="container footer__inner">
        <div class="footer__muted">仅收录 Intel / AMD x86 处理器</div>
      </div>
    </footer>
  </body>
</html>`
}

function indexHtml(): string {
  const content = `
  <section class="hero">
    <div class="hero__title">CPU 数据库</div>
    <div class="hero__sub">在没有 CPU‑L 的场景下，通过网页快速查型号、筛选规格、打开详情。</div>
  </section>
  <section class="panel">
    <div class="panel__toolbar">
      <div class="search">
        <input id="q" class="input input--lg" placeholder="搜索型号/微架构/架构，例如 5950X / Alder Lake / Zen 3" />
        <button id="search" class="btn btn--primary">搜索</button>
      </div>
      <div class="stats">
        <span class="chip" id="total">总数: -</span>
        <span class="chip" id="page">第 - / - 页</span>
      </div>
    </div>
    <div class="filters">
      <div class="field">
        <label class="label">厂商</label>
        <select id="vendor" class="input">
          <option value="">全部</option>
        </select>
      </div>
      <div class="field">
        <label class="label">插槽</label>
        <select id="socket" class="input">
          <option value="">全部</option>
        </select>
      </div>
      <div class="field">
        <label class="label">架构</label>
        <select id="arch" class="input">
          <option value="">全部</option>
        </select>
      </div>
      <div class="field">
        <label class="label">核显</label>
        <select id="igpu" class="input">
          <option value="">全部</option>
          <option value="1">有</option>
          <option value="0">无</option>
          <option value="unknown">未知</option>
        </select>
      </div>
      <div class="field">
        <label class="label">最少核心</label>
        <input id="minCores" class="input" type="number" min="1" placeholder="例如 8" />
      </div>
      <div class="field">
        <label class="label">最大 TDP(W)</label>
        <input id="maxTdp" class="input" type="number" min="1" placeholder="例如 125" />
      </div>
    </div>
    <div class="tablewrap">
      <table class="table">
        <thead>
          <tr>
            <th>厂商</th>
            <th>型号</th>
            <th>微架构</th>
            <th>插槽</th>
            <th class="t-right">核心</th>
            <th class="t-right">线程</th>
            <th>核显</th>
            <th class="t-right">基础(GHz)</th>
            <th class="t-right">加速(GHz)</th>
            <th class="t-right">TDP</th>
            <th>发布时间</th>
          </tr>
        </thead>
        <tbody id="rows"></tbody>
      </table>
      <div class="empty" id="empty" hidden>没有匹配结果</div>
      <div class="error" id="err" hidden></div>
    </div>
    <div class="pager">
      <button id="prev" class="btn">上一页</button>
      <button id="next" class="btn">下一页</button>
    </div>
  </section>
`
  return layoutHtml("CPU 数据库", content)
}

function detailHtml(cpu: CpuRow): string {
  const title = `${cpu.vendor} ${cpu.model}`
  const igpuText = cpu.igpu_present === 0 ? "无" : cpu.igpu_present === 1 ? "有" : "未知"
  const subChips = [
    cpu.microarchitecture ? `<span class="chip">${htmlEscape(cpu.microarchitecture)}</span>` : `<span class="chip">微架构未知</span>`,
    cpu.socket ? `<span class="chip">${htmlEscape(cpu.socket)}</span>` : "",
    cpu.release_date ? `<span class="chip">${htmlEscape(cpu.release_date)}</span>` : "",
  ]
    .filter(Boolean)
    .join("")

  const notes = cpu.notes
    ? `<div class="card"><div class="card__title">备注</div><div class="note">${htmlEscape(cpu.notes)}</div></div>`
    : ""

  const content = `
  <div class="crumbs">
    <a class="link" href="/">← 返回搜索</a>
  </div>
  <section class="detailhead">
    <div class="detailhead__title">${htmlEscape(title)}</div>
    <div class="detailhead__sub">${subChips}</div>
  </section>
  <section class="grid">
    <div class="card">
      <div class="card__title">核心规格</div>
      <dl class="kv">
        <div class="kv__row"><dt>架构</dt><dd>${htmlEscape(present(cpu.architecture))}</dd></div>
        <div class="kv__row"><dt>微架构</dt><dd>${htmlEscape(present(cpu.microarchitecture))}</dd></div>
        <div class="kv__row"><dt>制程(nm)</dt><dd>${htmlEscape(present(cpu.process_nm))}</dd></div>
        <div class="kv__row"><dt>核心 / 线程</dt><dd>${htmlEscape(present(cpu.cores))} / ${htmlEscape(present(cpu.threads))}</dd></div>
        <div class="kv__row"><dt>基础频率(GHz)</dt><dd>${htmlEscape(present(cpu.base_ghz))}</dd></div>
        <div class="kv__row"><dt>最高频率(GHz)</dt><dd>${htmlEscape(present(cpu.boost_ghz))}</dd></div>
        <div class="kv__row"><dt>L3 缓存(MB)</dt><dd>${htmlEscape(present(cpu.l3_mb))}</dd></div>
        <div class="kv__row"><dt>TDP(W)</dt><dd>${htmlEscape(present(cpu.tdp_w))}</dd></div>
      </dl>
    </div>
    <div class="card">
      <div class="card__title">核显</div>
      <dl class="kv">
        <div class="kv__row"><dt>是否有核显</dt><dd>${htmlEscape(igpuText)}</dd></div>
        <div class="kv__row"><dt>核显型号</dt><dd>${htmlEscape(present(cpu.igpu_name))}</dd></div>
        <div class="kv__row"><dt>核显核心数</dt><dd>${htmlEscape(present(cpu.igpu_cores))}</dd></div>
        <div class="kv__row"><dt>核显基准频率(MHz)</dt><dd>${htmlEscape(present(cpu.igpu_base_mhz))}</dd></div>
        <div class="kv__row"><dt>核显加速频率(MHz)</dt><dd>${htmlEscape(present(cpu.igpu_boost_mhz))}</dd></div>
      </dl>
    </div>
    <div class="card">
      <div class="card__title">平台与 IO</div>
      <dl class="kv">
        <div class="kv__row"><dt>插槽</dt><dd>${htmlEscape(present(cpu.socket))}</dd></div>
        <div class="kv__row"><dt>PCIe 版本</dt><dd>${htmlEscape(present(cpu.pcie_version))}</dd></div>
        <div class="kv__row"><dt>PCIe 通道</dt><dd>${htmlEscape(present(cpu.pcie_lanes))}</dd></div>
        <div class="kv__row"><dt>内存类型</dt><dd>${htmlEscape(present(cpu.memory_type))}</dd></div>
        <div class="kv__row"><dt>内存通道</dt><dd>${htmlEscape(present(cpu.memory_channels))}</dd></div>
      </dl>
    </div>
    <div class="card">
      <div class="card__title">市场与跑分</div>
      <dl class="kv">
        <div class="kv__row"><dt>发布时间</dt><dd>${htmlEscape(present(cpu.release_date))}</dd></div>
        <div class="kv__row"><dt>首发价(USD)</dt><dd>${htmlEscape(present(cpu.msrp_usd))}</dd></div>
        <div class="kv__row"><dt>PassMark 单核</dt><dd>${htmlEscape(present(cpu.passmark_single))}</dd></div>
        <div class="kv__row"><dt>PassMark 多核</dt><dd>${htmlEscape(present(cpu.passmark_multi))}</dd></div>
        <div class="kv__row"><dt>Cinebench R23 单核</dt><dd>${htmlEscape(present(cpu.cinebench_r23_single))}</dd></div>
        <div class="kv__row"><dt>Cinebench R23 多核</dt><dd>${htmlEscape(present(cpu.cinebench_r23_multi))}</dd></div>
      </dl>
    </div>
    ${notes}
  </section>
`
  return layoutHtml(title, content)
}

function notFoundHtml(): string {
  const content = `
  <div class="crumbs">
    <a class="link" href="/">← 返回搜索</a>
  </div>
  <section class="panel">
    <div class="hero__title">404</div>
    <div class="hero__sub">页面不存在</div>
  </section>
`
  return layoutHtml("404", content)
}

async function apiMeta(env: Env): Promise<Response> {
  await ensureSchema(env)
  const vendors = await env.DB.prepare(
    "SELECT DISTINCT vendor AS v FROM cpu WHERE vendor IN ('Intel','AMD') ORDER BY vendor ASC LIMIT 10",
  ).all()
  const sockets = await env.DB.prepare(
    "SELECT DISTINCT socket AS v FROM cpu WHERE socket IS NOT NULL AND socket != '' ORDER BY socket ASC LIMIT 500",
  ).all()
  const architectures = await env.DB.prepare(
    "SELECT DISTINCT architecture AS v FROM cpu WHERE architecture IS NOT NULL AND architecture != '' ORDER BY architecture ASC LIMIT 500",
  ).all()

  return json({
    generated_at_unix: nowUnix(),
    vendors: (vendors.results || []).map((r: any) => String(r.v)).filter((v) => ALLOWED_VENDORS.has(v)),
    sockets: (sockets.results || []).map((r: any) => String(r.v)),
    architectures: (architectures.results || []).map((r: any) => String(r.v)),
  })
}

async function apiCpus(request: Request, env: Env): Promise<Response> {
  await ensureSchema(env)
  const url = new URL(request.url)

  const q = (url.searchParams.get("q") || "").trim() || null
  const vendor = (url.searchParams.get("vendor") || "").trim() || null
  const socket = (url.searchParams.get("socket") || "").trim() || null
  const arch = (url.searchParams.get("arch") || "").trim() || null
  const igpu = (url.searchParams.get("igpu") || "").trim() || null

  const toInt = (v: string | null): number | null => {
    if (!v) return null
    const n = Number.parseInt(v, 10)
    return Number.isFinite(n) ? n : null
  }

  let limit = toInt(url.searchParams.get("limit")) ?? 20
  let offset = toInt(url.searchParams.get("offset")) ?? 0
  const minCores = toInt(url.searchParams.get("min_cores"))
  const maxTdp = toInt(url.searchParams.get("max_tdp"))

  limit = Math.max(1, Math.min(200, limit))
  offset = Math.max(0, offset)

  const where: string[] = ["vendor IN ('Intel','AMD')"]
  const params: any[] = []

  if (q) {
    where.push("(model LIKE ? OR microarchitecture LIKE ? OR architecture LIKE ?)")
    const like = `%${q}%`
    params.push(like, like, like)
  }
  if (vendor && ALLOWED_VENDORS.has(vendor)) {
    where.push("vendor = ?")
    params.push(vendor)
  }
  if (socket) {
    where.push("socket = ?")
    params.push(socket)
  }
  if (arch) {
    where.push("architecture = ?")
    params.push(arch)
  }
  if (igpu) {
    if (igpu === "1") where.push("igpu_present = 1")
    else if (igpu === "0") where.push("igpu_present = 0")
    else if (igpu === "unknown") where.push("igpu_present IS NULL")
  }
  if (minCores !== null) {
    where.push("(cores IS NOT NULL AND cores >= ?)")
    params.push(minCores)
  }
  if (maxTdp !== null) {
    where.push("(tdp_w IS NOT NULL AND tdp_w <= ?)")
    params.push(maxTdp)
  }

  const whereSql = where.length ? where.join(" AND ") : "1=1"

  const totalRow = (await env.DB.prepare(`SELECT COUNT(1) AS c FROM cpu WHERE ${whereSql}`)
    .bind(...params)
    .first()) as { c: number } | null

  const total = totalRow?.c ? Number(totalRow.c) : 0

  const items = await env.DB.prepare(
    `
    SELECT id, vendor, model, architecture, microarchitecture, process_nm, socket, cores, threads,
           base_ghz, boost_ghz, l3_mb, tdp_w, pcie_version, pcie_lanes, memory_type, memory_channels,
           release_date, msrp_usd, igpu_present, igpu_name, igpu_cores, igpu_base_mhz, igpu_boost_mhz,
           passmark_single, passmark_multi, cinebench_r23_single, cinebench_r23_multi
    FROM cpu
    WHERE ${whereSql}
    ORDER BY vendor ASC, model ASC
    LIMIT ? OFFSET ?
    `,
  )
    .bind(...params, limit, offset)
    .all()

  return json({
    generated_at_unix: nowUnix(),
    total,
    items: items.results || [],
  })
}

async function apiCreateCpu(request: Request, env: Env): Promise<Response> {
  if (!isAdmin(request, env)) return json({ error: "forbidden" }, 403)
  await ensureSchema(env)

  let body: any
  try {
    body = await request.json()
  } catch {
    return json({ error: "invalid_json" }, 400)
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "invalid_json" }, 400)

  const vendor = String(body.vendor || "").trim()
  const model = String(body.model || "").trim()
  if (!ALLOWED_VENDORS.has(vendor) || !model) return json({ error: "vendor_or_model_invalid" }, 400)

  const now = nowUnix()

  const insert = env.DB.prepare(
    `
    INSERT INTO cpu (
      vendor, model, architecture, microarchitecture, process_nm, socket, cores, threads,
      base_ghz, boost_ghz, l3_mb, tdp_w, igpu_present, igpu_name, igpu_cores, igpu_base_mhz, igpu_boost_mhz,
      pcie_version, pcie_lanes, memory_type, memory_channels, release_date, msrp_usd,
      passmark_single, passmark_multi, cinebench_r23_single, cinebench_r23_multi, notes,
      created_at_unix, updated_at_unix
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?
    )
    `,
  ).bind(
    vendor,
    model,
    body.architecture ?? null,
    body.microarchitecture ?? null,
    body.process_nm ?? null,
    body.socket ?? null,
    body.cores ?? null,
    body.threads ?? null,
    body.base_ghz ?? null,
    body.boost_ghz ?? null,
    body.l3_mb ?? null,
    body.tdp_w ?? null,
    body.igpu_present ?? null,
    body.igpu_name ?? null,
    body.igpu_cores ?? null,
    body.igpu_base_mhz ?? null,
    body.igpu_boost_mhz ?? null,
    body.pcie_version ?? null,
    body.pcie_lanes ?? null,
    body.memory_type ?? null,
    body.memory_channels ?? null,
    body.release_date ?? null,
    body.msrp_usd ?? null,
    body.passmark_single ?? null,
    body.passmark_multi ?? null,
    body.cinebench_r23_single ?? null,
    body.cinebench_r23_multi ?? null,
    body.notes ?? null,
    now,
    now,
  )

  try {
    const res = await insert.run()
    const id = Number(res.meta.last_row_id)
    const cpu = await fetchCpu(env, id)
    return json({ id, cpu }, 201)
  } catch (e: any) {
    const msg = e && typeof e.message === "string" ? e.message : ""
    if (msg.includes("uq_cpu_vendor_model") || msg.includes("UNIQUE")) return json({ error: "duplicate_vendor_model" }, 409)
    return json({ error: "db_error" }, 500)
  }
}

async function apiSeedDemoReset(request: Request, env: Env): Promise<Response> {
  if (!isAdmin(request, env)) return json({ error: "forbidden" }, 403)
  await ensureSchema(env)
  await env.DB.prepare("DELETE FROM cpu").run()

  const now = nowUnix()
  const stmts = DEMO_CPUS.map((cpu) => {
    return env.DB.prepare(
      `
      INSERT INTO cpu (
        vendor, model, architecture, microarchitecture, process_nm, socket, cores, threads,
        base_ghz, boost_ghz, l3_mb, tdp_w, igpu_present, igpu_name, igpu_cores, igpu_base_mhz, igpu_boost_mhz,
        pcie_version, pcie_lanes, memory_type, memory_channels, release_date, msrp_usd,
        passmark_single, passmark_multi, cinebench_r23_single, cinebench_r23_multi, notes,
        created_at_unix, updated_at_unix
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?
      )
      `,
    ).bind(
      cpu.vendor,
      cpu.model,
      cpu.architecture ?? null,
      cpu.microarchitecture ?? null,
      cpu.process_nm ?? null,
      cpu.socket ?? null,
      cpu.cores ?? null,
      cpu.threads ?? null,
      cpu.base_ghz ?? null,
      cpu.boost_ghz ?? null,
      cpu.l3_mb ?? null,
      cpu.tdp_w ?? null,
      cpu.igpu_present ?? null,
      cpu.igpu_name ?? null,
      cpu.igpu_cores ?? null,
      cpu.igpu_base_mhz ?? null,
      cpu.igpu_boost_mhz ?? null,
      cpu.pcie_version ?? null,
      cpu.pcie_lanes ?? null,
      cpu.memory_type ?? null,
      cpu.memory_channels ?? null,
      cpu.release_date ?? null,
      cpu.msrp_usd ?? null,
      cpu.passmark_single ?? null,
      cpu.passmark_multi ?? null,
      cpu.cinebench_r23_single ?? null,
      cpu.cinebench_r23_multi ?? null,
      cpu.notes ?? null,
      now,
      now,
    )
  })
  await env.DB.batch(stmts)
  return json({ ok: true })
}

async function tryAssets(request: Request, env: Env): Promise<Response | null> {
  if (!env.ASSETS) return null
  if (request.method !== "GET" && request.method !== "HEAD") return null

  const url = new URL(request.url)
  if (url.pathname.startsWith("/api/")) return null
  if (url.pathname.startsWith("/cpu/")) return null
  if (url.pathname === "/") return null

  const res = await env.ASSETS.fetch(request)
  if (res.status === 404) return null
  return res
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const asset = await tryAssets(request, env)
    if (asset) return asset

    const url = new URL(request.url)
    const { pathname } = url

    if ((request.method === "GET" || request.method === "HEAD") && pathname.startsWith("/static/") && env.ASSETS) {
      const rewritten = new URL(request.url)
      rewritten.pathname = pathname.slice("/static".length)
      const res = await env.ASSETS.fetch(new Request(rewritten.toString(), request))
      if (res.status !== 404) return res
    }

    if (request.method === "GET" && pathname === "/") {
      return textHtml(indexHtml())
    }

    const cpuMatch = pathname.match(/^\/cpu\/(\d+)$/)
    if (request.method === "GET" && cpuMatch) {
      const id = Number.parseInt(cpuMatch[1], 10)
      if (!Number.isFinite(id)) return textHtml(notFoundHtml(), 404)
      const cpu = await fetchCpu(env, id)
      if (!cpu) return textHtml(notFoundHtml(), 404)
      return textHtml(detailHtml(cpu))
    }

    if (request.method === "GET" && pathname === "/api/v1/meta") return apiMeta(env)
    if (request.method === "GET" && pathname === "/api/v1/cpus") return apiCpus(request, env)
    if (request.method === "POST" && pathname === "/api/v1/cpus") return apiCreateCpu(request, env)
    if (request.method === "POST" && pathname === "/api/v1/admin/seed_demo_reset") return apiSeedDemoReset(request, env)

    const assetFallback = await tryAssets(request, env)
    if (assetFallback) return assetFallback

    return textHtml(notFoundHtml(), 404)
  },
}
