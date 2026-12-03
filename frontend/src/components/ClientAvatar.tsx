import {
  Beef, Beer, Building2, Calculator, Camera, Car, Coffee, Croissant, Dumbbell, Fish, Flame, HardHat, IceCreamCone,
  Lightbulb, Package, Paintbrush, Palette, PenTool, Pill, Pizza, Sandwich, Scale, Shirt, ShoppingBag, Stethoscope,
  Store, Truck, User, UtensilsCrossed, Wheat, Wrench, Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

// Simulated brand marks: each demo client gets a business-type icon on its own gradient.
const RULES: [RegExp, LucideIcon][] = [
  [/pizza/i, Pizza], [/sushi/i, Fish], [/hamburg|burger/i, Beef], [/açaí|acai|sorvet/i, IceCreamCone],
  [/padaria|pão/i, Croissant], [/caf[eé]/i, Coffee], [/churrasc/i, Flame], [/bar |boteco/i, Beer],
  [/lanchonete/i, Sandwich], [/cantina|bistr|restaurante/i, UtensilsCrossed], [/tinta/i, Paintbrush],
  [/constru/i, HardHat], [/auto|peças/i, Car], [/distribui|atacad|logíst/i, Package], [/moda|confec/i, Shirt],
  [/eletro/i, Zap], [/farmácia/i, Pill], [/papelaria/i, PenTool], [/agro/i, Wheat], [/transport/i, Truck],
  [/contab|contáb|fiscal|balanço/i, Calculator], [/clínica|odonto/i, Stethoscope], [/tech|assist/i, Wrench],
  [/advoga/i, Scale], [/foto|studio/i, Camera], [/academia/i, Dumbbell], [/consult/i, Lightbulb],
  [/design/i, Palette], [/comercial/i, ShoppingBag], [/mei\b/i, User], [/escritório/i, Building2],
];

const GRADIENTS = [
  ["#f97316", "#e11d48"], ["#0ea5e9", "#2563eb"], ["#10b981", "#0d9488"], ["#8b5cf6", "#6d28d9"],
  ["#f59e0b", "#ea580c"], ["#ec4899", "#be185d"], ["#14b8a6", "#0369a1"], ["#64748b", "#0f172a"],
  ["#84cc16", "#15803d"], ["#ef4444", "#9f1239"],
];

const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

export function brandFor(name: string) {
  const icon = RULES.find(([re]) => re.test(name))?.[1] ?? Store;
  const [from, to] = GRADIENTS[hash(name) % GRADIENTS.length];
  return { icon, from, to };
}

/** Logo real da empresa (do painel) quando existe; se não houver ou falhar, o ícone colorido. */
export function ClientAvatar({ name, size = 36, className, logo }: { name: string; size?: number; className?: string; logo?: string | null }) {
  const [falhou, setFalhou] = useState(false);
  const { icon: Icon, from, to } = brandFor(name);
  if (logo && !falhou) {
    return (
      <span
        data-testid="client-avatar"
        title={name}
        className={cn("relative inline-grid shrink-0 place-items-center overflow-hidden rounded-[30%] bg-white ring-1 ring-slate-200 shadow-[0_4px_10px_-6px_rgba(15,23,42,0.35)]", className)}
        style={{ width: size, height: size }}
      >
        <img src={logo} alt="" loading="lazy" decoding="async" onError={() => setFalhou(true)} className="fade-in size-full object-contain p-[8%]" />
      </span>
    );
  }
  return (
    <span
      data-testid="client-avatar"
      title={name}
      className={cn("relative inline-grid shrink-0 place-items-center overflow-hidden rounded-[30%] text-white shadow-[0_4px_10px_-4px_rgba(15,23,42,0.45)]", className)}
      style={{ width: size, height: size, background: `linear-gradient(140deg, ${from}, ${to})` }}
    >
      <span className="absolute inset-x-0 top-0 h-1/2 bg-white/15" />
      <Icon className="relative" style={{ width: size * 0.5, height: size * 0.5 }} strokeWidth={2.1} />
    </span>
  );
}

export function PersonAvatar({ name, size = 40, className }: { name: string; size?: number; className?: string }) {
  const [from, to] = GRADIENTS[hash(name) % GRADIENTS.length];
  const ini = name.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return (
    <span
      className={cn("inline-grid shrink-0 place-items-center rounded-full font-semibold text-white ring-2 ring-white", className)}
      style={{ width: size, height: size, fontSize: size * 0.36, background: `linear-gradient(140deg, ${from}, ${to})` }}
    >
      {ini}
    </span>
  );
}
