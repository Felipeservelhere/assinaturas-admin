import { useEffect, useRef, useState } from "react";
import { Download, ExternalLink, FileText, Loader2, Printer, Share2, TriangleAlert, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export interface PdfPedido { url: string; titulo: string; nome: string; sub?: string }

/**
 * Relatório em PDF num modal no meio da tela (como o visualizador do painel antigo).
 * O painel responde com "X-Frame-Options: DENY", então não dá para pôr a URL num iframe: o PDF é
 * baixado primeiro e mostrado a partir de uma cópia local (blob), que não carrega essa trava.
 * Celular sem leitor de PDF embutido: mostra os botões (abrir / baixar / compartilhar).
 */
export function PdfModal({ pedido, onClose }: { pedido: PdfPedido | null; onClose: () => void }) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erro, setErro] = useState("");
  const frame = useRef<HTMLIFrameElement>(null);
  const temLeitor = typeof navigator !== "undefined" && (navigator as Navigator & { pdfViewerEnabled?: boolean }).pdfViewerEnabled !== false;

  useEffect(() => {
    if (!pedido) return;
    let vivo = true;
    let criado: string | null = null;
    setBlobUrl(null); setArquivo(null); setErro("");
    (async () => {
      try {
        const r = await fetch(pedido.url, { credentials: "same-origin" });
        const tipo = r.headers.get("content-type") ?? "";
        if (!r.ok || !tipo.includes("pdf")) {
          const j = await r.json().catch(() => null) as { error?: string } | null;
          throw new Error(j?.error || `O painel não gerou o PDF (${r.status}).`);
        }
        const blob = await r.blob();
        if (!vivo) return;
        criado = URL.createObjectURL(blob);
        setArquivo(new File([blob], pedido.nome, { type: "application/pdf" }));
        setBlobUrl(criado);
      } catch (e) {
        if (vivo) setErro(e instanceof Error ? e.message : "Não foi possível gerar o PDF.");
      }
    })();
    return () => { vivo = false; if (criado) URL.revokeObjectURL(criado); };
  }, [pedido]);

  const imprimir = () => {
    try { frame.current?.contentWindow?.focus(); frame.current?.contentWindow?.print(); }
    catch { if (blobUrl) window.open(blobUrl, "_blank"); }
  };
  const compartilhar = async () => {
    if (!arquivo) return;
    try {
      if (navigator.canShare?.({ files: [arquivo] })) await navigator.share({ files: [arquivo], title: pedido?.titulo });
      else if (blobUrl) window.open(blobUrl, "_blank");
    } catch { /* cancelou */ }
  };

  return (
    <Dialog open={pedido !== null} onOpenChange={(o: boolean) => !o && onClose()}>
      <DialogContent showCloseButton={false} data-testid="pdf-modal"
        className="flex h-[min(92dvh,900px)] w-[min(96vw,1000px)] max-w-none flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:max-w-none">
        <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600"><FileText className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <DialogTitle className="truncate text-[16px] font-bold text-slate-900">{pedido?.titulo}</DialogTitle>
            <DialogDescription className="truncate text-[12.5px] text-slate-500">{pedido?.sub ?? "PDF pronto para imprimir ou mandar"}</DialogDescription>
          </div>
          <div className="flex items-center gap-1.5">
            <Button data-testid="pdf-imprimir" onClick={imprimir} disabled={!blobUrl || !temLeitor} className="h-9 rounded-xl bg-blue-600 px-3.5 text-white hover:bg-blue-700">
              <Printer className="size-4" /> <span className="hidden sm:inline">Imprimir</span>
            </Button>
            <a href={blobUrl ?? undefined} download={pedido?.nome} title="Baixar"
              className={`grid size-9 place-items-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 ${blobUrl ? "" : "pointer-events-none opacity-50"}`}>
              <Download className="size-4" />
            </a>
            <button type="button" onClick={compartilhar} disabled={!arquivo} title="Compartilhar"
              className="grid size-9 place-items-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50">
              <Share2 className="size-4" />
            </button>
            <button type="button" onClick={onClose} title="Fechar" data-testid="pdf-fechar"
              className="grid size-9 place-items-center rounded-xl text-slate-500 hover:bg-slate-100"><X className="size-5" /></button>
          </div>
        </div>

        <div className="relative flex-1 bg-slate-100">
          {erro ? (
            <div className="grid h-full place-items-center p-6 text-center">
              <div className="max-w-sm space-y-2">
                <TriangleAlert className="mx-auto size-8 text-amber-500" />
                <p className="font-semibold text-slate-800">Não deu para gerar o PDF</p>
                <p className="text-sm text-slate-500">{erro}</p>
              </div>
            </div>
          ) : !blobUrl ? (
            <div className="grid h-full place-items-center text-sm text-slate-500">
              <span className="flex flex-col items-center gap-2"><Loader2 className="size-7 animate-spin text-blue-600" />Gerando o relatório…</span>
            </div>
          ) : temLeitor ? (
            <iframe ref={frame} data-testid="pdf-frame" title={pedido?.titulo} src={blobUrl} className="size-full border-0" />
          ) : (
            <div className="grid h-full place-items-center p-6 text-center">
              <div className="max-w-xs space-y-3">
                <FileText className="mx-auto size-10 text-blue-600" />
                <p className="font-semibold text-slate-800">Relatório pronto</p>
                <p className="text-sm text-slate-500">Este aparelho não mostra PDF dentro da página. Abra, baixe ou mande pelo compartilhar.</p>
                <a href={blobUrl} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white">
                  <ExternalLink className="size-4" /> Abrir o PDF
                </a>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
