"""Pydantic models — mirrored by hand in frontend/src/lib/types.ts."""

import uuid
from typing import Literal, Optional

from pydantic import BaseModel, Field

System = Literal["CSGourmet", "CSEmp", "CSEmite"]
ClientStatus = Literal["ativo", "atrasado", "cancelado"]
PaymentStatus = Literal["pago", "pendente", "atrasado"]
PaymentMethod = Literal["Pix", "Boleto", "Cartão"]


class Client(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    document: str
    email: str
    phone: str
    city: str
    system: System
    plan: str
    amount: float
    due_day: int
    method: PaymentMethod
    status: ClientStatus = "ativo"
    created_at: str
    canceled_at: Optional[str] = None


class ClientCreate(BaseModel):
    name: str = Field(min_length=2)
    document: str = ""
    email: str = ""
    phone: str = ""
    city: str = ""
    system: System
    plan: str = Field(min_length=1)
    amount: float = Field(gt=0)
    due_day: int = Field(ge=1, le=31)
    method: PaymentMethod = "Pix"


class ClientUpdate(BaseModel):
    plan: Optional[str] = None
    amount: Optional[float] = Field(default=None, gt=0)
    due_day: Optional[int] = Field(default=None, ge=1, le=31)
    status: Optional[ClientStatus] = None


class Payment(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    client_id: str
    client_name: str
    system: System
    plan: str
    amount: float
    reference: str  # YYYY-MM
    due_date: str
    paid_at: Optional[str] = None
    method: PaymentMethod
    status: PaymentStatus


class SystemSlice(BaseModel):
    system: System
    mrr: float
    active: int
    overdue: int
    canceled: int


class Summary(BaseModel):
    mrr: float
    arr: float
    active_count: int
    overdue_count: int
    overdue_amount: float
    canceled_count: int
    avg_ticket: float
    churn_rate: float
    default_rate: float
    received_month: float
    expected_month: float
    new_this_month: int


class Dashboard(BaseModel):
    today: str
    summary: Summary
    by_system: list[SystemSlice]
    recent_payments: list[Payment]
    alerts: list[Payment]


class MrrPoint(BaseModel):
    month: str
    label: str
    CSGourmet: float
    CSEmp: float
    CSEmite: float
    total: float
    received: float


class ProjectionPoint(BaseModel):
    month: str
    label: str
    projected: float
    optimistic: float
    pessimistic: float
    expected_cash: float


class ChurnRow(BaseModel):
    system: System
    churn_rate: float
    canceled: int
    lost_mrr: float


class DelinquencyBucket(BaseModel):
    bucket: str
    count: int
    amount: float


class Finance(BaseModel):
    today: str
    summary: Summary
    mrr_history: list[MrrPoint]
    projection: list[ProjectionPoint]
    churn: list[ChurnRow]
    delinquency: list[DelinquencyBucket]
    growth_rate: float
    monthly_churn: float
