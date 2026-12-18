import {
  customerTechnicalRows,
  maintenanceTotals,
  photoCategories,
  readTechnicalData,
  type TechnicalData,
} from "./technical-order";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { brl, DEFAULT_COMPANY_DOCUMENT, fmtCnpj, fmtDate, fmtDateOnly } from "./format";

export interface PdfCompany {
  name: string;
  whatsapp?: string | null;
  instagram?: string | null;
  address?: string | null;
  document?: string | null;
  logo_url?: string | null;
  executor_signature?: string | null;
}

export interface PdfItem {
  description: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
}

export interface ClosureByMethod {
  cash?: number;
  pix?: number;
  debit?: number;
  credit?: number;
  other?: number;
}

/** Cash entry rendered in the closure receipt items table. */
export interface ClosureReceiptItem {
  created_at: string;
  type?: string | null;
  description?: string | null;
  category?: string | null;
  payment_method?: string | null;
  amount: number;
}

// jspdf-autotable attaches `lastAutoTable` to the doc at runtime but does
// not declare it in its published types.
interface JsPdfWithAutoTable extends jsPDF {
  lastAutoTable: { finalY: number };
}

function lastAutoTableFinalY(doc: jsPDF): number {
  return (doc as JsPdfWithAutoTable).lastAutoTable.finalY;
}

async function loadLogo(url?: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { mode: "cors" });
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}


// Assinatura do executor (imagem salva nas Configurações, data URL).
// Desenha sobre a linha do responsável, sem expor em página pública:
// o PDF é gerado com a sessão da equipe a partir de company_settings.
function drawExecutorSignature(doc: jsPDF, signature: string | null | undefined, lineY: number, x = 122) {
  if (!signature?.startsWith("data:image/")) return;
  try {
    const width = 46;
    const height = 25;
    doc.addImage(signature, "PNG", x, lineY - height + 2, width, height, undefined, "FAST");
  } catch {
    /* imagem inválida: mantém só a linha para assinar à mão */
  }
}

function header(doc: jsPDF, company: PdfCompany, title: string, logoData: string | null) {
  doc.setFillColor(34, 38, 70);
  doc.rect(0, 0, 210, 32, "F");
  if (logoData) {
    try {
      doc.addImage(logoData, "PNG", 14, 5, 22, 22, undefined, "FAST");
    } catch {
      /* ignore invalid logo */
    }
  }
  const textX = logoData ? 40 : 14;
  doc.setTextColor(255, 215, 130);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(company.name, textX, 14);
  doc.setTextColor(245, 245, 245);
  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  const contact = [
    `CNPJ: ${fmtCnpj(company.document || DEFAULT_COMPANY_DOCUMENT)}`,
    company.whatsapp ? `WhatsApp: ${company.whatsapp}` : null,
    company.instagram ? `Instagram: ${company.instagram}` : null,
  ]
    .filter(Boolean)
    .join("   •   ");
  if (contact) doc.text(contact, textX, 21);
  if (company.address) {
    const lines = doc.splitTextToSize(company.address, 160);
    doc.text(lines, textX, 27);
  }
  doc.setTextColor(34, 38, 70);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(title, 14, 42);
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.6);
  doc.line(14, 44, 196, 44);
  doc.setLineWidth(0.2);
}

function footer(doc: jsPDF, company: PdfCompany) {
  const h = doc.internal.pageSize.getHeight();
  doc.setFillColor(34, 38, 70);
  doc.rect(0, h - 22, 210, 22, "F");
  doc.setTextColor(255, 215, 130);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(company.name, 14, h - 14);
  doc.setTextColor(240);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  const line1 = [
    `CNPJ ${fmtCnpj(company.document || DEFAULT_COMPANY_DOCUMENT)}`,
    company.whatsapp ? `WhatsApp ${company.whatsapp}` : null,
    company.instagram ? `Instagram ${company.instagram}` : null,
  ]
    .filter(Boolean)
    .join("   •   ");
  if (line1) doc.text(line1, 14, h - 9);
  if (company.address) {
    const lines = doc.splitTextToSize(company.address, 180);
    doc.text(lines, 14, h - 4);
  }
  doc.setTextColor(200);
  doc.setFontSize(7);
  doc.text(`Gerado em ${new Date().toLocaleString("pt-BR")}`, 196, h - 4, { align: "right" });
}

async function appendTechnicalPhotos(
  doc: jsPDF,
  company: PdfCompany,
  number: number,
  technical: TechnicalData,
  logo: string | null,
) {
  if (!technical.photos.length) return;
  const { supabase } = await import("@/integrations/supabase/client");
  for (const [index, photo] of technical.photos.entries()) {
    const { data, error } = await supabase.storage
      .from("technical-photos")
      .download(photo.storage_path);
    if (error || !data)
      throw new Error(
        `Não foi possível carregar a foto ${index + 1} para o laudo. Tente novamente.`,
      );
    const url = URL.createObjectURL(data);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement("canvas");
      const ratio = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Não foi possível preparar a foto.");
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      doc.addPage();
      header(doc, company, `Laudo fotográfico — OS #${number}`, logo);
      const part = technical.parts.find((p) => p.id === photo.part_id);
      autoTable(doc, {
        startY: 52,
        head: [[`Foto ${index + 1} · ${photoCategories[photo.category]}`, "Registro"]],
        body: [
          ["Descrição", photo.caption || "Sem descrição"],
          ...(part
            ? [
                ["Peça relacionada", part.name],
                ["Motivo da substituição", part.replacement_reason || "Não informado"],
              ]
            : []),
        ],
        styles: { fontSize: 9, overflow: "linebreak" },
        margin: { top: 52, bottom: 35 },
        headStyles: { fillColor: [34, 38, 70], textColor: 255 },
      });
      let y = lastAutoTableFinalY(doc) + 8;
      if (y > 180) {
        doc.addPage();
        header(doc, company, `Foto ${index + 1} — OS #${number}`, logo);
        y = 52;
      }
      const scale = Math.min(182 / canvas.width, (260 - y) / canvas.height);
      const w = canvas.width * scale;
      doc.addImage(
        canvas.toDataURL("image/jpeg", 0.85),
        "JPEG",
        (210 - w) / 2,
        y,
        w,
        canvas.height * scale,
      );
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}


// OS simples de impressora: 1 página só (pedido do Kaique em 18/12/2026).
// Cliente, executor com assinatura, serviço, total, pagamento para marcar,
// garantia e foto pequena. Sem assinatura do cliente, ficha ou laudo.
// Notebook/celular/computador seguem no PDF técnico completo.
export function isSimplePrinterOrder(opts: {
  order: { description?: string | null; service_segment?: string; technical_data?: unknown };
  items: PdfItem[];
}) {
  const technical = readTechnicalData(opts.order.technical_data);
  if (["Notebook", "Computador desktop", "PC Gamer", "Mini PC", "All-in-one", "Servidor", "Smartphone", "Tablet"].includes(technical.equipment))
    return false;
  const text = [
    technical.equipment, technical.brand, technical.model, technical.complaint,
    opts.order.description ?? "",
    ...opts.items.map((i) => i.description),
  ].join(" ").toLowerCase();
  return /impressora|bematech|elgin|t[ée]rmica/.test(text);
}

async function firstPhotoDataUrl(technical: TechnicalData): Promise<string | null> {
  const photo = technical.photos[0];
  if (!photo) return null;
  try {
    const { supabase } = await import("@/integrations/supabase/client");
    const { data, error } = await supabase.storage.from("technical-photos").download(photo.storage_path);
    if (error || !data) return null;
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(data);
    });
  } catch { return null; }
}

async function generateSimplePrinterPDF(opts: Parameters<typeof generateOrderPDF>[0]) {
  const doc = new jsPDF();
  const logo = await loadLogo("/brand/decode-logo.png");
  const technical = readTechnicalData(opts.order.technical_data);
  header(doc, opts.company, `Ordem de Serviço #${opts.order.number}`, logo);
  doc.setFontSize(10); doc.setFont("helvetica", "normal"); doc.setTextColor(50);
  doc.text(`Emissão: ${fmtDate(opts.order.created_at)}`, 14, 51);
  doc.setFont("helvetica", "bold"); doc.text("Cliente", 14, 60);
  doc.text("Executor", 110, 60);
  doc.setFont("helvetica", "normal");
  doc.text(opts.client.name, 14, 66);
  doc.text("Kaique Aurélio", 110, 66);
  const equip = [technical.equipment === "Outro" ? "Impressora" : technical.equipment, technical.brand, technical.model].filter(Boolean).join(" · ");
  if (equip) doc.text(equip, 14, 72);

  autoTable(doc, {
    startY: 78,
    head: [["Serviço a executar", "Valor"]],
    body: opts.items.map((i) => [i.description, brl(i.subtotal)]),
    headStyles: { fillColor: [34, 38, 70], textColor: 255 },
    styles: { fontSize: 10, overflow: "linebreak" },
    columnStyles: { 0: { cellWidth: 140 }, 1: { cellWidth: 42, halign: "right" } },
  });
  let y = lastAutoTableFinalY(doc) + 8;
  doc.setFont("helvetica", "bold"); doc.setFontSize(12);
  doc.text(`Total: ${brl(opts.order.total)}`, 140, y);
  doc.setFontSize(10); doc.setFont("helvetica", "normal");
  const paid = Number(opts.order.paid || 0);
  if (paid > 0) doc.text(`Pago: ${brl(paid)} · Restante: ${brl(Math.max(0, opts.order.total - paid))}`, 14, y);
  y += 10;
  doc.setFont("helvetica", "bold"); doc.text("Forma de pagamento", 14, y);
  doc.setFont("helvetica", "normal");
  const method = (opts.order.payment_method ?? "").toLowerCase();
  ["Pix", "Dinheiro", "Cartão"].forEach((label, idx) => {
    const x = 14 + idx * 34;
    doc.rect(x, y + 3, 4, 4);
    if (method.includes(label.toLowerCase().replace("ã", "a")) || (label === "Cartão" && /cart/.test(method))) {
      doc.text("x", x + 1, y + 6.5);
    }
    doc.text(label, x + 6, y + 6.5);
  });
  y += 16;
  const notes = [opts.order.description, opts.order.client_notes, technical.resolution, technical.completion_notes]
    .filter((v) => v?.trim()).join("\n");
  const warranty = technical.warranty_days > 0 ? `Garantia: ${technical.warranty_days} dias para o serviço realizado.` : "";
  const obsText = [notes, warranty].filter(Boolean).join("\n");
  if (obsText) {
    autoTable(doc, {
      startY: y,
      head: [["Observações e garantia"]],
      body: [[obsText]],
      headStyles: { fillColor: [34, 38, 70], textColor: 255 },
      styles: { fontSize: 9, cellPadding: 2, overflow: "linebreak" },
      columnStyles: { 0: { cellWidth: 128 } },
      margin: { left: 14, right: 64 },
    });
    y = lastAutoTableFinalY(doc) + 6;
  }
  const photo = await firstPhotoDataUrl(technical);
  if (photo) {
    try {
      doc.addImage(photo, "JPEG", 148, y - 42 > 120 ? y - 42 : 150, 48, 36, undefined, "FAST");
      doc.setFontSize(8); doc.text("Equipamento atendido", 148, (y - 42 > 120 ? y - 42 : 150) + 40);
    } catch { /* foto ilegível não trava a OS */ }
  }
  const signatureY = Math.max(y + 34, 218);
  drawExecutorSignature(doc, opts.company.executor_signature, signatureY, 24);
  doc.setDrawColor(180); doc.line(14, signatureY, 100, signatureY);
  doc.setFontSize(9); doc.setFont("helvetica", "normal");
  doc.text("Assinatura do executor", 14, signatureY + 6);
  doc.text("Kaique Aurélio", 14, signatureY + 11);
  footer(doc, opts.company);
  doc.save(`OS-${opts.order.number}.pdf`);
}

export async function generateOrderPDF(opts: {
  company: PdfCompany;
  order: {
    number: number;
    created_at: string;
    deadline?: string | null;
    description?: string | null;
    client_notes?: string | null;
    total: number;
    paid: number;
    payment_method?: string | null;
    production_status: string;
    urgent?: boolean;
    service_segment?: string;
    technical_data?: unknown;
  };
  client: {
    name: string;
    document?: string | null;
    whatsapp?: string | null;
    email?: string | null;
  };
  items: PdfItem[];
}) {
  if (isSimplePrinterOrder(opts)) return generateSimplePrinterPDF(opts);
  const doc = new jsPDF();
  const logo = await loadLogo("/brand/decode-logo.png");
  const isTechnical = opts.order.service_segment === "tecnologia";
  const technical = isTechnical ? readTechnicalData(opts.order.technical_data) : null;
  header(doc, opts.company, `Ordem de Serviço #${opts.order.number}`, logo);

  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(50);
  doc.text(`CNPJ: ${fmtCnpj(opts.company.document || DEFAULT_COMPANY_DOCUMENT)}`, 14, 51);
  doc.text(`Emissão: ${fmtDate(opts.order.created_at)}`, 14, 58);
  doc.text(`Prazo de entrega: ${fmtDateOnly(opts.order.deadline)}`, 80, 58);
  if (opts.order.urgent) {
    doc.setTextColor(200, 30, 30);
    doc.setFont("helvetica", "bold");
    doc.text("URGENTE", 170, 58);
    doc.setTextColor(50);
    doc.setFont("helvetica", "normal");
  }

  doc.setFont("helvetica", "bold");
  doc.text("Cliente", 14, 68);
  doc.setFont("helvetica", "normal");
  doc.text(opts.client.name, 14, 74);
  doc.text(
    [opts.client.document, opts.client.whatsapp, opts.client.email].filter(Boolean).join("  •  "),
    14,
    80,
  );

  autoTable(doc, {
    startY: 88,
    head: [["Descrição", "Qtd", "Unit.", "Subtotal"]],
    body: opts.items.map((item) => [
      item.description,
      String(item.quantity),
      brl(item.unit_price),
      brl(item.subtotal),
    ]),
    headStyles: { fillColor: [34, 38, 70], textColor: 255 },
    styles: { fontSize: 9, overflow: "linebreak" },
    margin: { bottom: 24 },
  });

  let y = lastAutoTableFinalY(doc) + 8;
  if (y > 220) {
    doc.addPage();
    header(doc, opts.company, `Continuação da OS #${opts.order.number}`, logo);
    y = 52;
  }

  const remaining = Math.max(0, Number(opts.order.total || 0) - Number(opts.order.paid || 0));
  const summaryRows: string[][] = [];
  if (technical && maintenanceTotals(technical).discount > 0) {
    summaryRows.push(["Desconto", brl(maintenanceTotals(technical).discount)]);
  }
  summaryRows.push(
    ["Total", brl(opts.order.total)],
    ["Pago", brl(opts.order.paid)],
    ["Restante", brl(remaining)],
  );
  if (opts.order.payment_method)
    summaryRows.push(["Forma de pagamento", opts.order.payment_method]);

  autoTable(doc, {
    startY: y,
    head: [["Resumo financeiro", "Valor"]],
    body: summaryRows,
    headStyles: { fillColor: [34, 38, 70], textColor: 255 },
    styles: { fontSize: 9 },
    columnStyles: { 0: { cellWidth: 120 }, 1: { cellWidth: 55, halign: "right" } },
    margin: { bottom: 55 },
  });
  y = lastAutoTableFinalY(doc) + 8;

  if (opts.order.description?.trim()) {
    autoTable(doc, {
      startY: y,
      head: [["Detalhes do serviço"]],
      body: [[opts.order.description.trim()]],
      headStyles: { fillColor: [34, 38, 70], textColor: 255 },
      styles: { fontSize: 9, cellPadding: 2, overflow: "linebreak" },
      columnStyles: { 0: { cellWidth: 180 } },
      margin: { left: 14, right: 14, bottom: 60 },
    });
    y = lastAutoTableFinalY(doc) + 8;
  }

  if (opts.order.client_notes?.trim()) {
    autoTable(doc, {
      startY: y,
      head: [["Observações do cliente"]],
      body: [[opts.order.client_notes.trim()]],
      headStyles: { fillColor: [34, 38, 70], textColor: 255 },
      styles: { fontSize: 9, cellPadding: 2, overflow: "linebreak" },
      columnStyles: { 0: { cellWidth: 180 } },
      margin: { left: 14, right: 14, bottom: 60 },
    });
    y = lastAutoTableFinalY(doc) + 8;
  }

  if (y + 58 > 270) {
    doc.addPage();
    header(doc, opts.company, `Assinaturas — OS #${opts.order.number}`, logo);
    y = 60;
  }
  const signatureY = Math.max(y + 36, 160);
  drawExecutorSignature(doc, opts.company.executor_signature, signatureY);
  doc.setDrawColor(180);
  doc.line(14, signatureY, 90, signatureY);
  doc.line(110, signatureY, 196, signatureY);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text("Assinatura do cliente", 14, signatureY + 6);
  doc.text("Assinatura responsável", 110, signatureY + 6);

  if (isTechnical && technical) {
    doc.addPage();
    header(doc, opts.company, `Ficha técnica — OS #${opts.order.number}`, logo);
    autoTable(doc, {
      startY: 52,
      head: [["Entrada e atendimento", "Registro"]],
      body: customerTechnicalRows(technical),
      styles: { fontSize: 9, overflow: "linebreak" },
      columnStyles: { 0: { cellWidth: 58 }, 1: { cellWidth: 124 } },
      margin: { top: 52, bottom: 30 },
      headStyles: { fillColor: [11, 16, 38], textColor: 255 },
    });
    await appendTechnicalPhotos(doc, opts.company, opts.order.number, technical, logo);
  }

  for (let page = 1; page <= doc.getNumberOfPages(); page++) {
    doc.setPage(page);
    footer(doc, opts.company);
  }
  doc.save(`OS-${opts.order.number}.pdf`);
}

export async function generateTechnicalCompletionPDF(opts: {
  company: PdfCompany;
  order: {
    number: number;
    created_at: string;
    total: number;
    paid: number;
    payment_method?: string | null;
    technical_data?: unknown;
  };
  client: {
    name: string;
    document?: string | null;
    whatsapp?: string | null;
    email?: string | null;
  };
  items: PdfItem[];
}) {
  const doc = new jsPDF();
  const logo = await loadLogo("/brand/decode-logo.png");
  const technical = readTechnicalData(opts.order.technical_data);
  const totals = maintenanceTotals(technical);
  const continuation = () => {
    doc.addPage();
    header(doc, opts.company, `Continuação — OS #${opts.order.number}`, logo);
  };

  header(doc, opts.company, `Comprovante de Conclusão — OS #${opts.order.number}`, logo);
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(50);
  doc.text(`Emissão da OS: ${fmtDate(opts.order.created_at)}`, 14, 52);
  doc.text(
    `Conclusão: ${technical.completed_at ? new Date(technical.completed_at).toLocaleString("pt-BR") : new Date().toLocaleString("pt-BR")}`,
    14,
    59,
  );
  doc.setFont("helvetica", "bold");
  doc.text("Cliente", 14, 70);
  doc.setFont("helvetica", "normal");
  doc.text(opts.client.name, 14, 76);
  doc.text(
    [opts.client.document, opts.client.whatsapp, opts.client.email].filter(Boolean).join("  •  "),
    14,
    82,
  );

  autoTable(doc, {
    startY: 91,
    head: [["Equipamento", "Identificação"]],
    body: [
      [
        technical.equipment || "—",
        [technical.brand, technical.model, technical.serial].filter(Boolean).join(" · ") || "—",
      ],
    ],
    headStyles: { fillColor: [34, 38, 70], textColor: 255 },
    styles: { fontSize: 9 },
    margin: { bottom: 45 },
  });
  let y = lastAutoTableFinalY(doc) + 7;
  if (y > 215) {
    continuation();
    y = 52;
  }

  autoTable(doc, {
    startY: y,
    head: [["Serviços, peças e procedimentos", "Qtd.", "Valor"]],
    body: opts.items.map((item) => [item.description, String(item.quantity), brl(item.subtotal)]),
    headStyles: { fillColor: [34, 38, 70], textColor: 255 },
    styles: { fontSize: 8, overflow: "linebreak" },
    columnStyles: {
      0: { cellWidth: 112 },
      1: { cellWidth: 20, halign: "center" },
      2: { cellWidth: 42, halign: "right" },
    },
    margin: { bottom: 55 },
  });
  y = lastAutoTableFinalY(doc) + 8;
  if (y > 210) {
    continuation();
    y = 52;
  }

  const financialRows = [
    ["Serviços", brl(totals.services)],
    ["Peças e componentes", brl(totals.parts)],
    ["Despesas adicionais", brl(totals.additional)],
    ["Desconto", `- ${brl(totals.discount)}`],
    ["Valor total", brl(opts.order.total)],
    ["Valor pago", brl(opts.order.paid)],
    ["Saldo restante", brl(Math.max(0, Number(opts.order.total) - Number(opts.order.paid)))],
  ];
  if (opts.order.payment_method)
    financialRows.push(["Forma de pagamento", opts.order.payment_method]);
  autoTable(doc, {
    startY: y,
    head: [["Resumo financeiro", "Valor"]],
    body: financialRows,
    headStyles: { fillColor: [34, 38, 70], textColor: 255 },
    styles: { fontSize: 9 },
    columnStyles: { 0: { cellWidth: 120 }, 1: { cellWidth: 55, halign: "right" } },
    margin: { bottom: 70 },
  });
  y = lastAutoTableFinalY(doc) + 8;

  const notes = [technical.resolution, technical.completion_notes].filter(Boolean).join("\n\n");
  if (notes) {
    autoTable(doc, {
      startY: y,
      head: [["Serviço concluído e observações"]],
      body: [[notes]],
      headStyles: { fillColor: [34, 38, 70], textColor: 255 },
      styles: { fontSize: 9, cellPadding: 2, overflow: "linebreak" },
      columnStyles: { 0: { cellWidth: 180 } },
      margin: { left: 14, right: 14, bottom: 70 },
    });
    y = lastAutoTableFinalY(doc) + 10;
  }

  if (y + 72 > 270) {
    continuation();
    y = 60;
  }
  const warrantyY = y + 6;
  const signatureY = warrantyY + 38;
  drawExecutorSignature(doc, opts.company.executor_signature, signatureY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(`Garantia informada: ${technical.warranty_days} dias`, 14, warrantyY);
  doc.setDrawColor(180);
  doc.line(14, signatureY, 90, signatureY);
  doc.line(110, signatureY, 196, signatureY);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text("Assinatura do cliente", 14, signatureY + 6);
  doc.text("Responsável técnico", 110, signatureY + 6);

  doc.addPage();
  header(doc, opts.company, `Laudo técnico — OS #${opts.order.number}`, logo);
  autoTable(doc, {
    startY: 52,
    head: [["Ficha técnica e reparos", "Registro"]],
    body: customerTechnicalRows(technical),
    styles: { fontSize: 9, overflow: "linebreak" },
    columnStyles: { 0: { cellWidth: 58 }, 1: { cellWidth: 124 } },
    margin: { top: 52, bottom: 30 },
    headStyles: { fillColor: [34, 38, 70], textColor: 255 },
  });
  await appendTechnicalPhotos(doc, opts.company, opts.order.number, technical, logo);

  for (let page = 1; page <= doc.getNumberOfPages(); page++) {
    doc.setPage(page);
    footer(doc, opts.company);
  }
  doc.save(`Comprovante-Conclusao-OS-${opts.order.number}.pdf`);
}

export async function generateQuotePDF(opts: {
  company: PdfCompany;
  quote: {
    number: number;
    created_at: string;
    validity_date?: string | null;
    total: number;
    notes?: string | null;
    discount: number;
  };
  client: {
    name: string;
    document?: string | null;
    whatsapp?: string | null;
    email?: string | null;
  };
  items: PdfItem[];
}) {
  const doc = new jsPDF();
  const logo = await loadLogo("/brand/decode-logo.png");
  header(doc, opts.company, `Orçamento #${opts.quote.number}`, logo);
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(50);
  doc.text(`CNPJ: ${fmtCnpj(opts.company.document || DEFAULT_COMPANY_DOCUMENT)}`, 14, 51);
  doc.text(`Data: ${fmtDate(opts.quote.created_at)}`, 14, 58);
  doc.text(`Validade: ${fmtDateOnly(opts.quote.validity_date)}`, 80, 58);

  doc.setFont("helvetica", "bold");
  doc.text("Cliente", 14, 68);
  doc.setFont("helvetica", "normal");
  doc.text(opts.client.name, 14, 74);
  doc.text(
    [opts.client.document, opts.client.whatsapp, opts.client.email].filter(Boolean).join("  •  "),
    14,
    80,
  );

  autoTable(doc, {
    startY: 88,
    head: [["Descrição", "Qtd", "Unit.", "Subtotal"]],
    body: opts.items.map((i) => [
      i.description,
      String(i.quantity),
      brl(i.unit_price),
      brl(i.subtotal),
    ]),
    headStyles: { fillColor: [34, 38, 70], textColor: 255 },
    styles: { fontSize: 9 },
  });
  const y = lastAutoTableFinalY(doc) + 8;
  if (opts.quote.discount > 0) doc.text(`Desconto: ${brl(opts.quote.discount)}`, 140, y);
  doc.setFont("helvetica", "bold");
  doc.text(`Total: ${brl(opts.quote.total)}`, 140, y + 6);

  if (opts.quote.notes) {
    doc.setFont("helvetica", "normal");
    doc.text(doc.splitTextToSize(opts.quote.notes, 180), 14, y + 20);
  }

  doc.setFont("helvetica", "italic");
  doc.setTextColor(80);
  doc.text(
    "Para aprovar este orçamento, responda este e-mail ou entre em contato pelo WhatsApp.",
    14,
    244,
  );
  footer(doc, opts.company);
  doc.save(`Orcamento-${opts.quote.number}.pdf`);
}

export async function generateClosureReceiptPDF(opts: {
  company: PdfCompany;
  closure: {
    closure_date: string;
    closed_at?: string | null;
    operator?: string | null;
    initial_amount: number;
    expected_cash: number;
    counted_cash: number | null;
    difference: number | null;
    total_in: number;
    total_out: number;
    by_method?: ClosureByMethod;
    entries_count: number;
    notes?: string | null;
  };
  items?: ClosureReceiptItem[];
}) {
  const doc = new jsPDF();
  const logo = await loadLogo("/brand/decode-logo.png");
  const c = opts.closure;
  const m = c.by_method || {};
  const notCounted = c.difference == null;
  const ok = !notCounted && Math.abs(Number(c.difference)) < 0.01;
  const dateFormatted = new Date(c.closure_date + "T12:00:00").toLocaleDateString("pt-BR");
  const closedAtFormatted = c.closed_at
    ? new Date(c.closed_at).toLocaleString("pt-BR")
    : new Date().toLocaleString("pt-BR");

  header(doc, opts.company, `Fechamento de Caixa - ${dateFormatted}`, logo);

  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(50);
  doc.text(`CNPJ: ${fmtCnpj(opts.company.document || DEFAULT_COMPANY_DOCUMENT)}`, 14, 51);
  doc.text(`Data do Caixa: ${dateFormatted}`, 14, 57);
  doc.text(`Fechado em: ${closedAtFormatted}`, 75, 57);
  doc.text(`Operador: ${c.operator || "—"}`, 145, 57);

  // Status badge
  doc.setFont("helvetica", "bold");
  if (notCounted) {
    doc.setTextColor(71, 85, 105);
    doc.text("SITUAÇÃO: GAVETA NÃO CONTADA (DIFERENÇA NÃO APURADA)", 14, 65);
  } else if (ok) {
    doc.setTextColor(5, 150, 105);
    doc.text("SITUAÇÃO: CAIXA BATE (SEM DIFERENÇAS)", 14, 65);
  } else {
    doc.setTextColor(180, 83, 9);
    doc.text(`SITUAÇÃO: COM DIFERENÇA DE ${brl(c.difference)}`, 14, 65);
  }

  // Summary Table
  const balance = Number(c.total_in || 0) - Number(c.total_out || 0);
  autoTable(doc, {
    startY: 70,
    head: [["Resumo Financeiro", "Valor"]],
    body: [
      ["Troco Inicial (Fundo de Caixa)", brl(c.initial_amount)],
      ["Total de Entradas", brl(c.total_in)],
      ["Total de Saídas / Despesas", brl(c.total_out)],
      ["Saldo Líquido do Dia", brl(balance)],
      ["Quantidade de Lançamentos", String(c.entries_count || 0)],
    ],
    headStyles: { fillColor: [34, 38, 70], textColor: 255 },
    styles: { fontSize: 9 },
    columnStyles: { 0: { cellWidth: 120 }, 1: { cellWidth: 60, halign: "right" } },
  });

  // Payment methods Table
  const paymentRows: string[][] = [
    ["Dinheiro", brl(m.cash || 0)],
    ["PIX", brl(m.pix || 0)],
    ["Cartão de Débito", brl(m.debit || 0)],
    ["Cartão de Crédito", brl(m.credit || 0)],
  ];
  if (m.other) {
    paymentRows.push(["Outros / Mistos", brl(m.other)]);
  }

  const yAfterSummary = lastAutoTableFinalY(doc) + 6;
  autoTable(doc, {
    startY: yAfterSummary,
    head: [["Entradas por Forma de Pagamento", "Total"]],
    body: paymentRows,
    headStyles: { fillColor: [45, 55, 72], textColor: 255 },
    styles: { fontSize: 9 },
    columnStyles: { 0: { cellWidth: 120 }, 1: { cellWidth: 60, halign: "right" } },
  });

  // Physical cash reconciliation table
  const yAfterPayments = lastAutoTableFinalY(doc) + 6;
  autoTable(doc, {
    startY: yAfterPayments,
    head: [["Conferência do Dinheiro em Espécie (Gaveta)", "Valor"]],
    body: [
      ["Esperado em Dinheiro (Entradas + Troco Inicial)", brl(c.expected_cash)],
      ["Contado na Gaveta", c.counted_cash == null ? "Não contado" : brl(c.counted_cash)],
      ["Diferença de Caixa", c.difference == null ? "Não apurada" : brl(c.difference)],
    ],
    headStyles: { fillColor: [34, 38, 70], textColor: 255 },
    styles: { fontSize: 9 },
    columnStyles: { 0: { cellWidth: 120 }, 1: { cellWidth: 60, halign: "right" } },
  });

  let currentY = lastAutoTableFinalY(doc) + 6;

  if (c.notes) {
    doc.setFont("helvetica", "bold");
    doc.setTextColor(34, 38, 70);
    doc.setFontSize(9);
    doc.text("Observações:", 14, currentY);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(70);
    const splitNotes = doc.splitTextToSize(String(c.notes), 180);
    doc.text(splitNotes, 14, currentY + 5);
    currentY += 8 + splitNotes.length * 4;
  }

  // Items table if present
  if (opts.items && opts.items.length > 0) {
    const itemRows = opts.items.map((it) => {
      const time = new Date(it.created_at).toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      });
      const sign = it.type === "saida" ? "-" : "+";
      const desc = it.description || it.category || "Lançamento";
      const pm = it.payment_method ? ` (${it.payment_method})` : "";
      return [time, `${desc}${pm}`, `${sign}${brl(it.amount)}`];
    });

    autoTable(doc, {
      startY: currentY,
      head: [["Hora", "Lançamento / Método", "Valor"]],
      body: itemRows,
      headStyles: { fillColor: [34, 38, 70], textColor: 255 },
      styles: { fontSize: 8 },
      columnStyles: {
        0: { cellWidth: 25 },
        1: { cellWidth: 115 },
        2: { cellWidth: 40, halign: "right" },
      },
      margin: { bottom: 26 },
    });
  }

  for (let page = 1; page <= doc.getNumberOfPages(); page++) {
    doc.setPage(page);
    footer(doc, opts.company);
  }

  const safeDate = c.closure_date.replace(/[^0-9-]/g, "");
  doc.save(`Fechamento-Caixa-${safeDate}.pdf`);
}

export interface CashReportEntry {
  entry_date: string;
  description?: string | null;
  category?: string | null;
  type: string;
  payment_method?: string | null;
  amount: number;
}

/** Relatório financeiro do mês em PDF A4 (fluxo, categorias e lançamentos). */
export async function generateCashReportPDF(opts: {
  company: PdfCompany;
  monthLabel: string;
  boxLabel: string;
  initialBalance: number;
  totalIn: number;
  totalOut: number;
  finalBalance: number;
  categoriesIn: { category: string; total: number }[];
  categoriesOut: { category: string; total: number }[];
  entries: CashReportEntry[];
}) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const logo = await loadLogo("/brand/decode-logo.png");
  header(doc, opts.company, `Relatório Financeiro - ${opts.monthLabel}`, logo);

  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(50);
  doc.text(`Caixa: ${opts.boxLabel}`, 14, 51);
  doc.text(
    `Gerado em ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`,
    75,
    51,
  );

  autoTable(doc, {
    startY: 56,
    head: [["Fluxo de caixa do mês", "Valor"]],
    body: [
      ["Saldo inicial", brl(opts.initialBalance)],
      ["Entradas", brl(opts.totalIn)],
      ["Saídas", brl(opts.totalOut)],
      ["Saldo final", brl(opts.finalBalance)],
    ],
    headStyles: { fillColor: [8, 12, 22], textColor: 255 },
    styles: { fontSize: 9 },
    columnStyles: { 0: { cellWidth: 120 }, 1: { cellWidth: 60, halign: "right" } },
  });

  let y = lastAutoTableFinalY(doc) + 6;
  const categoryRows = [
    ...opts.categoriesIn.map((row) => [`Entrada · ${row.category}`, brl(row.total)]),
    ...opts.categoriesOut.map((row) => [`Saída · ${row.category}`, brl(row.total)]),
  ];
  if (categoryRows.length) {
    autoTable(doc, {
      startY: y,
      head: [["Categorias", "Total"]],
      body: categoryRows,
      headStyles: { fillColor: [8, 12, 22], textColor: 255 },
      styles: { fontSize: 9 },
      columnStyles: { 0: { cellWidth: 120 }, 1: { cellWidth: 60, halign: "right" } },
    });
    y = lastAutoTableFinalY(doc) + 6;
  }

  autoTable(doc, {
    startY: y,
    head: [["Data", "Descrição", "Categoria", "Forma", "Valor"]],
    body: opts.entries.map((entry) => [
      fmtDateOnly(entry.entry_date),
      entry.description ?? "",
      entry.category ?? "",
      entry.payment_method ?? "",
      `${entry.type === "saida" ? "-" : "+"}${brl(entry.amount)}`,
    ]),
    headStyles: { fillColor: [8, 12, 22], textColor: 255 },
    styles: { fontSize: 8 },
    columnStyles: {
      0: { cellWidth: 22 },
      1: { cellWidth: 72 },
      2: { cellWidth: 36 },
      3: { cellWidth: 28 },
      4: { cellWidth: 24, halign: "right" },
    },
    margin: { bottom: 26 },
  });

  for (let page = 1; page <= doc.getNumberOfPages(); page++) {
    doc.setPage(page);
    footer(doc, opts.company);
  }
  doc.save(`Relatorio-Financeiro-${opts.monthLabel.replace(/[^0-9-]/g, "")}.pdf`);
}
