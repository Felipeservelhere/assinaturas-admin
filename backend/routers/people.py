from typing import Optional

from fastapi import APIRouter, HTTPException

from lib.db import db
from lib.metrics import sys_filter
from models.schemas import (
    Accountant, AccountantCreate, AccountantWithClients, Client,
    Representative, RepresentativeCreate, RepresentativeStats,
)

router = APIRouter()


def rep_stats(rep: dict, clients: list[dict], overdue_by_client: dict[str, float]) -> dict:
    mine = [c for c in clients if c.get("rep_id") == rep["id"]]
    live = [c for c in mine if c["status"] != "cancelado" and not c.get("internal")]
    mrr = round(sum(c["amount"] for c in live), 2)
    by_system: dict[str, int] = {}
    for c in live:
        by_system[c["system"]] = by_system.get(c["system"], 0) + 1
    return {
        **rep,
        "clients": len(mine),
        "active": len(live),
        "overdue": sum(1 for c in mine if c["status"] == "atrasado"),
        "mrr": mrr,
        "overdue_amount": round(sum(overdue_by_client.get(c["id"], 0) for c in mine), 2),
        "commission": round(mrr * rep.get("commission_rate", 0), 2),
        "by_system": by_system,
    }


async def overdue_map(f: dict) -> dict[str, float]:
    out: dict[str, float] = {}
    async for p in db.payments.find({**f, "status": "atrasado"}, {"_id": 0, "client_id": 1, "amount": 1}):
        out[p["client_id"]] = out.get(p["client_id"], 0) + p["amount"]
    return out


@router.get("/representatives", response_model=list[RepresentativeStats])
async def list_reps(system: Optional[str] = None):
    f = sys_filter(system)
    reps = await db.representatives.find({}, {"_id": 0}).sort("name", 1).to_list(500)
    clients = await db.clients.find(f, {"_id": 0}).to_list(5000)
    om = await overdue_map(f)
    return [RepresentativeStats(**rep_stats(r, clients, om)) for r in reps]


@router.post("/representatives", response_model=Representative, status_code=201)
async def create_rep(body: RepresentativeCreate):
    rep = Representative(**body.model_dump())
    await db.representatives.insert_one(rep.model_dump())
    return rep


@router.get("/accountants", response_model=list[AccountantWithClients])
async def list_accountants(system: Optional[str] = None, q: Optional[str] = None):
    af: dict = {}
    if q:
        af["name"] = {"$regex": q, "$options": "i"}
    accs = await db.accountants.find(af, {"_id": 0}).sort("name", 1).to_list(500)
    clients = await db.clients.find(sys_filter(system), {"_id": 0}).sort("name", 1).to_list(5000)
    out = []
    for a in accs:
        mine = [c for c in clients if c.get("accountant_id") == a["id"]]
        out.append(AccountantWithClients(
            **a,
            mrr=round(sum(c["amount"] for c in mine if c["status"] != "cancelado"), 2),
            overdue=sum(1 for c in mine if c["status"] == "atrasado"),
            clients=[Client(**c) for c in mine],
        ))
    return out


@router.post("/accountants", response_model=Accountant, status_code=201)
async def create_accountant(body: AccountantCreate):
    acc = Accountant(**body.model_dump())
    await db.accountants.insert_one(acc.model_dump())
    return acc


@router.get("/accountants/{id}", response_model=Accountant)
async def get_accountant(id: str):
    doc = await db.accountants.find_one({"id": id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Escritório não encontrado")
    return Accountant(**doc)
