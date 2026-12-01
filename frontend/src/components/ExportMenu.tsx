import { Download, FileDown } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { buttonVariants } from "@/components/ui/button";
import type { SystemName } from "@/lib/types";

export type Dataset = "clientes" | "pagamentos" | "mrr" | "representantes" | "representante" | "contador";

export const exportUrl = (dataset: Dataset, system: SystemName | null, refId?: string) =>
  `/api/export?dataset=${dataset}&format=pdf${system ? `&system=${system}` : ""}${refId ? `&ref_id=${refId}` : ""}`;

export const download = (url: string) => window.location.assign(url);

const LABELS: Record<Dataset, string> = {
  clientes: "Cadastros", pagamentos: "Pagamentos", mrr: "Receita & projeção",
  representantes: "Representantes", representante: "Representante", contador: "Contador",
};

export default function ExportMenu({ system, datasets, label = "Relatório PDF" }: { system: SystemName | null; datasets: Dataset[]; label?: string }) {
  if (datasets.length === 1) {
    return (
      <button data-testid={`export-${datasets[0]}-pdf`} onClick={() => download(exportUrl(datasets[0], system))} className={buttonVariants({ variant: "outline", className: "h-9 rounded-xl" })}>
        <FileDown className="size-4" /> {label}
      </button>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger data-testid="export-menu-trigger" className={buttonVariants({ variant: "outline", className: "h-9 rounded-xl" })}>
        <Download className="size-4" /> {label}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>Gerar PDF</DropdownMenuLabel>
        {datasets.map((d) => (
          <DropdownMenuItem key={d} data-testid={`export-${d}-pdf`} onClick={() => download(exportUrl(d, system))}>
            <FileDown className="size-4" /> {LABELS[d]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
