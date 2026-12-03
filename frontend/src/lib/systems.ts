import { ChefHat, Building2, ReceiptText } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import type { SystemName } from "@/lib/types";

const brlFmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const compactFmt = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });

export const brl = (v: number) => brlFmt.format(v);
export const brlCompact = (v: number) => `R$ ${compactFmt.format(v)}`;
export const pct = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
export const dateBR = (iso: string | null) => {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
};

export interface SystemMeta {
  name: SystemName;
  color: string;
  soft: string;
  icon: LucideIcon;
  logo: string;
  tagline: string;
}

// Logos dentro do próprio app (public/sistemas): a CSP do servidor só aceita imagem do mesmo domínio.
const PUB = import.meta.env.BASE_URL;

export const SYSTEMS: SystemMeta[] = [
  { name: "CSGourmet", color: "#ea580c", soft: "#fff7ed", icon: ChefHat, logo: `${PUB}sistemas/csgourmet.png`, tagline: "Restaurantes & food service" },
  { name: "CSEmp", color: "#2563eb", soft: "#eff6ff", icon: Building2, logo: `${PUB}sistemas/csemp.png`, tagline: "Gestão empresarial & varejo" },
  { name: "CSEmite", color: "#16a34a", soft: "#f0fdf4", icon: ReceiptText, logo: `${PUB}sistemas/csemite.png`, tagline: "Emissão de notas fiscais" },
];

export const SYSTEM_BY_NAME = Object.fromEntries(SYSTEMS.map((s) => [s.name, s])) as Record<SystemName, SystemMeta>;

export const PLANS: Record<SystemName, { name: string; amount: number }[]> = {
  CSGourmet: [{ name: "Essencial", amount: 149.9 }, { name: "Profissional", amount: 249.9 }, { name: "Rede", amount: 449 }],
  CSEmp: [{ name: "Start", amount: 129.9 }, { name: "Business", amount: 289.9 }, { name: "Enterprise", amount: 499 }],
  CSEmite: [{ name: "Básico", amount: 89.9 }, { name: "Plus", amount: 159.9 }, { name: "Ilimitado", amount: 299 }],
};

/** Active system scope lives in the URL (?sistema=CSGourmet) so it survives navigation. */
export function useSystemScope(): [SystemName | null, (s: SystemName | null) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get("sistema");
  const current = SYSTEMS.some((s) => s.name === raw) ? (raw as SystemName) : null;
  const set = (s: SystemName | null) => {
    const next = new URLSearchParams(params);
    if (s) next.set("sistema", s);
    else next.delete("sistema");
    setParams(next);
  };
  return [current, set];
}

export const scopeQuery = (s: SystemName | null) => (s ? `?system=${s}` : "");
