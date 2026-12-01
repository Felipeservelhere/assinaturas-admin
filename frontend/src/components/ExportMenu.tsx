import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { buttonVariants } from "@/components/ui/button";
import type { SystemName } from "@/lib/types";

export type Dataset = "clientes" | "pagamentos" | "mrr" | "representantes" | "representante" | "contador";

export const exportUrl = (dataset: Dataset, format: "csv" | "xlsx", system: SystemName | null, refId?: string) =>
  `/api/export?dataset=${dataset}&format=${format}${system ? `&system=${system}` : ""}${refId ? `&ref_id=${refId}` : ""}`;

export const download = (url: string) => window.location.assign(url);

const LABELS: Record<Dataset, string> = {
  clientes: "Cadastros", pagamentos: "Pagamentos", mrr: "MRR & projeção",
  representantes: "Representantes", representante: "Representante", contador: "Contador",
};

export default function ExportMenu({ system, datasets, label = "Exportar" }: { system: SystemName | null; datasets: Dataset[]; label?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger data-testid="export-menu-trigger" className={buttonVariants({ variant: "outline", className: "h-9" })}>
        <Download className="size-4" /> {label}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {datasets.map((d, i) => (
          <DropdownMenuGroup key={d}>
            {i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel>{LABELS[d]}</DropdownMenuLabel>
            <DropdownMenuItem data-testid={`export-${d}-xlsx`} onClick={() => download(exportUrl(d, "xlsx", system))}>
              <FileSpreadsheet className="size-4" /> Excel (.xlsx)
            </DropdownMenuItem>
            <DropdownMenuItem data-testid={`export-${d}-csv`} onClick={() => download(exportUrl(d, "csv", system))}>
              <FileText className="size-4" /> CSV (;)
            </DropdownMenuItem>
          </DropdownMenuGroup>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
