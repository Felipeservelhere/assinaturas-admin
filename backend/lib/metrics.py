"""Shared financial computations (summary, MRR history, projections)."""

from datetime import date
from typing import Optional

from lib.dates import today_iso
from lib.db import db
from lib.seed_data import add_months

SYSTEMS = ["CSGourmet", "CSEmp", "CSEmite"]
MONTHS_PT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]


def sys_filter(system: Optional[str]) -> dict:
    return {"system": system} if system in SYSTEMS else {}


def month_label(y: int, m: int) -> str:
    return f"{MONTHS_PT[m - 1]}/{str(y)[2:]}"


def today() -> date:
    return date.fromisoformat(today_iso())


async def load(system: Optional[str]) -> tuple[list[dict], list[dict]]:
    f = sys_filter(system)
    clients = await db.clients.find(f, {"_id": 0}).to_list(5000)
    payments = await db.payments.find(f, {"_id": 0}).to_list(20000)
    return clients, payments


def churn_window(clients: list[dict], t: date, months: int = 6) -> tuple[float, int, float]:
    y, m = add_months(t, -months)
    start = date(y, m, 1).isoformat()
    canceled = [c for c in clients if c["status"] == "cancelado" and (c.get("canceled_at") or "") >= start]
    live = [c for c in clients if c["status"] != "cancelado"]
    base = len(live) + len(canceled)
    rate = (len(canceled) / base * 100) if base else 0.0
    return round(rate, 2), len(canceled), round(sum(c["amount"] for c in canceled), 2)


def summarize(clients: list[dict], payments: list[dict], t: date) -> dict:
    live = [c for c in clients if c["status"] != "cancelado" and not c.get("internal")]
    overdue_p = [p for p in payments if p["status"] == "atrasado"]
    mrr = round(sum(c["amount"] for c in live), 2)
    ref = f"{t.year:04d}-{t.month:02d}"
    month_p = [p for p in payments if p["reference"] == ref]
    churn_rate, _, _ = churn_window(clients, t)
    overdue_clients = [c for c in clients if c["status"] == "atrasado"]
    return {
        "mrr": mrr,
        "arr": round(mrr * 12, 2),
        "active_count": len(live),
        "overdue_count": len(overdue_clients),
        "overdue_amount": round(sum(p["amount"] for p in overdue_p), 2),
        "canceled_count": len(clients) - len(live),
        "avg_ticket": round(mrr / len(live), 2) if live else 0.0,
        "churn_rate": churn_rate,
        "default_rate": round(len(overdue_clients) / len(live) * 100, 2) if live else 0.0,
        "received_month": round(sum(p["amount"] for p in month_p if p["status"] == "pago"), 2),
        "expected_month": round(sum(p["amount"] for p in month_p), 2),
        "new_this_month": sum(1 for c in clients if c["created_at"][:7] == ref),
    }
