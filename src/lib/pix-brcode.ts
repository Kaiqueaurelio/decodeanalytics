// BR Code Pix estático (padrão EMV do Banco Central): gera o
// copia-e-cola a partir da chave da Decode e do valor da cobrança,
// para o Pix direto mostrar QR Code igual ao SumUp Pix. Sem taxa e
// sem intermediário; a baixa continua manual após confirmar o
// recebimento.

function tlv(id: string, value: string): string {
  return `${id}${String(value.length).padStart(2, "0")}${value}`;
}

function sanitize(value: string, maxLength: number): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, "")
    .trim()
    .slice(0, maxLength)
    .trim();
}

// CRC16-CCITT (polinômio 0x1021, inicial 0xFFFF), exigido no fim do
// BR Code (campo 63).
export function crc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
      crc &= 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function buildPixCopyPaste(input: {
  pixKey: string;
  amount: number;
  merchantName: string;
  merchantCity: string;
  txid?: string;
}): string {
  const key = input.pixKey.trim();
  if (!key) throw new Error("Chave Pix vazia.");
  if (!(input.amount > 0)) throw new Error("Valor da cobrança Pix inválido.");
  const merchantAccount = tlv("00", "br.gov.bcb.pix") + tlv("01", key);
  const txid = (input.txid ?? "***").replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***";
  const payload =
    tlv("00", "01") +
    tlv("26", merchantAccount) +
    tlv("52", "0000") +
    tlv("53", "986") +
    tlv("54", input.amount.toFixed(2)) +
    tlv("58", "BR") +
    tlv("59", sanitize(input.merchantName, 25) || "DECODE ANALYTICS") +
    tlv("60", sanitize(input.merchantCity, 15) || "CARAPICUIBA") +
    tlv("62", tlv("05", txid)) +
    "6304";
  return payload + crc16(payload);
}

export type PixCopyPasteInfo = {
  amount: number | null;
  txid: string | null;
  merchantName: string | null;
  crcValid: boolean;
};

function parseTlv(payload: string): Map<string, string> {
  const fields = new Map<string, string>();
  let i = 0;
  while (i + 4 <= payload.length) {
    const id = payload.slice(i, i + 2);
    const length = Number(payload.slice(i + 2, i + 4));
    if (!/^\d{2}$/.test(id) || !Number.isInteger(length) || length < 0) break;
    const value = payload.slice(i + 4, i + 4 + length);
    if (value.length !== length) break;
    fields.set(id, value);
    i += 4 + length;
  }
  return fields;
}

/**
 * Lê o copia-e-cola (BR Code/EMV) para a tela mostrar valor exato e
 * txid/referência conferidos do próprio código — não confiar só na
 * imagem do QR. CRC inválido = código adulterado/corrompido.
 */
export function parsePixCopyPaste(code: string): PixCopyPasteInfo {
  const trimmed = code.trim();
  const fields = parseTlv(trimmed);
  const amountRaw = fields.get("54");
  const amount = amountRaw ? Number(amountRaw) : null;
  const additional = fields.get("62");
  const txid = additional ? (parseTlv(additional).get("05") ?? null) : null;
  const crcValid =
    trimmed.length > 8 &&
    trimmed.slice(-8, -4) === "6304" &&
    trimmed.slice(-4).toUpperCase() === crc16(trimmed.slice(0, -4));
  return {
    amount: amount != null && Number.isFinite(amount) ? amount : null,
    txid: txid && txid !== "***" ? txid : null,
    merchantName: fields.get("59") ?? null,
    crcValid,
  };
}
