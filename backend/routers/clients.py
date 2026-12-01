from typing import Optional

from fastapi import APIRouter, HTTPException

from lib.dates import today_iso
from lib.db import db
from lib.metrics import sys_filter
from lib.seed_data import due_date
import uuid
from datetime import date

from lib.seed_data import add_months
from models.schemas import Client, ClientCreate, ClientUpdate, ManualPayment, ManualPaymentResult, Payment

router = APIRouter()


@router.get("/clients", response_model=list[Client])
async def list_clients(
    system: Optional[str] = None, status: Optional[str] = None, q: Optional[str] = None,
    rep_id: Optional[str] = None, accountant_id: Optional[str] = None,
):
    f: dict = sys_filter(system)
    if rep_id:
        f["rep_id"] = rep_id
    if accountant_id:
        f["accountant_id"] = accountant_id
    if status in ("ativo", "atrasado", "cancelado"):
        f["status"] = status
    if q:
        f["$or"] = [{"name": {"$regex": q, "$options": "i"}}, {"document": {"$regex": q, "$options": "i"}}]
    docs = await db.clients.find(f, {"_id": 0}).sort("name", 1).to_list(5000)
    return [Client(**d) for d in docs]


@router.get("/clients/{id}", response_model=Client)
async def get_client(id: str):
    doc = await db.clients.find_one({"id": id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Cliente não encontrado")
    return Client(**doc)


@router.post("/clients", response_model=Client, status_code=201)
async def create_client(body: ClientCreate):
    client = Client(**body.model_dump(), created_at=today_iso())
    await db.clients.insert_one(client.model_dump())
    return client


@router.patch("/clients/{id}", response_model=Client)
async def update_client(id: str, body: ClientUpdate):
    doc = await db.clients.find_one({"id": id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Cliente não encontrado")
    changes = body.model_dump(exclude_none=True)
    for k in ("rep_id", "accountant_id"):  # "" clears the link
        if changes.get(k) == "":
            changes[k] = None
    if "status" in changes:
        changes["canceled_at"] = today_iso() if changes["status"] == "cancelado" else None
    if changes:
        await db.clients.update_one({"id": id}, {"$set": changes})
        # open (unpaid) invoices follow the new price/plan
        open_set = {k: changes[k] for k in ("amount", "plan") if k in changes}
        if open_set:
            await db.payments.update_many({"client_id": id, "status": "pendente"}, {"$set": open_set})
        if "due_day" in changes:
            async for p in db.payments.find({"client_id": id, "status": "pendente"}, {"_id": 0, "id": 1, "reference": 1}):
                y, m = map(int, p["reference"].split("-"))
                new_due = due_date(y, m, changes["due_day"]).isoformat()
                await db.payments.update_one({"id": p["id"]}, {"$set": {"due_date": new_due}})
    doc.update(changes)
    return Client(**doc)


@router.get("/clients/{id}/payments", response_model=list[Payment])
async def client_payments(id: str):
    docs = await db.payments.find({"client_id": id}, {"_id": 0}).sort("due_date", -1).to_list(500)
    return [Payment(**d) for d in docs]


@router.post("/clients/{id}/manual-payment", response_model=ManualPaymentResult)
async def manual_payment(id: str, body: ManualPayment):
    doc = await db.clients.find_one({"id": id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Cliente não encontrado")
    try:
        paid = date.fromisoformat(body.paid_at)
    except ValueError:
        raise HTTPException(status_code=422, detail="Data de pagamento inválida")
    # open invoices (oldest first) covered by the months being paid
    open_inv = await db.payments.find(
        {"client_id": id, "status": {"$in": ["atrasado", "pendente"]}}, {"_id": 0, "id": 1}
    ).sort("due_date", 1).to_list(body.months)
    ids = [p["id"] for p in open_inv]
    if ids:
        await db.payments.update_many({"id": {"$in": ids}}, {"$set": {"status": "pago", "paid_at": body.paid_at, "method": body.method,
                                                                 "origin": "manual", "posted_by": "Administrador"}})
    else:
        await db.payments.insert_one(Payment(
            id=str(uuid.uuid4()), client_id=id, client_name=doc["name"], system=doc["system"], plan=doc["plan"],
            amount=body.amount, reference=body.paid_at[:7], due_date=body.paid_at, paid_at=body.paid_at,
            method=body.method, status="pago", origin="manual", net_amount=body.amount, months=body.months,
            posted_by="Administrador", note="Lançado na ficha",
        ).model_dump())
    base = paid
    if body.base == "licenca" and doc.get("valid_until"):
        base = date.fromisoformat(doc["valid_until"])
    y, m = add_months(base, body.months)
    valid = due_date(y, m, base.day).isoformat()
    changes: dict = {"valid_until": valid}
    if doc["status"] == "atrasado" and not await db.payments.count_documents({"client_id": id, "status": "atrasado"}):
        changes["status"] = "ativo"
    await db.clients.update_one({"id": id}, {"$set": changes})
    doc.update(changes)
    return ManualPaymentResult(client=Client(**doc), settled=len(ids), valid_until=valid)
