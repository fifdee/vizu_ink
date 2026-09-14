"""Buyer-facing, selectable-text PDF with persistent Google Drive links."""
import io
from pathlib import Path
from xml.sax.saxutils import escape, quoteattr

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, KeepTogether


def build_delivery_pdf(shop_name, title, files, folder_url):
    if 'VizuSans' not in pdfmetrics.getRegisteredFontNames():
        pdfmetrics.registerFont(TTFont('VizuSans', str(Path(__file__).parent / 'fonts' / 'DejaVuSans.ttf')))
    output = io.BytesIO()
    doc = SimpleDocTemplate(output, pagesize=(210 * mm, 297 * mm), leftMargin=22 * mm, rightMargin=22 * mm,
                            topMargin=22 * mm, bottomMargin=22 * mm, title=f'Your downloads - {shop_name}', author=shop_name)
    body = ParagraphStyle('body', fontName='VizuSans', fontSize=10, leading=16, textColor=colors.HexColor('#334155'), spaceAfter=10)
    heading = ParagraphStyle('heading', parent=body, fontSize=27, leading=34, textColor=colors.HexColor('#18243b'), spaceAfter=16)
    label = ParagraphStyle('label', parent=body, fontSize=11, leading=17, textColor=colors.HexColor('#6d28d9'), spaceAfter=12)
    small = ParagraphStyle('small', parent=body, fontSize=8, leading=12, textColor=colors.HexColor('#64748b'))
    link = lambda text, url: f'<link href={quoteattr(url)} color="#6d28d9"><u>{escape(text)}</u></link>'
    story = [Paragraph(escape(shop_name), label), Spacer(1, 10 * mm), Paragraph('Thank you<br/>for your purchase!', heading),
             Paragraph(escape(title), label), Paragraph('Your digital files are ready. Thank you for supporting our shop and choosing our designs.', body),
             Spacer(1, 4 * mm), Paragraph(link('Open your download folder', folder_url), label),
             Paragraph('Open the folder to download all files, or use the individual links below. If Google shows a preview, select Download. Large files may require an additional confirmation.', body), Spacer(1, 3 * mm)]
    for index, item in enumerate(files, 1):
        story.append(KeepTogether([Paragraph(f'{index:02d}  {escape(item["name"])}', body),
                                   Paragraph(link('Download file', item['url']), label), Spacer(1, 3 * mm)]))
    story += [Spacer(1, 5 * mm), Paragraph('Keep this PDF for future downloads', label),
              Paragraph('These links have no scheduled expiry. Access remains available while the shop keeps the files and sharing permissions in Google Drive. If you have trouble downloading, please contact the shop through your Etsy purchase.', body),
              Paragraph('This purchase contains digital files. No physical item will be shipped.', small)]
    def footer(canvas, document):
        canvas.setStrokeColor(colors.HexColor('#e2e8f0'))
        canvas.line(22 * mm, 17 * mm, 188 * mm, 17 * mm)
        canvas.setFont('VizuSans', 8)
        canvas.setFillColor(colors.HexColor('#64748b'))
        canvas.drawString(22 * mm, 12 * mm, 'Your digital downloads')
        canvas.drawRightString(188 * mm, 12 * mm, str(document.page))
    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return output.getvalue()
