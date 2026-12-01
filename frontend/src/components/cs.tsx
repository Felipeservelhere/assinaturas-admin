import { cn } from "@/lib/utils";
import { SYSTEM_BY_NAME } from "@/lib/systems";
import type { ClientStatus, PaymentStatus, SystemName } from "@/lib/types";

export function SystemPill({ system, className }: { system: SystemName; className?: string }) {
  const meta = SYSTEM_BY_NAME[system];
  const Icon = meta.icon;
  return (
    <span
      data-testid={`system-pill-${system.toLowerCase()}`}
      className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", className)}
      style={{ color: meta.color, backgroundColor: meta.soft, boxShadow: `inset 0 0 0 1px ${meta.color}33` }}
    >
      <Icon className="size-3.5" strokeWidth={2.2} />
      {system}
    </span>
  );
}

const STATUS: Record<ClientStatus | PaymentStatus, { label: string; cls: string; dot: string }> = {
  ativo: { label: "Ativo", cls: "bg-emerald-50 text-emerald-800 ring-emerald-200", dot: "bg-emerald-500" },
  pago: { label: "Pago", cls: "bg-emerald-50 text-emerald-800 ring-emerald-200", dot: "bg-emerald-500" },
  pendente: { label: "Pendente", cls: "bg-amber-50 text-amber-800 ring-amber-200", dot: "bg-amber-500" },
  atrasado: { label: "Em atraso", cls: "bg-red-50 text-red-800 ring-red-200", dot: "bg-red-500" },
  cancelado: { label: "Cancelado", cls: "bg-slate-100 text-slate-600 ring-slate-200", dot: "bg-slate-400" },
};

export function StatusBadge({ status }: { status: ClientStatus | PaymentStatus }) {
  const s = STATUS[status];
  return (
    <span
      data-testid={`status-badge-${status}`}
      className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset", s.cls)}
    >
      <span className={cn("size-1.5 rounded-full", s.dot)} />
      {s.label}
    </span>
  );
}

export function KpiCard({
  label,
  value,
  hint,
  accent,
  testId,
  loading,
}: {
  label: string;
  value: string;
  hint?: string;
  accent?: string;
  testId: string;
  loading?: boolean;
}) {
  return (
    <div
      data-testid={testId}
      className="relative overflow-hidden rounded-xl border bg-card p-5 transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-slate-300"
    >
      {accent && <span className="absolute inset-y-0 left-0 w-1" style={{ backgroundColor: accent }} />}
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
      {loading ? (
        <div className="mt-2 h-8 w-32 animate-pulse rounded-md bg-muted" />
      ) : (
        <p data-testid={`${testId}-value`} className="tnum mt-1.5 text-[28px] leading-tight font-semibold tracking-tight">
          {value}
        </p>
      )}
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div>
        <h1 data-testid="page-title" className="text-2xl font-semibold tracking-tight">
          {title}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyRow({ cols, text }: { cols: number; text: string }) {
  return (
    <tr>
      <td colSpan={cols} className="py-10 text-center text-sm text-muted-foreground">
        {text}
      </td>
    </tr>
  );
}
