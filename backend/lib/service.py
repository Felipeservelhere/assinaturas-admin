"""Service layer for the financial close ("fechamento").

Returns data already shaped with the panel's Portuguese field names so the screens can later be
pointed at the real PHP backend (api/*.php) without touching the UI. Business rules:
- only received payments count (status pago, not canceled)
- net (líquido): informed net (Mercado Pago) > estimate bruto − 0,99% (flagged) ; manual = no fee
- commission = rep % over NET; clients without rep are "Loja (Calory)" with no commission
"""

import calendar
from datetime import date, timedelta
from typing import Optional

from lib.db import db
from lib.metrics import SYSTEMS, sys_filter, today
from lib.seed_data import add_months

FEE_ESTIMATE = 0.0099
LOJA = "loja"
MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"]


def resolve_period(preset: str, month: Optional[str], start: Optional[str], end: Optional[str]) -> tuple[date, date, str]:
    t = today()
    if preset == "mes" and month:
        y, m = map(int, month.split("-"))
        s = date(y, m, 1)
        return s, date(y, m, calendar.monthrange(y, m)[1]), f"{MESES[m - 1]}/{y}"
    if preset == "mes_passado":
        y, m = add_months(t, -1)
        return date(y, m, 1), date(y, m, calendar.monthrange(y, m)[1]), f"{MESES[m - 1]}/{y}"
    if preset == "3_meses":
        y, m = add_months(t, -2)
        return date(y, m, 1), t, "últimos 3 meses"
    if preset == "este_ano":
        return date(t.year, 1, 1), t, f"ano de {t.year}"
    if preset == "custom" and start and end:
        s, e = date.fromisoformat(start), date.fromisoformat(end)
        if e < s:
            s, e = e, s
        return s, e, f"{s.strftime('%d/%m/%Y')} a {e.strftime('%d/%m/%Y')}"
    return date(t.year, t.month, 1), date(t.year, t.month, calendar.monthrange(t.year, t.month)[1]), f"{MESES[t.month - 1]}/{t.year}"


def net_of(p: dict) -> tuple[float, bool]:
    if p.get("origin") == "manual":
        return p["amount"], False
    if p.get("net_amount") is not None:
        return p["net_amount"], False
    return round(p["amount"] * (1 - FEE_ESTIMATE), 2), True


async def fechamento(
    preset: str = "este_mes", month: Optional[str] = None, start: Optional[str] = None, end: Optional[str] = None,
    system: Optional[str] = None, rep: Optional[str] = None, plan: Optional[str] = None, origem: str = "todos",
) -> dict:
    t = today()
    s, e, label = resolve_period(preset, month, start, end)
    f = sys_filter(system)
    clients = {c["id"]: c for c in await db.clients.find(f, {"_id": 0}).to_list(5000)}
    reps = {r["id"]: r for r in await db.representatives.find({}, {"_id": 0}).to_list(500)}
    q = {**f, "status": "pago", "canceled": {"$ne": True}, "paid_at": {"$gte": s.isoformat(), "$lte": e.isoformat()}}
    if origem == "manual":
        q["origin"] = "manual"
    if plan:
        q["plan"] = plan
    pays = await db.payments.find(q, {"_id": 0}).sort("paid_at", -1).to_list(20000)

    def rep_key(c: Optional[dict]) -> str:
        return (c or {}).get("rep_id") or LOJA

    lista = []
    for p in pays:
        c = clients.get(p["client_id"])
        if c and (c.get("internal") or c.get("trial")):
            continue
        rk = rep_key(c)
        if rep and rep != "todos" and rk != rep:
            continue
        liquido, est = net_of(p)
        pct = reps[rk]["commission_rate"] if rk in reps else 0.0
        com = round(liquido * pct, 2)
        lista.append({
            "id": p["id"], "empresa_id": p["client_id"], "empresa_nome": p["client_name"], "sistema": p["system"],
            "plano": p["plan"], "quando": p["paid_at"], "metodo": p["method"], "origem": p.get("origin", "manual"),
            "bruto": p["amount"], "liquido": liquido, "liquido_estimado": est, "comissao": com,
            "fica": round(liquido - com, 2), "representante_id": None if rk == LOJA else rk,
            "representante_nome": reps[rk]["name"] if rk in reps else "Loja (Calory)",
        })

    def agg(items: list[dict]) -> dict:
        return {
            "bruto": round(sum(i["bruto"] for i in items), 2), "liquido": round(sum(i["liquido"] for i in items), 2),
            "comissao": round(sum(i["comissao"] for i in items), 2), "fica": round(sum(i["fica"] for i in items), 2),
            "pagamentos": len(items),
        }

    totais = {**agg(lista), "estimados": sum(1 for i in lista if i["liquido_estimado"])}

    por_rep = []
    keys = [r for r in reps] + [LOJA]
    if rep and rep != "todos":
        keys = [rep]
    for k in keys:
        items = [i for i in lista if (i["representante_id"] or LOJA) == k]
        r = reps.get(k)
        por_rep.append({
            "representante_id": None if k == LOJA else k, "nome": r["name"] if r else "Loja (Calory)",
            "regiao": r["region"] if r else "Vendas diretas", "percentual": r["commission_rate"] if r else 0.0,
            **agg(items), "clientes_pagantes": len({i["empresa_id"] for i in items}),
        })
    por_rep.sort(key=lambda x: -x["liquido"])

    por_sis = []
    for sname in SYSTEMS:
        if system in SYSTEMS and sname != system:
            continue
        por_sis.append({"sistema": sname, **agg([i for i in lista if i["sistema"] == sname])})

    # delinquent clients: only when one representative (or Loja) is selected
    inad = []
    if rep and rep != "todos":
        eff_end = e
        if (e.year, e.month) == (t.year, t.month) and t.day < 25:
            py, pm = add_months(t, -1)
            eff_end = date(py, pm, calendar.monthrange(py, pm)[1])
        if eff_end >= s:
            paid_ids = {i["empresa_id"] for i in lista if i["quando"] <= eff_end.isoformat()}
            for c in clients.values():
                if rep_key(c) != rep or c["status"] == "cancelado" or c.get("internal") or c.get("trial"):
                    continue
                if plan and c["plan"] != plan:
                    continue
                created = date.fromisoformat(c["created_at"])
                if created > eff_end:
                    continue
                fy, fm = add_months(created, 1)
                if date(fy, fm, min(created.day, 28)) > eff_end:  # first fee not due yet
                    continue
                if c["id"] in paid_ids:
                    continue
                inad.append({"empresa_id": c["id"], "empresa_nome": c["name"], "sistema": c["system"], "plano": c["plan"],
                             "mensalidade": c["amount"], "validade": c.get("valid_until")})
            inad.sort(key=lambda x: x["empresa_nome"])

    return {
        "hoje": t.isoformat(),
        "periodo": {"inicio": s.isoformat(), "fim": e.isoformat(), "rotulo": label},
        "totais": totais, "por_representante": por_rep, "por_sistema": por_sis, "lista": lista,
        "inadimplentes": inad, "taxa_estimada": FEE_ESTIMATE,
    }
