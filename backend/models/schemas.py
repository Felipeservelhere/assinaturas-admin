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
    rep_id: Optional[str] = None
    accountant_id: Optional[str] = None
    internal: bool = False
    valid_until: Optional[str] = None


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
    rep_id: Optional[str] = None
    accountant_id: Optional[str] = None


class ClientUpdate(BaseModel):
    plan: Optional[str] = None
    amount: Optional[float] = Field(default=None, gt=0)
    due_day: Optional[int] = Field(default=None, ge=1, le=31)
    status: Optional[ClientStatus] = None
    rep_id: Optional[str] = None
    accountant_id: Optional[str] = None
    internal: Optional[bool] = None


class ManualPayment(BaseModel):
    amount: float = Field(gt=0)
    paid_at: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    method: PaymentMethod
    months: int = Field(ge=1, le=24)
    base: Literal["pagamento", "licenca"]


class ManualPaymentResult(BaseModel):
    client: Client
    settled: int
    valid_until: str


class Representative(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    email: str = ""
    phone: str = ""
    region: str = ""
    commission_rate: float = 0.08


class RepresentativeCreate(BaseModel):
    name: str = Field(min_length=2)
    email: str = ""
    phone: str = ""
    region: str = ""
    commission_rate: float = Field(default=0.08, ge=0, le=1)


class RepresentativeStats(Representative):
    clients: int
    active: int
    overdue: int
    mrr: float
    overdue_amount: float
    commission: float
    by_system: dict[str, int]


class Accountant(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    document: str = ""
    contact: str = ""
    email: str = ""
    phone: str = ""
    city: str = ""


class AccountantCreate(BaseModel):
    name: str = Field(min_length=2)
    document: str = ""
    contact: str = ""
    email: str = ""
    phone: str = ""
    city: str = ""


class AccountantWithClients(Accountant):
    mrr: float
    overdue: int
    clients: list[Client]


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


class TrendPoint(BaseModel):
    month: str
    label: str
    revenue: float
    active: int
    paid_rate: float
    overdue: int


class RecentClient(Client):
    next_due: str


class Dashboard(BaseModel):
    today: str
    summary: Summary
    by_system: list[SystemSlice]
    recent_payments: list[Payment]
    alerts: list[Payment]
    trend: list[TrendPoint]
    paid_rate: float
    recent_clients: list[RecentClient]


class RevenuePoint(BaseModel):
    label: str
    value: float


class MethodShare(BaseModel):
    method: PaymentMethod
    amount: float
    share: float


class RevenueReport(BaseModel):
    period: str
    total: float
    points: list[RevenuePoint]
    methods: list[MethodShare]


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
