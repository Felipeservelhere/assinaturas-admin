from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from lib.dates import today_iso
from lib.db import db
from lib.metrics import sys_filter
from models.schemas import Payment

router = APIRouter()


class ReminderResult(BaseModel):
    ok: bool
    message: str


@router.get("/payments", response_model=list[Payment])
async def list_payments(
    system: Optional[str] = None,
    status: Optional[str] = None,
    method: Optional[str] = None,
    q: Optional[str] = None,
    limit: int = 300,
):
    f: dict = sys_filter(system)
    if status in ("pago", "pendente", "atrasado"):
        f["status"] = status
    if method in ("Pix", "Boleto", "Cartão"):
        f["method"] = method
    if q:
        f["client_name"] = {"$regex": q, "$options": "i"}
    f["due_date"] = {"$lte": today_iso()[:7] + "-31"}  # hide future months
    docs = await db.payments.find(f, {"_id": 0}).sort("due_date", -1).to_list(limit)
    return [Payment(**d) for d in docs]


@router.post("/payments/{id}/pay", response_model=Payment)
async def mark_paid(id: str):
    doc = await db.payments.find_one({"id": id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Pagamento não encontrado")
    if doc["status"] == "pago":
        raise HTTPException(status_code=409, detail="Pagamento já está quitado")
    doc.update(status="pago", paid_at=today_iso())
    await db.payments.update_one({"id": id}, {"$set": {"status": "pago", "paid_at": doc["paid_at"]}})
    still_late = await db.payments.count_documents({"client_id": doc["client_id"], "status": "atrasado"})
    if not still_late:
        await db.clients.update_one({"id": doc["client_id"], "status": "atrasado"}, {"$set": {"status": "ativo"}})
    return Payment(**doc)


@router.post("/payments/{id}/remind", response_model=ReminderResult)
async def remind(id: str):
    doc = await db.payments.find_one({"id": id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Pagamento não encontrado")
    # MOCKED: no real e-mail/WhatsApp is sent
    return ReminderResult(ok=True, message=f"Lembrete enviado para {doc['client_name']}")
