import { useCallback, useEffect, useRef, useState } from "react";
import { Download, ExternalLink, FileText, Loader2, Printer, Share2, TriangleAlert, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { linkPainel } from "@/lib/csadmin";

export interface PdfPedido { url: string; titulo: string; nome: string; sub?: string }

/*
 * Relatório em PDF num modal no meio da tela, como o visualizador do painel antigo.
 *
 * O servidor (nginx) manda CSP "default-src 'self'; object-src 'none'; frame-ancestors 'none'" e
 * X-Frame-Options DENY: nenhum PDF abre embutido (iframe/object), nem como cópia local (blob). Por
 * isso as páginas são desenhadas em <canvas> com o pdf.js do próprio painel (assets/pdfjs, que a
 * CSP aceita por ser do mesmo domínio). Imprimir monta uma camada só com as páginas e chama
 * window.print(); o CSS de impressão (index.css) esconde o resto.
 */
interface PdfPagina {
  getViewport(o: { scale: number }): { width: number; height: number };
  render(o: { canvasContext: CanvasRenderingContext2D; viewport: unknown }): { promise: Promise<void> };
}
interface PdfDoc { numPages: number; getPage(n: number): Promise<PdfPagina> }
interface PdfLib {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument(o: { data: Uint8Array; isEvalSupported: boolean }): { promise: Promise<PdfDoc>; destroy(): void };
}
declare global { interface Window { pdfjsLib?: PdfLib } }

let carregando: Promise<PdfLib> | null = null;
function carregarPdfjs(): Promise<PdfLib> {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (!carregando) {
    carregando = new Promise<PdfLib>((ok, falha) => {
      const s = document.createElement("script");
      s.src = linkPainel("assets/pdfjs/pdf.min.js") ?? "";
      s.onload = () => {
        const lib = window.pdfjsLib;
        if (!lib) { carregando = null; falha(new Error("O visualizador de PDF não abriu neste navegador. Use Baixar.")); return; }
        lib.GlobalWorkerOptions.workerSrc = linkPainel("assets/pdfjs/pdf.worker.min.js") ?? "";
        ok(lib);
      };
      s.onerror = () => { carregando = null; falha(new Error("Não deu para carregar o visualizador de PDF.")); };
      document.head.appendChild(s);
    });
  }
  return carregando;
}

async function comLimite<T>(promessa: Promise<T>, ms: number, mensagem: string, aoEstourar?: () => void): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  const prazo = new Promise<never>((_, falha) => {
    t = setTimeout(() => { try { aoEstourar?.(); } catch { /* a limpeza nunca atrapalha */ } falha(new Error(`${mensagem} (passou de ${Math.round(ms / 1000)} s)`)); }, ms);
  });
  try { return await Promise.race([promessa, prazo]); } finally { clearTimeout(t); }
}

/** semWorker: faz o Worker falhar de propósito, e o pdf.js roda na própria página (mais lento, mas não depende dele). */
async function abrirDocumento(lib: PdfLib, blob: Blob, semWorker: boolean) {
  const dados = new Uint8Array(await blob.arrayBuffer());
  const original = window.Worker;
  if (semWorker) window.Worker = function () { throw new Error("worker desligado de propósito"); } as unknown as typeof Worker;
  try { return lib.getDocument({ data: dados, isEvalSupported: false }); } finally { window.Worker = original; }
}

export function PdfModal({ pedido, onClose }: { pedido: PdfPedido | null; onClose: () => void }) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [paginas, setPaginas] = useState(0);
  const [pronto, setPronto] = useState(false);
  const [erro, setErro] = useState("");
  const [aberto, setAberto] = useState<HTMLDivElement | null>(null); // a área das páginas, quando existe
  const area = useRef<HTMLDivElement | null>(null);
  const refArea = useCallback((el: HTMLDivElement | null) => { area.current = el; setAberto(el); }, []);

  useEffect(() => {
    if (!pedido || !aberto) return;
    let vivo = true;
    let criado: string | null = null;
    setBlobUrl(null); setArquivo(null); setErro(""); setPaginas(0); setPronto(false);
    aberto.textContent = "";
    (async () => {
      try {
        const r = await fetch(pedido.url, { credentials: "same-origin" });
        const tipo = r.headers.get("content-type") ?? "";
        if (!r.ok || !tipo.includes("pdf")) {
          const j = await r.json().catch(() => null) as { error?: string } | null;
          throw new Error(j?.error || ([502, 503, 504, 524].includes(r.status) ? `O servidor demorou demais e desistiu (erro ${r.status}). Tente de novo em instantes.` : `O painel não gerou o PDF (${r.status}).`));
        }
        const blob = await r.blob();
        if (!vivo) return;
        criado = URL.createObjectURL(blob);
        setArquivo(new File([blob], pedido.nome, { type: "application/pdf" }));
        setBlobUrl(criado); // Baixar e Compartilhar já valem, mesmo se o visualizador não abrir
        const lib = await carregarPdfjs();
        let doc: PdfDoc;
        try {
          const t1 = await abrirDocumento(lib, blob, false);
          doc = await comLimite(t1.promise, 8000, "O leitor de PDF não respondeu", () => t1.destroy());
        } catch {
          const t2 = await abrirDocumento(lib, blob, true);
          doc = await comLimite(t2.promise, 15000, "O leitor de PDF não respondeu nem sem worker", () => t2.destroy());
        }
        if (!vivo) return;
        setPaginas(doc.numPages);
        // 2.5x: sai nítido no papel (A4 a ~180 dpi); na tela o CSS encolhe para a largura do modal
        for (let n = 1; n <= doc.numPages; n++) {
          if (!vivo) return;
          const pag = await comLimite(doc.getPage(n), 15000, `O visualizador travou na página ${n}`);
          const vp = pag.getViewport({ scale: 2.5 });
          const tela = document.createElement("canvas");
          tela.width = Math.floor(vp.width); tela.height = Math.floor(vp.height);
          tela.setAttribute("aria-label", `Página ${n}`);
          tela.className = "mx-auto mb-3 block h-auto w-full max-w-[820px] bg-white shadow-md";
          aberto.appendChild(tela);
          const ctx = tela.getContext("2d");
          if (!ctx) throw new Error("O navegador não conseguiu desenhar a página.");
          await comLimite(pag.render({ canvasContext: ctx, viewport: vp }).promise, 30000, `O visualizador travou ao desenhar a página ${n}`);
        }
        if (vivo) setPronto(true);
      } catch (e) {
        if (vivo) setErro(e instanceof Error ? e.message : "Não foi possível gerar o PDF.");
      }
    })();
    return () => { vivo = false; if (criado) URL.revokeObjectURL(criado); };
  }, [pedido, aberto]);

  const imprimir = () => {
    const paginasTela = area.current?.querySelectorAll("canvas");
    if (!paginasTela?.length) return;
    const camada = document.createElement("div");
    camada.id = "pdf-print-layer";
    paginasTela.forEach((c) => {
      const img = document.createElement("img");
      img.src = c.toDataURL("image/png"); // data: é aceito pela CSP (img-src 'self' data:)
      camada.appendChild(img);
    });
    document.body.appendChild(camada);
    document.body.classList.add("imprimindo-pdf");
    const tirar = () => { document.body.classList.remove("imprimindo-pdf"); camada.remove(); };
    window.addEventListener("afterprint", tirar, { once: true });
    window.print();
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
            <DialogDescription className="truncate text-[12.5px] text-slate-500">
              {pronto ? `${paginas} página${paginas === 1 ? "" : "s"}` : (pedido?.sub ?? "PDF pronto para imprimir ou mandar")}
            </DialogDescription>
          </div>
          <div className="flex items-center gap-1.5">
            <Button data-testid="pdf-imprimir" onClick={imprimir} disabled={!pronto} className="h-9 rounded-xl bg-blue-600 px-3.5 text-white hover:bg-blue-700">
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

        <div className="relative flex-1 overflow-y-auto bg-slate-100 p-3 sm:p-4" data-testid="pdf-frame">
          {/* As páginas entram aqui, desenhadas pelo pdf.js. Fica sempre no DOM para o efeito achá-la. */}
          <div ref={refArea} />
          {erro ? (
            <div className="grid min-h-full place-items-center p-6 text-center">
              <div className="max-w-sm space-y-3">
                <TriangleAlert className="mx-auto size-8 text-amber-500" />
                <p className="font-semibold text-slate-800">Não deu para gerar o PDF</p>
                <p className="text-sm text-slate-500">{erro}</p>
                {blobUrl && (
                  <a href={blobUrl} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                    <ExternalLink className="size-4" /> Abrir em outra aba
                  </a>
                )}
              </div>
            </div>
          ) : !pronto && paginas === 0 ? (
            <div className="grid min-h-[60%] place-items-center text-sm text-slate-500">
              <span className="flex flex-col items-center gap-2"><Loader2 className="size-7 animate-spin text-blue-600" />{blobUrl ? "Abrindo o PDF…" : "Gerando o relatório…"}</span>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
