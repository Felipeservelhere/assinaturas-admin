// Hand-written mirrors of backend/models/schemas.py — keep in sync.
export type SystemName = "CSGourmet" | "CSEmp" | "CSEmite";
export type ClientStatus = "ativo" | "atrasado" | "cancelado";
export type PaymentStatus = "pago" | "pendente" | "atrasado";
export type PaymentMethod = "Pix" | "Boleto" | "Cartão" | "Dinheiro" | "Transferência" | "Cortesia" | "Outro";
export type PaymentOrigin = "manual" | "boleto_auto" | "mercado_pago";

export interface Client {
  id: string;
  name: string;
  document: string;
  email: string;
  phone: string;
  city: string;
  system: SystemName;
  plan: string;
  amount: number;
  due_day: number;
  method: PaymentMethod;
  status: ClientStatus;
  created_at: string;
  canceled_at: string | null;
  rep_id: string | null;
  accountant_id: string | null;
  internal: boolean;
  trial: boolean;
  valid_until: string | null;
}

export interface ClientCreate {
  name: string;
  document: string;
  email: string;
  phone: string;
  city: string;
  system: SystemName;
  plan: string;
  amount: number;
  due_day: number;
  method: PaymentMethod;
  rep_id: string | null;
  accountant_id: string | null;
}

export interface ClientUpdate {
  plan?: string;
  amount?: number;
  due_day?: number;
  status?: ClientStatus;
  /** "" clears the link */
  rep_id?: string;
  accountant_id?: string;
  internal?: boolean;
}

export type LicenseBase = "pagamento" | "licenca";

export interface ManualPayment {
  amount: number;
  paid_at: string;
  method: PaymentMethod;
  months: number;
  base: LicenseBase;
}

export interface ManualPaymentResult {
  client: Client;
  settled: number;
  valid_until: string;
}

export interface Representative {
  id: string;
  name: string;
  email: string;
  phone: string;
  region: string;
  commission_rate: number;
}

export interface RepresentativeCreate {
  name: string;
  email: string;
  phone: string;
  region: string;
  commission_rate: number;
}

export interface RepresentativeStats extends Representative {
  clients: number;
  active: number;
  overdue: number;
  mrr: number;
  overdue_amount: number;
  commission: number;
  by_system: Partial<Record<SystemName, number>>;
}

export interface Accountant {
  id: string;
  name: string;
  document: string;
  contact: string;
  email: string;
  phone: string;
  city: string;
}

export type AccountantCreate = Omit<Accountant, "id">;

export interface AccountantWithClients extends Accountant {
  mrr: number;
  overdue: number;
  clients: Client[];
}

export interface Payment {
  id: string;
  client_id: string;
  client_name: string;
  system: SystemName;
  plan: string;
  amount: number;
  reference: string;
  due_date: string;
  paid_at: string | null;
  method: PaymentMethod;
  status: PaymentStatus;
  origin: PaymentOrigin;
  net_amount: number | null;
  months: number;
  note: string;
  posted_by: string | null;
  receipt: string | null;
  canceled: boolean;
}

export interface ReminderResult {
  ok: boolean;
  message: string;
}

export interface SystemSlice {
  system: SystemName;
  mrr: number;
  active: number;
  overdue: number;
  canceled: number;
}

export interface Summary {
  mrr: number;
  arr: number;
  active_count: number;
  overdue_count: number;
  overdue_amount: number;
  canceled_count: number;
  avg_ticket: number;
  churn_rate: number;
  default_rate: number;
  received_month: number;
  expected_month: number;
  new_this_month: number;
}

export interface TrendPoint {
  month: string;
  label: string;
  revenue: number;
  active: number;
  paid_rate: number;
  overdue: number;
}

export interface RecentClient extends Client {
  next_due: string;
}

export interface Dashboard {
  today: string;
  summary: Summary;
  by_system: SystemSlice[];
  recent_payments: Payment[];
  alerts: Payment[];
  trend: TrendPoint[];
  paid_rate: number;
  recent_clients: RecentClient[];
}

export type Period = "7d" | "30d" | "90d" | "1a";

export interface RevenuePoint {
  label: string;
  value: number;
}

export interface MethodShare {
  method: PaymentMethod;
  amount: number;
  share: number;
}

export interface RevenueReport {
  period: Period;
  total: number;
  points: RevenuePoint[];
  methods: MethodShare[];
}

export interface MrrPoint {
  month: string;
  label: string;
  CSGourmet: number;
  CSEmp: number;
  CSEmite: number;
  total: number;
  received: number;
}

export interface ProjectionPoint {
  month: string;
  label: string;
  projected: number;
  optimistic: number;
  pessimistic: number;
  expected_cash: number;
}

export interface ChurnRow {
  system: SystemName;
  churn_rate: number;
  canceled: number;
  lost_mrr: number;
}

export interface DelinquencyBucket {
  bucket: string;
  count: number;
  amount: number;
}

export interface Finance {
  today: string;
  summary: Summary;
  mrr_history: MrrPoint[];
  projection: ProjectionPoint[];
  churn: ChurnRow[];
  delinquency: DelinquencyBucket[];
  growth_rate: number;
  monthly_churn: number;
}

// ---- Fechamento financeiro (mirrors backend/models/schemas.py) ----
export type PeriodPreset = "este_mes" | "mes_passado" | "3_meses" | "este_ano" | "mes" | "custom";

export interface Periodo { inicio: string; fim: string; rotulo: string }
export interface Agregado { bruto: number; liquido: number; comissao: number; fica: number; pagamentos: number }
export interface Totais extends Agregado { estimados: number }
export interface LinhaRepresentante extends Agregado {
  representante_id: string | null;
  nome: string;
  regiao: string;
  percentual: number;
  clientes_pagantes: number;
}
export interface LinhaSistema extends Agregado { sistema: SystemName }
export interface LinhaPagamento {
  id: string;
  empresa_id: string;
  empresa_nome: string;
  sistema: SystemName;
  plano: string;
  quando: string;
  metodo: PaymentMethod;
  origem: PaymentOrigin;
  bruto: number;
  liquido: number;
  liquido_estimado: boolean;
  comissao: number;
  fica: number;
  representante_id: string | null;
  representante_nome: string;
}
export interface Inadimplente {
  empresa_id: string;
  empresa_nome: string;
  sistema: SystemName;
  plano: string;
  mensalidade: number;
  validade: string | null;
}
export interface Fechamento {
  hoje: string;
  periodo: Periodo;
  totais: Totais;
  por_representante: LinhaRepresentante[];
  por_sistema: LinhaSistema[];
  lista: LinhaPagamento[];
  inadimplentes: Inadimplente[];
  taxa_estimada: number;
}
