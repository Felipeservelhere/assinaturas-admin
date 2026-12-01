// Hand-written mirrors of backend/models/schemas.py — keep in sync.
export type SystemName = "CSGourmet" | "CSEmp" | "CSEmite";
export type ClientStatus = "ativo" | "atrasado" | "cancelado";
export type PaymentStatus = "pago" | "pendente" | "atrasado";
export type PaymentMethod = "Pix" | "Boleto" | "Cartão";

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
}

export interface ClientUpdate {
  plan?: string;
  amount?: number;
  due_day?: number;
  status?: ClientStatus;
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

export interface Dashboard {
  today: string;
  summary: Summary;
  by_system: SystemSlice[];
  recent_payments: Payment[];
  alerts: Payment[];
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
