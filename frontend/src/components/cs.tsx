import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { SYSTEM_BY_NAME } from "@/lib/systems";
import type { ClientStatus, PaymentStatus, SystemName } from "@/lib/types";

export function SystemLogo({ system, size = 32, className }: { system: SystemName; size?: number; className?: string }) {
  const meta = SYSTEM_BY_NAME[system];
  const round = system === "CSGourmet";
  return (
    <span
      data-testid={`system-logo-${system.toLowerCase()}`}
      className={cn("inline-grid shrink-0 place-items-center overflow-hidden bg-white", round ? "rounded-full" : "rounded-[28%] ring-1 ring-slate-200/80", className)}
      style={{ width: size, height: size }}
    >
      <img src={meta.logo} alt={`${system} logo`} className={cn("object-contain", round ? "size-full" : "size-[82%]")} loading="lazy" />
    </span>
  );
}

export function SystemPill({ system, className }: { system: SystemName; className?: string }) {
  const meta = SYSTEM_BY_NAME[system];
  return (
    <span
      data-testid={`system-pill-${system.toLowerCase()}`}
      className={cn("inline-flex items-center gap-1.5 rounded-full py-0.5 pr-2.5 pl-0.5 text-xs font-semibold whitespace-nowrap", className)}
      style={{ color: meta.color, backgroundColor: meta.soft }}
    >
      <SystemLogo system={system} size={20} />
      {system}
    </span>
  );
}

const STATUS: Record<ClientStatus | PaymentStatus, { label: string; cls: string; dot: string }> = {
  ativo: { label: "Ativo", cls: "bg-emerald-50 text-emerald-700", dot: "bg-emerald-500" },
  pago: { label: "Pago", cls: "bg-emerald-50 text-emerald-700", dot: "bg-emerald-500" },
  pendente: { label: "Pendente", cls: "bg-amber-50 text-amber-700", dot: "bg-amber-500" },
  atrasado: { label: "Em atraso", cls: "bg-red-50 text-red-700", dot: "bg-red-500 animate-pulse" },
  cancelado: { label: "Inativo", cls: "bg-slate-100 text-slate-500", dot: "bg-slate-400" },
};

export function StatusBadge({ status }: { status: ClientStatus | PaymentStatus }) {
  const s = STATUS[status];
  return (
    <span data-testid={`status-badge-${status}`} className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap", s.cls)}>
      <span className={cn("size-1.5 shrink-0 rounded-full", s.dot)} />
      {s.label}
    </span>
  );
}

export function KpiCard({
  label,
  value,
  hint,
  accent = "#0f172a",
  icon: Icon,
  testId,
  loading,
}: {
  label: string;
  value: string;
  hint?: string;
  accent?: string;
  icon?: LucideIcon;
  testId: string;
  loading?: boolean;
}) {
  return (
    <div
      data-testid={testId}
      className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_-12px_rgba(15,23,42,0.18)]"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] font-medium text-slate-500">{label}</p>
        {Icon && (
          <span className="grid size-9 place-items-center rounded-xl" style={{ backgroundColor: `${accent}12`, color: accent }}>
            <Icon className="size-[18px]" strokeWidth={2.2} />
          </span>
        )}
      </div>
      {loading ? (
        <div className="mt-2 h-8 w-32 animate-pulse rounded-lg bg-slate-100" />
      ) : (
        <p data-testid={`${testId}-value`} className="tnum mt-1 text-[28px] leading-tight font-semibold tracking-tight text-slate-900">
          {value}
        </p>
      )}
      {hint && <p className="mt-1.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div>
        <h1 data-testid="page-title" className="text-[28px] font-semibold tracking-tight text-slate-900">
          {title}
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyRow({ cols, text }: { cols: number; text: string }) {
  return (
    <tr>
      <td colSpan={cols} className="py-12 text-center text-sm text-slate-500">
        {text}
      </td>
    </tr>
  );
}
