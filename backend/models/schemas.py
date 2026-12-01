"""Pydantic models — mirrored by hand in frontend/src/lib/types.ts."""

import uuid
from typing import Literal, Optional

from pydantic import BaseModel, Field

System = Literal["CSGourmet", "CSEmp", "CSEmite"]
ClientStatus = Literal["ativo", "atrasado", "cancelado"]
PaymentStatus = Literal["pago", "pendente", "atrasado"]
PaymentMethod = Literal["Pix", "Boleto", "Cartão", "Dinheiro", "Transferência", "Cortesia", "Outro"]
PaymentOrigin = Literal["manual", "boleto_auto", "mercado_pago"]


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
    trial: bool = False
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
    origin: PaymentOrigin = "manual"
    net_amount: Optional[float] = None  # informed net (Mercado Pago); None = estimate
    months: int = 1
    note: str = ""
    posted_by: Optional[str] = None
    receipt: Optional[str] = None
    canceled: bool = False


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


# ---- Fechamento financeiro (service layer, Portuguese field names) ----
class Periodo(BaseModel):
    inicio: str
    fim: str
    rotulo: str


class Agregado(BaseModel):
    bruto: float
    liquido: float
    comissao: float
    fica: float
    pagamentos: int


class Totais(Agregado):
    estimados: int


class LinhaRepresentante(Agregado):
    representante_id: Optional[str]
    nome: str
    regiao: str
    percentual: float
    clientes_pagantes: int


class LinhaSistema(Agregado):
    sistema: System


class LinhaPagamento(BaseModel):
    id: str
    empresa_id: str
    empresa_nome: str
    sistema: System
    plano: str
    quando: str
    metodo: PaymentMethod
    origem: PaymentOrigin
    bruto: float
    liquido: float
    liquido_estimado: bool
    comissao: float
    fica: float
    representante_id: Optional[str]
    representante_nome: str


class Inadimplente(BaseModel):
    empresa_id: str
    empresa_nome: str
    sistema: System
    plano: str
    mensalidade: float
    validade: Optional[str]


class Fechamento(BaseModel):
    hoje: str
    periodo: Periodo
    totais: Totais
    por_representante: list[LinhaRepresentante]
    por_sistema: list[LinhaSistema]
    lista: list[LinhaPagamento]
    inadimplentes: list[Inadimplente]
    taxa_estimada: float
