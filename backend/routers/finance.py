from datetime import date, timedelta
from typing import Literal, Optional

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from lib.pdf import brl as brl_pdf, build_pdf

from lib.metrics import SYSTEMS, churn_window, load, month_label, summarize, today
from lib.db import db
from lib.seed_data import add_months, due_date, slug
from lib.service import fechamento
from models.schemas import Dashboard, Fechamento, Finance, Payment, RevenueReport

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
    due_past = [p for p in payments if p["due_date"] < t.isoformat()]
    paid_rate = round(sum(1 for p in due_past if p["status"] == "pago") / len(due_past) * 100, 1) if due_past else 100.0
    recent = sorted(clients, key=lambda c: c["created_at"], reverse=True)[:5]
    recent_clients = []
    for c in recent:
        nd = due_date(t.year, t.month, c["due_day"])
        if nd < t:
            ny, nm = add_months(t, 1)
            nd = due_date(ny, nm, c["due_day"])
        recent_clients.append({**c, "next_due": nd.isoformat()})
    return Dashboard(
        today=t.isoformat(),
        summary=summarize(clients, payments, t),
        by_system=by_system,
        recent_payments=[Payment(**p) for p in paid[:8]],
        alerts=[Payment(**p) for p in late[:6]],
        trend=trend(clients, payments, t),
        paid_rate=paid_rate,
        recent_clients=recent_clients,
    )


def trend(clients: list[dict], payments: list[dict], t: date) -> list[dict]:
    out = []
    last_rate = 100.0
    for k in range(11, -1, -1):
        y, m = add_months(t, -k)
        ref = f"{y:04d}-{m:02d}"
        end = due_date(y, m, 31).isoformat()
        mp = [p for p in payments if p["reference"] == ref]
        active = sum(
            1 for c in clients
            if c["created_at"] <= end and (c["status"] != "cancelado" or (c.get("canceled_at") or "9999") > end)
        )
        past = [p for p in mp if p["due_date"] < t.isoformat()]
        if past:
            last_rate = round(sum(1 for p in past if p["status"] == "pago") / len(past) * 100, 1)
        out.append({
            "month": ref, "label": month_label(y, m), "revenue": round(sum(p["amount"] for p in mp), 2),
            "active": active, "paid_rate": last_rate, "overdue": sum(1 for p in mp if p["status"] == "atrasado"),
        })
    return out


PERIODS = {"7d": 7, "30d": 30, "90d": 90, "1a": 365}


@router.get("/revenue", response_model=RevenueReport)
async def revenue(period: Literal["7d", "30d", "90d", "1a"] = "30d", system: Optional[str] = None):
    t = today()
    _, payments = await load(system)
    start = t - timedelta(days=PERIODS[period] - 1)
    paid = [p for p in payments if p["status"] == "pago" and p["paid_at"] and start.isoformat() <= p["paid_at"] <= t.isoformat()]
    points = []
    acc = 0.0
    if period == "1a":
        for k in range(11, -1, -1):
            y, m = add_months(t, -k)
            ref = f"{y:04d}-{m:02d}"
            acc += sum(p["amount"] for p in paid if p["paid_at"][:7] == ref)
            points.append({"label": month_label(y, m), "value": round(acc, 2)})
    else:
        for i in range(PERIODS[period]):
            d = (start + timedelta(days=i)).isoformat()
            acc += sum(p["amount"] for p in paid if p["paid_at"] == d)
            points.append({"label": f"{d[8:10]}/{d[5:7]}", "value": round(acc, 2)})
    total = round(sum(p["amount"] for p in paid), 2)
    methods = []
    for mth in ("Cartão", "Pix", "Boleto"):
        amt = round(sum(p["amount"] for p in paid if p["method"] == mth), 2)
        methods.append({"method": mth, "amount": amt, "share": round(amt / total * 100, 1) if total else 0.0})
    return RevenueReport(period=period, total=total, points=points, methods=methods)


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


@router.get("/fechamento", response_model=Fechamento)
async def get_fechamento(
    preset: Literal["este_mes", "mes_passado", "3_meses", "este_ano", "mes", "custom"] = "este_mes",
    month: Optional[str] = None, start: Optional[str] = None, end: Optional[str] = None,
    system: Optional[str] = None, rep: Optional[str] = None, plan: Optional[str] = None,
    origem: Literal["todos", "manual"] = "todos",
):
    try:
        return Fechamento(**await fechamento(preset, month, start, end, system, rep, plan, origem))
    except ValueError:
        raise HTTPException(status_code=422, detail="Período inválido")


@router.get("/finance", response_model=Finance)
async def finance(system: Optional[str] = None):
    return Finance(**await build_finance(system))


def br(d: Optional[str]) -> str:
    return f"{d[8:10]}/{d[5:7]}/{d[:4]}" if d else "—"


STATUS_PT = {"ativo": "Ativo", "atrasado": "Em atraso", "cancelado": "Inativo",
             "pago": "Pago", "pendente": "Pendente"}


async def dataset_rows(dataset: str, system: Optional[str], ref_id: Optional[str] = None) -> tuple[list[str], list[list]]:
    if dataset in ("representante", "representantes", "contador"):
        clients, _ = await load(system)
        reps = {r["id"]: r for r in await db.representatives.find({}, {"_id": 0}).to_list(500)}
        accs = {a["id"]: a for a in await db.accountants.find({}, {"_id": 0}).to_list(500)}
        if dataset == "representantes":
            head = ["Representante", "Região", "Clientes", "Ativos", "Em atraso", "MRR (R$)", "Comissão %", "Comissão (R$)"]
            rows = []
            for r in reps.values():
                mine = [c for c in clients if c.get("rep_id") == r["id"]]
                live = [c for c in mine if c["status"] != "cancelado"]
                mrr = round(sum(c["amount"] for c in live), 2)
                rows.append([r["name"], r["region"], len(mine), len(live), sum(1 for c in mine if c["status"] == "atrasado"),
                             mrr, f"{r['commission_rate'] * 100:.0f}%", round(mrr * r["commission_rate"], 2)])
            return head, sorted(rows, key=lambda x: -x[5])
        key = "rep_id" if dataset == "representante" else "accountant_id"
        mine = sorted((c for c in clients if c.get(key) == ref_id), key=lambda c: c["name"])
        rate = reps.get(ref_id, {}).get("commission_rate", 0) if dataset == "representante" else 0
        head = ["Cliente", "CNPJ/CPF", "Sistema", "Plano", "Valor (R$)", "Dia venc.", "Status", "Cidade",
                "Representante" if dataset == "contador" else "Contador"]
        if dataset == "representante":
            head.append("Comissão (R$)")
        rows = []
        for c in mine:
            other = reps.get(c.get("rep_id") or "", {}).get("name", "") if dataset == "contador" else accs.get(c.get("accountant_id") or "", {}).get("name", "")
            row = [c["name"], c["document"], c["system"], c["plan"], c["amount"], c["due_day"], STATUS_PT[c["status"]], c["city"], other]
            if dataset == "representante":
                row.append(round(c["amount"] * rate, 2) if c["status"] != "cancelado" else 0.0)
            rows.append(row)
        return head, rows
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
        return head, [[p["client_name"], p["system"], p["plan"], p["reference"][5:] + "/" + p["reference"][:4], br(p["due_date"]), br(p["paid_at"]),
                       p["method"], STATUS_PT[p["status"]], p["amount"]] for p in payments]
    head = ["Cliente", "CNPJ/CPF", "Sistema", "Plano", "Valor (R$)", "Dia venc.", "Forma", "Status", "Cidade", "Licença até", "Desde"]
    clients.sort(key=lambda c: c["name"])
    return head, [[c["name"] + (" (interna)" if c.get("internal") else ""), c["document"], c["system"], c["plan"], c["amount"],
                   c["due_day"], c["method"], STATUS_PT[c["status"]], c["city"], br(c.get("valid_until")), br(c["created_at"])] for c in clients]


TITLES = {
    "clientes": "Relatório de cadastros", "pagamentos": "Relatório de pagamentos", "mrr": "Receita mensal & projeção",
    "representantes": "Relatório geral de representantes", "representante": "Carteira do representante",
    "contador": "Clientes do escritório contábil",
}


@router.get("/export")
async def export(
    dataset: Literal["clientes", "pagamentos", "mrr", "representante", "representantes", "contador"] = "clientes",
    format: Literal["pdf"] = "pdf",
    system: Optional[str] = None,
    ref_id: Optional[str] = None,
):
    title = TITLES[dataset]
    if dataset in ("representante", "contador"):
        col = db.representatives if dataset == "representante" else db.accountants
        ref = await col.find_one({"id": ref_id or ""}, {"_id": 0, "name": 1})
        if not ref:
            raise HTTPException(status_code=404, detail="Referência não encontrada")
        tag = slug(ref["name"])
        title = f"{title} · {ref['name']}"
    else:
        tag = system or "todos"
    head, rows = await dataset_rows(dataset, system, ref_id)
    t = today()
    subtitle = f"{system or 'Todos os sistemas'} · emitido em {t.strftime('%d/%m/%Y')} · {len(rows)} registros"
    summary = [("Registros", str(len(rows)))]
    for i, h in enumerate(head):
        if "R$" in h and len(summary) < 4:
            total = sum(r[i] for r in rows if isinstance(r[i], (int, float)))
            summary.append((f"Total {h.replace(' (R$)', '')}", brl_pdf(float(total))))
    pdf = build_pdf(title, subtitle, head, rows, summary)
    name = f"cshub_{dataset}_{tag}_{t.isoformat()}".lower()
    return StreamingResponse(iter([pdf]), media_type="application/pdf",
                             headers={"Content-Disposition": f'attachment; filename="{name}.pdf"'})
