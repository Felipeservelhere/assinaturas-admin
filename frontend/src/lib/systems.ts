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

const ASSETS = "https://customer-assets-lqy194kg.emergentagent.net/job_assinaturas-admin--9dlyxaqc/artifacts";

export const SYSTEMS: SystemMeta[] = [
  { name: "CSGourmet", color: "#ea580c", soft: "#fff7ed", icon: ChefHat, logo: `${ASSETS}/966f1cfbd137ddf9_android-chrome-512x512.png`, tagline: "Restaurantes & food service" },
  { name: "CSEmp", color: "#2563eb", soft: "#eff6ff", icon: Building2, logo: `${ASSETS}/9c9132202f94e164_csemp-icone-azul-256.png`, tagline: "Gestão empresarial & varejo" },
  { name: "CSEmite", color: "#16a34a", soft: "#f0fdf4", icon: ReceiptText, logo: `${ASSETS}/c2fcde586339be39_csemite-mark.png`, tagline: "Emissão de notas fiscais" },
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
