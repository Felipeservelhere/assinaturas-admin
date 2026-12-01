import csv
import io
from datetime import date
from typing import Literal, Optional

from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill

from lib.metrics import SYSTEMS, churn_window, load, month_label, summarize, today
from lib.seed_data import add_months
from models.schemas import Dashboard, Finance, Payment

router = APIRouter()


@router.get("/dashboard", response_model=Dashboard)
async def dashboard(system: Optional[str] = None):
    t = today()
    clients, payments = await load(system)
    by_system = []
    for s in SYSTEMS:
        cs = [c for c in clients if c["system"] == s]
        if system in SYSTEMS and s != system:
            continue
        by_system.append({
            "system": s,
            "mrr": round(sum(c["amount"] for c in cs if c["status"] != "cancelado"), 2),
            "active": sum(1 for c in cs if c["status"] != "cancelado"),
            "overdue": sum(1 for c in cs if c["status"] == "atrasado"),
            "canceled": sum(1 for c in cs if c["status"] == "cancelado"),
        })
    paid = sorted((p for p in payments if p["status"] == "pago"), key=lambda p: p["paid_at"], reverse=True)
    late = sorted((p for p in payments if p["status"] == "atrasado"), key=lambda p: p["due_date"])
    return Dashboard(
        today=t.isoformat(),
        summary=summarize(clients, payments, t),
        by_system=by_system,
        recent_payments=[Payment(**p) for p in paid[:8]],
        alerts=[Payment(**p) for p in late[:6]],
    )


def mrr_history(payments: list[dict], t: date) -> list[dict]:
    out = []
    for k in range(11, -1, -1):
        y, m = add_months(t, -k)
        ref = f"{y:04d}-{m:02d}"
        mp = [p for p in payments if p["reference"] == ref]
        row = {"month": ref, "label": month_label(y, m)}
        for s in SYSTEMS:
            row[s] = round(sum(p["amount"] for p in mp if p["system"] == s), 2)
        row["total"] = round(sum(p["amount"] for p in mp), 2)
        row["received"] = round(sum(p["amount"] for p in mp if p["status"] == "pago"), 2)
        out.append(row)
    return out


async def build_finance(system: Optional[str]) -> dict:
    t = today()
    clients, payments = await load(system)
    summary = summarize(clients, payments, t)
    history = mrr_history(payments, t)

    churn = []
    for s in SYSTEMS:
        if system in SYSTEMS and s != system:
            continue
        rate, n, lost = churn_window([c for c in clients if c["system"] == s], t)
        churn.append({"system": s, "churn_rate": rate, "canceled": n, "lost_mrr": lost})

    buckets = [("1–30 dias", 1, 30), ("31–60 dias", 31, 60), ("61–90 dias", 61, 90), ("+90 dias", 91, 99999)]
    late = [p for p in payments if p["status"] == "atrasado"]
    delinquency = []
    for label, lo, hi in buckets:
        items = [p for p in late if lo <= (t - date.fromisoformat(p["due_date"])).days <= hi]
        delinquency.append({"bucket": label, "count": len(items), "amount": round(sum(p["amount"] for p in items), 2)})

    # projection: growth = avg new MRR/month over last 6 months; churn = 6-month churn spread monthly
    y, m = add_months(t, -6)
    start = date(y, m, 1).isoformat()
    new_mrr = sum(c["amount"] for c in clients if c["created_at"] >= start)
    mrr = summary["mrr"] or 1
    growth = new_mrr / 6 / mrr
    mchurn = summary["churn_rate"] / 100 / 6
    default = summary["default_rate"] / 100
    projection = []
    for k in range(1, 7):
        py, pm = add_months(t, k)
        base = summary["mrr"] * (1 + growth - mchurn) ** k
        projection.append({
            "month": f"{py:04d}-{pm:02d}",
            "label": month_label(py, pm),
            "projected": round(base, 2),
            "optimistic": round(summary["mrr"] * (1 + growth * 1.5 - mchurn * 0.5) ** k, 2),
            "pessimistic": round(summary["mrr"] * (1 + growth * 0.5 - mchurn * 1.5) ** k, 2),
            "expected_cash": round(base * (1 - default), 2),
        })

    return {
        "today": t.isoformat(), "summary": summary, "mrr_history": history, "projection": projection,
        "churn": churn, "delinquency": delinquency,
        "growth_rate": round(growth * 100, 2), "monthly_churn": round(mchurn * 100, 2),
    }


@router.get("/finance", response_model=Finance)
async def finance(system: Optional[str] = None):
    return Finance(**await build_finance(system))


STATUS_PT = {"ativo": "Ativo", "atrasado": "Em atraso", "cancelado": "Cancelado",
             "pago": "Pago", "pendente": "Pendente"}


async def dataset_rows(dataset: str, system: Optional[str]) -> tuple[list[str], list[list]]:
    if dataset == "mrr":
        fin = await build_finance(system)
        head = ["Mês", "CSGourmet (R$)", "CSEmp (R$)", "CSEmite (R$)", "Faturado (R$)", "Recebido (R$)"]
        rows = [[r["label"], r["CSGourmet"], r["CSEmp"], r["CSEmite"], r["total"], r["received"]] for r in fin["mrr_history"]]
        rows += [[f"{p['label']} (projeção)", "", "", "", p["projected"], p["expected_cash"]] for p in fin["projection"]]
        return head, rows
    clients, payments = await load(system)
    if dataset == "pagamentos":
        head = ["Cliente", "Sistema", "Plano", "Referência", "Vencimento", "Pago em", "Forma", "Status", "Valor (R$)"]
        payments.sort(key=lambda p: p["due_date"], reverse=True)
        return head, [[p["client_name"], p["system"], p["plan"], p["reference"], p["due_date"], p["paid_at"] or "",
                       p["method"], STATUS_PT[p["status"]], p["amount"]] for p in payments]
    head = ["Cliente", "CNPJ/CPF", "Sistema", "Plano", "Valor (R$)", "Dia venc.", "Forma", "Status", "Cidade", "E-mail", "Telefone", "Desde"]
    clients.sort(key=lambda c: c["name"])
    return head, [[c["name"], c["document"], c["system"], c["plan"], c["amount"], c["due_day"], c["method"],
                   STATUS_PT[c["status"]], c["city"], c["email"], c["phone"], c["created_at"]] for c in clients]


@router.get("/export")
async def export(
    dataset: Literal["clientes", "pagamentos", "mrr"] = "clientes",
    format: Literal["csv", "xlsx"] = "csv",
    system: Optional[str] = None,
):
    head, rows = await dataset_rows(dataset, system)
    name = f"cshub_{dataset}_{system or 'todos'}_{today().isoformat()}".lower()
    if format == "csv":
        buf = io.StringIO()
        buf.write("\ufeff")  # BOM so Excel pt-BR reads accents
        w = csv.writer(buf, delimiter=";")
        w.writerow(head)
        for r in rows:
            w.writerow([f"{v:.2f}".replace(".", ",") if isinstance(v, float) else v for v in r])
        return StreamingResponse(iter([buf.getvalue().encode("utf-8")]), media_type="text/csv; charset=utf-8",
                                 headers={"Content-Disposition": f'attachment; filename="{name}.csv"'})
    wb = Workbook()
    ws = wb.active
    ws.title = dataset.capitalize()
    ws.append(head)
    for cell in ws[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="0F766E")
    for r in rows:
        ws.append(r)
    for col in ws.columns:
        ws.column_dimensions[col[0].column_letter].width = max(12, min(40, max(len(str(c.value or "")) for c in col) + 2))
    out = io.BytesIO()
    wb.save(out)
    out.seek(0)
    return StreamingResponse(out, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": f'attachment; filename="{name}.xlsx"'})
