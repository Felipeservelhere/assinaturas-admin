"""Branded PDF table reports (reportlab)."""

import io
from datetime import datetime

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

NAVY = colors.HexColor("#0f172a")
SLATE = colors.HexColor("#64748b")
LINE = colors.HexColor("#e2e8f0")
ZEBRA = colors.HexColor("#f8fafc")


def brl(v: float) -> str:
    s = f"{v:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"R$ {s}"


def build_pdf(title: str, subtitle: str, head: list[str], rows: list[list], summary: list[tuple[str, str]]) -> bytes:
    buf = io.BytesIO()
    size = landscape(A4) if len(head) > 7 else A4
    doc = SimpleDocTemplate(buf, pagesize=size, leftMargin=14 * mm, rightMargin=14 * mm, topMargin=16 * mm, bottomMargin=16 * mm,
                            title=title, author="CS Hub")
    width = size[0] - 28 * mm
    h1 = ParagraphStyle("h1", fontName="Helvetica-Bold", fontSize=18, textColor=NAVY, leading=22)
    sub = ParagraphStyle("sub", fontName="Helvetica", fontSize=9.5, textColor=SLATE, leading=13)
    cell = ParagraphStyle("cell", fontName="Helvetica", fontSize=8, textColor=NAVY, leading=10)
    head_st = ParagraphStyle("head", fontName="Helvetica-Bold", fontSize=8, textColor=colors.white, leading=10)
    k_lbl = ParagraphStyle("kl", fontName="Helvetica", fontSize=8, textColor=SLATE, leading=10)
    k_val = ParagraphStyle("kv", fontName="Helvetica-Bold", fontSize=13, textColor=NAVY, leading=16)

    story = [
        Paragraph("CS HUB · GESTÃO DE ASSINATURAS", ParagraphStyle("brand", fontName="Helvetica-Bold", fontSize=8, textColor=colors.HexColor("#2563eb"), leading=10)),
        Spacer(1, 3),
        Paragraph(title, h1),
        Paragraph(subtitle, sub),
        Spacer(1, 10),
    ]
    if summary:
        kpis = Table([[[Paragraph(lbl, k_lbl), Paragraph(val, k_val)] for lbl, val in summary]],
                     colWidths=[width / len(summary)] * len(summary))
        kpis.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), ZEBRA), ("BOX", (0, 0), (-1, -1), 0.6, LINE),
            ("INNERGRID", (0, 0), (-1, -1), 0.6, LINE), ("TOPPADDING", (0, 0), (-1, -1), 8),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 8), ("LEFTPADDING", (0, 0), (-1, -1), 10),
        ]))
        story += [kpis, Spacer(1, 12)]

    money_cols = {i for i, h in enumerate(head) if "R$" in h}
    data = [[Paragraph(h, head_st) for h in head]]
    for r in rows:
        data.append([
            Paragraph(brl(v) if isinstance(v, float) or (i in money_cols and isinstance(v, (int, float))) else str(v), cell)
            for i, v in enumerate(r)
        ])
    if len(data) == 1:
        data.append([Paragraph("Nenhum registro.", cell)] + [""] * (len(head) - 1))
    table = Table(data, repeatRows=1, colWidths=[width / len(head)] * len(head))
    style = [
        ("BACKGROUND", (0, 0), (-1, 0), NAVY), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LINEBELOW", (0, 1), (-1, -1), 0.4, LINE),
    ]
    for i in range(2, len(data), 2):
        style.append(("BACKGROUND", (0, i), (-1, i), ZEBRA))
    table.setStyle(TableStyle(style))
    story.append(table)

    def footer(canvas, _doc):
        canvas.saveState()
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(SLATE)
        canvas.drawString(14 * mm, 9 * mm, f"Gerado em {datetime.now().strftime('%d/%m/%Y %H:%M')} · CS Hub")
        canvas.drawRightString(size[0] - 14 * mm, 9 * mm, f"Página {_doc.page}")
        canvas.restoreState()

    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return buf.getvalue()
