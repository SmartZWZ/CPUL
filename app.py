from __future__ import annotations

import json
import os
import sqlite3
import time
from typing import Any, Dict, List, Optional, Tuple

from flask import Flask, jsonify, render_template, request


ALLOWED_VENDORS = {"Intel", "AMD"}


def _now_unix() -> int:
    return int(time.time())


def _db_path() -> str:
    return os.environ.get("CPUL_DB", os.path.join(os.path.dirname(__file__), "cpul.sqlite3"))


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(_db_path(), isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


SCHEMA_SQL = """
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
"""


DEMO_CPUS = [
    {
        "vendor": "Intel",
        "model": "Core i7-12700K",
        "architecture": "x86-64",
        "microarchitecture": "Alder Lake",
        "process_nm": 10,
        "socket": "LGA1700",
        "cores": 12,
        "threads": 20,
        "base_ghz": 3.6,
        "boost_ghz": 5.0,
        "l3_mb": 25,
        "tdp_w": 125,
        "pcie_version": "5.0",
        "pcie_lanes": 20,
        "memory_type": "DDR4/DDR5",
        "memory_channels": 2,
        "release_date": "2021-11",
        "msrp_usd": 409,
        "passmark_single": None,
        "passmark_multi": None,
        "cinebench_r23_single": None,
        "cinebench_r23_multi": None,
        "notes": None,
    },
    {
        "vendor": "AMD",
        "model": "Ryzen 9 5950X",
        "architecture": "x86-64",
        "microarchitecture": "Zen 3",
        "process_nm": 7,
        "socket": "AM4",
        "cores": 16,
        "threads": 32,
        "base_ghz": 3.4,
        "boost_ghz": 4.9,
        "l3_mb": 64,
        "tdp_w": 105,
        "pcie_version": "4.0",
        "pcie_lanes": 24,
        "memory_type": "DDR4",
        "memory_channels": 2,
        "release_date": "2020-11",
        "msrp_usd": 799,
        "passmark_single": None,
        "passmark_multi": None,
        "cinebench_r23_single": None,
        "cinebench_r23_multi": None,
        "notes": None,
    },
]


def _admin_token() -> Optional[str]:
    token = os.environ.get("CPUL_ADMIN_TOKEN")
    return token if token else None


def _is_admin(req: Any) -> bool:
    token = _admin_token()
    if not token:
        return False
    return req.headers.get("X-Admin-Token") == token


def _ensure_cpu_columns(conn: sqlite3.Connection) -> None:
    cur = conn.execute("PRAGMA table_info(cpu)")
    existing = {r[1] for r in cur.fetchall()}
    missing = []

    def add(col: str, ddl: str) -> None:
        if col not in existing:
            missing.append(ddl)

    add("igpu_present", "ALTER TABLE cpu ADD COLUMN igpu_present INTEGER")
    add("igpu_name", "ALTER TABLE cpu ADD COLUMN igpu_name TEXT")
    add("igpu_cores", "ALTER TABLE cpu ADD COLUMN igpu_cores INTEGER")
    add("igpu_base_mhz", "ALTER TABLE cpu ADD COLUMN igpu_base_mhz INTEGER")
    add("igpu_boost_mhz", "ALTER TABLE cpu ADD COLUMN igpu_boost_mhz INTEGER")

    for ddl in missing:
        conn.execute(ddl)

    conn.execute("CREATE INDEX IF NOT EXISTS idx_cpu_igpu_present ON cpu(igpu_present)")


def init_db() -> None:
    conn = _connect()
    try:
        conn.executescript(SCHEMA_SQL)
        _ensure_cpu_columns(conn)
        conn.execute("DELETE FROM cpu WHERE vendor NOT IN ('Intel','AMD')")
        cur = conn.execute("SELECT COUNT(1) AS c FROM cpu")
        row = cur.fetchone()
        if row and int(row["c"]) == 0:
            now = _now_unix()
            for c in DEMO_CPUS:
                _insert_cpu(conn, c, now_unix=now)
    finally:
        conn.close()


def _insert_cpu(conn: sqlite3.Connection, cpu: Dict[str, Any], now_unix: Optional[int] = None) -> int:
    vendor = (cpu.get("vendor") or "").strip()
    model = (cpu.get("model") or "").strip()
    if vendor not in ALLOWED_VENDORS:
        raise ValueError("vendor_not_allowed")
    if not model:
        raise ValueError("model_required")

    now = _now_unix() if now_unix is None else now_unix
    fields = [
        "vendor",
        "model",
        "architecture",
        "microarchitecture",
        "process_nm",
        "socket",
        "cores",
        "threads",
        "base_ghz",
        "boost_ghz",
        "l3_mb",
        "tdp_w",
        "igpu_present",
        "igpu_name",
        "igpu_cores",
        "igpu_base_mhz",
        "igpu_boost_mhz",
        "pcie_version",
        "pcie_lanes",
        "memory_type",
        "memory_channels",
        "release_date",
        "msrp_usd",
        "passmark_single",
        "passmark_multi",
        "cinebench_r23_single",
        "cinebench_r23_multi",
        "notes",
        "created_at_unix",
        "updated_at_unix",
    ]
    values = [cpu.get(k) for k in fields[:-2]] + [now, now]
    placeholders = ",".join(["?"] * len(fields))
    sql = f"INSERT INTO cpu ({','.join(fields)}) VALUES ({placeholders})"
    cur = conn.execute(sql, values)
    return int(cur.lastrowid)


def _distinct_values(conn: sqlite3.Connection, col: str, limit: int = 500) -> List[str]:
    cur = conn.execute(
        f"SELECT DISTINCT {col} AS v FROM cpu WHERE {col} IS NOT NULL AND {col} != '' ORDER BY {col} ASC LIMIT ?",
        (limit,),
    )
    return [str(r["v"]) for r in cur.fetchall() if r["v"] is not None]


def query_cpus(
    conn: sqlite3.Connection,
    q: Optional[str],
    vendor: Optional[str],
    socket: Optional[str],
    arch: Optional[str],
    igpu: Optional[str],
    min_cores: Optional[int],
    max_tdp: Optional[int],
    limit: int,
    offset: int,
) -> Tuple[int, List[Dict[str, Any]]]:
    where = ["vendor IN ('Intel','AMD')"]
    params: List[Any] = []

    if q:
        where.append("(model LIKE ? OR microarchitecture LIKE ? OR architecture LIKE ?)")
        like = f"%{q}%"
        params.extend([like, like, like])
    if vendor:
        where.append("vendor = ?")
        params.append(vendor)
    if socket:
        where.append("socket = ?")
        params.append(socket)
    if arch:
        where.append("architecture = ?")
        params.append(arch)
    if igpu:
        if igpu == "1":
            where.append("igpu_present = 1")
        elif igpu == "0":
            where.append("igpu_present = 0")
        elif igpu == "unknown":
            where.append("igpu_present IS NULL")
    if min_cores is not None:
        where.append("(cores IS NOT NULL AND cores >= ?)")
        params.append(min_cores)
    if max_tdp is not None:
        where.append("(tdp_w IS NOT NULL AND tdp_w <= ?)")
        params.append(max_tdp)

    where_sql = " AND ".join(where) if where else "1=1"

    cur_total = conn.execute(f"SELECT COUNT(1) AS c FROM cpu WHERE {where_sql}", params)
    total = int(cur_total.fetchone()["c"])

    cur = conn.execute(
        f"""
        SELECT id, vendor, model, architecture, microarchitecture, process_nm, socket, cores, threads,
               base_ghz, boost_ghz, l3_mb, tdp_w, pcie_version, pcie_lanes, memory_type, memory_channels,
               release_date, msrp_usd, igpu_present, igpu_name, igpu_cores, igpu_base_mhz, igpu_boost_mhz,
               passmark_single, passmark_multi, cinebench_r23_single, cinebench_r23_multi
        FROM cpu
        WHERE {where_sql}
        ORDER BY vendor ASC, model ASC
        LIMIT ? OFFSET ?
        """,
        params + [limit, offset],
    )
    rows = [dict(r) for r in cur.fetchall()]
    return total, rows


def get_cpu(conn: sqlite3.Connection, cpu_id: int) -> Optional[Dict[str, Any]]:
    cur = conn.execute("SELECT * FROM cpu WHERE id = ?", (cpu_id,))
    row = cur.fetchone()
    return dict(row) if row else None


def create_app() -> Flask:
    init_db()
    app = Flask(__name__)

    @app.get("/")
    def index() -> Any:
        return render_template("index.html")

    @app.get("/cpu/<int:cpu_id>")
    def cpu_detail(cpu_id: int) -> Any:
        conn = _connect()
        try:
            cpu = get_cpu(conn, cpu_id)
        finally:
            conn.close()
        if not cpu:
            return render_template("404.html"), 404
        return render_template("detail.html", cpu=cpu)

    @app.get("/api/v1/meta")
    def api_meta() -> Any:
        conn = _connect()
        try:
            data = {
                "generated_at_unix": _now_unix(),
                "vendors": [v for v in _distinct_values(conn, "vendor") if v in ALLOWED_VENDORS],
                "sockets": _distinct_values(conn, "socket"),
                "architectures": _distinct_values(conn, "architecture"),
            }
        finally:
            conn.close()
        return jsonify(data)

    @app.get("/api/v1/cpus")
    def api_cpus() -> Any:
        q = (request.args.get("q") or "").strip() or None
        vendor = (request.args.get("vendor") or "").strip() or None
        socket_ = (request.args.get("socket") or "").strip() or None
        arch = (request.args.get("arch") or "").strip() or None
        igpu = (request.args.get("igpu") or "").strip() or None

        def to_int(v: Optional[str]) -> Optional[int]:
            if not v:
                return None
            try:
                return int(v)
            except ValueError:
                return None

        limit = to_int(request.args.get("limit")) or 20
        offset = to_int(request.args.get("offset")) or 0
        min_cores = to_int(request.args.get("min_cores"))
        max_tdp = to_int(request.args.get("max_tdp"))
        limit = max(1, min(200, limit))
        offset = max(0, offset)

        if vendor and vendor not in ALLOWED_VENDORS:
            vendor = None
        if igpu and igpu not in {"1", "0", "unknown"}:
            igpu = None

        conn = _connect()
        try:
            total, items = query_cpus(conn, q, vendor, socket_, arch, igpu, min_cores, max_tdp, limit, offset)
        finally:
            conn.close()

        return jsonify({"generated_at_unix": _now_unix(), "total": total, "items": items})

    @app.post("/api/v1/cpus")
    def api_create_cpu() -> Any:
        if not _is_admin(request):
            return jsonify({"error": "forbidden"}), 403
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            return jsonify({"error": "invalid_json"}), 400
        vendor = (body.get("vendor") or "").strip()
        model = (body.get("model") or "").strip()
        if vendor not in ALLOWED_VENDORS or not model:
            return jsonify({"error": "vendor_or_model_invalid"}), 400

        cpu: Dict[str, Any] = {
            "vendor": vendor,
            "model": model,
            "architecture": body.get("architecture"),
            "microarchitecture": body.get("microarchitecture"),
            "process_nm": body.get("process_nm"),
            "socket": body.get("socket"),
            "cores": body.get("cores"),
            "threads": body.get("threads"),
            "base_ghz": body.get("base_ghz"),
            "boost_ghz": body.get("boost_ghz"),
            "l3_mb": body.get("l3_mb"),
            "tdp_w": body.get("tdp_w"),
            "igpu_present": body.get("igpu_present"),
            "igpu_name": body.get("igpu_name"),
            "igpu_cores": body.get("igpu_cores"),
            "igpu_base_mhz": body.get("igpu_base_mhz"),
            "igpu_boost_mhz": body.get("igpu_boost_mhz"),
            "pcie_version": body.get("pcie_version"),
            "pcie_lanes": body.get("pcie_lanes"),
            "memory_type": body.get("memory_type"),
            "memory_channels": body.get("memory_channels"),
            "release_date": body.get("release_date"),
            "msrp_usd": body.get("msrp_usd"),
            "passmark_single": body.get("passmark_single"),
            "passmark_multi": body.get("passmark_multi"),
            "cinebench_r23_single": body.get("cinebench_r23_single"),
            "cinebench_r23_multi": body.get("cinebench_r23_multi"),
            "notes": body.get("notes"),
        }

        conn = _connect()
        try:
            try:
                cpu_id = _insert_cpu(conn, cpu)
            except sqlite3.IntegrityError:
                return jsonify({"error": "duplicate_vendor_model"}), 409
            created = get_cpu(conn, cpu_id)
        finally:
            conn.close()
        return jsonify({"id": cpu_id, "cpu": created}), 201

    @app.post("/api/v1/admin/seed_demo_reset")
    def api_seed_demo_reset() -> Any:
        if not _is_admin(request):
            return jsonify({"error": "forbidden"}), 403
        conn = _connect()
        try:
            conn.execute("DELETE FROM cpu")
            now = _now_unix()
            for c in DEMO_CPUS:
                _insert_cpu(conn, c, now_unix=now)
        finally:
            conn.close()
        return jsonify({"ok": True})

    return app


def main() -> None:
    app = create_app()
    host = os.environ.get("CPUL_HOST", "127.0.0.1")
    port = int(os.environ.get("CPUL_PORT", "10886"))
    app.run(host=host, port=port, debug=False)


if __name__ == "__main__":
    main()
