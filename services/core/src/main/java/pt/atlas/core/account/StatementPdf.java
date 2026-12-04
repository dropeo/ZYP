package pt.atlas.core.account;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.text.NumberFormat;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;

import org.openpdf.text.Document;
import org.openpdf.text.Element;
import org.openpdf.text.Font;
import org.openpdf.text.PageSize;
import org.openpdf.text.Paragraph;
import org.openpdf.text.Phrase;
import org.openpdf.text.pdf.PdfPCell;
import org.openpdf.text.pdf.PdfPTable;
import org.openpdf.text.pdf.PdfWriter;
import org.springframework.stereotype.Component;

import pt.atlas.core.common.Iban;
import pt.atlas.core.customer.Customer;

/** Extrato mensal em PDF: saldo inicial, movimentos e saldo final. */
@Component
public class StatementPdf {

    private static final ZoneId LISBON = ZoneId.of("Europe/Lisbon");
    private static final Locale PT = Locale.forLanguageTag("pt-PT");
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter MONTH = DateTimeFormatter.ofPattern("MMMM 'de' yyyy", PT);
    private static final Color INK = new Color(0x1b, 0x23, 0x3b);
    private static final Color MUTED = new Color(0x6b, 0x72, 0x80);
    private static final Color LINE = new Color(0xe5, 0xe7, 0xeb);

    private final AccountQueries queries;

    public StatementPdf(AccountQueries queries) {
        this.queries = queries;
    }

    public byte[] render(Customer customer, Account account, YearMonth month) {
        Instant from = month.atDay(1).atStartOfDay(LISBON).toInstant();
        Instant to = month.plusMonths(1).atDay(1).atStartOfDay(LISBON).toInstant();
        BigDecimal opening = queries.balanceAt(account.id(), from);
        List<AccountQueries.Movement> movements = queries.movementsBetween(account.id(), from, to);
        BigDecimal closing = movements.isEmpty() ? opening : movements.getLast().balanceAfter();

        Font title = new Font(Font.HELVETICA, 18, Font.BOLD, INK);
        Font label = new Font(Font.HELVETICA, 8, Font.NORMAL, MUTED);
        Font body = new Font(Font.HELVETICA, 9, Font.NORMAL, INK);
        Font bold = new Font(Font.HELVETICA, 9, Font.BOLD, INK);

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        Document doc = new Document(PageSize.A4, 40, 40, 40, 40);
        PdfWriter.getInstance(doc, out);
        doc.addTitle("Extrato " + month);
        doc.addAuthor("Atlas");
        doc.open();

        doc.add(new Paragraph("Atlas", title));
        doc.add(new Paragraph("Extrato de conta · " + MONTH.format(month), label));
        doc.add(new Paragraph(" "));

        PdfPTable head = new PdfPTable(new float[] {1.4f, 2f, 1f});
        head.setWidthPercentage(100);
        head.addCell(field("Titular", customer.fullName(), label, bold));
        head.addCell(field("IBAN", Iban.format(account.iban()), label, bold));
        head.addCell(field("Conta", account.name(), label, bold));
        doc.add(head);
        doc.add(new Paragraph(" "));

        PdfPTable table = new PdfPTable(new float[] {1.1f, 3.4f, 1.3f, 1.3f});
        table.setWidthPercentage(100);
        table.setHeaderRows(1);
        for (String h : List.of("Data", "Descrição", "Montante", "Saldo")) {
            PdfPCell c = cell(h, label, h.equals("Data") || h.equals("Descrição") ? Element.ALIGN_LEFT : Element.ALIGN_RIGHT);
            c.setBorderWidthBottom(1f);
            table.addCell(c);
        }
        table.addCell(cell(DAY.format(month.atDay(1)), body, Element.ALIGN_LEFT));
        table.addCell(cell("Saldo inicial", bold, Element.ALIGN_LEFT));
        table.addCell(cell("", body, Element.ALIGN_RIGHT));
        table.addCell(cell(eur(opening), bold, Element.ALIGN_RIGHT));
        for (AccountQueries.Movement m : movements) {
            String text = m.counterparty() == null ? m.description() : m.description() + " · " + m.counterparty();
            table.addCell(cell(DAY.format(m.bookedAt().atZoneSameInstant(LISBON)), body, Element.ALIGN_LEFT));
            table.addCell(cell(text, body, Element.ALIGN_LEFT));
            table.addCell(cell(eur(m.amount()), body, Element.ALIGN_RIGHT));
            table.addCell(cell(eur(m.balanceAfter()), body, Element.ALIGN_RIGHT));
        }
        table.addCell(cell("", body, Element.ALIGN_LEFT));
        table.addCell(cell("Saldo final", bold, Element.ALIGN_LEFT));
        table.addCell(cell("", body, Element.ALIGN_RIGHT));
        table.addCell(cell(eur(closing), bold, Element.ALIGN_RIGHT));
        doc.add(table);

        doc.add(new Paragraph(" "));
        doc.add(new Paragraph("Documento gerado pelo Atlas, um banco fictício criado para demonstração.", label));
        doc.close();
        return out.toByteArray();
    }

    private static PdfPCell field(String name, String value, Font label, Font bold) {
        PdfPCell c = new PdfPCell();
        c.setBorder(0);
        c.addElement(new Paragraph(name, label));
        c.addElement(new Paragraph(value, bold));
        return c;
    }

    private static PdfPCell cell(String text, Font font, int align) {
        PdfPCell c = new PdfPCell(new Phrase(text, font));
        c.setHorizontalAlignment(align);
        c.setBorder(PdfPCell.BOTTOM);
        c.setBorderColor(LINE);
        c.setPaddingTop(5);
        c.setPaddingBottom(5);
        return c;
    }

    static String eur(BigDecimal value) {
        NumberFormat f = NumberFormat.getCurrencyInstance(PT);
        return f.format(value);
    }
}
