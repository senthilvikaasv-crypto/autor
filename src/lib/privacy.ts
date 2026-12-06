export type PiiCategory = "CARD" | "BANK" | "ID" | "PHONE";

export interface RedactionEntry {
  token: string;
  category: PiiCategory;
  maskedPreview: string;
}

export interface PrivacyScanResult {
  sanitizedText: string;
  count: number;
  categories: PiiCategory[];
  redactions: RedactionEntry[];
  tokenMap: Record<string, string>;
}

function previewMask(raw: string): string {
  const cleaned = raw.trim();
  if (cleaned.length <= 4) return "••••";
  return `••••${cleaned.slice(-4)}`;
}

/**
 * Privacy Shield middleware: scans inbound text before sending to Gemini,
 * replacing sensitive PII (cards, bank accounts, SSN/Aadhaar/PAN, phones)
 * with reversible tokens like [REDACTED_CARD_1].
 */
export function redactPII(input: string): PrivacyScanResult {
  if (!input) {
    return {
      sanitizedText: "",
      count: 0,
      categories: [],
      redactions: [],
      tokenMap: {},
    };
  }

  let sanitized = input;
  const tokenMap: Record<string, string> = {};
  const redactions: RedactionEntry[] = [];
  const counters: Record<PiiCategory, number> = {
    CARD: 0,
    BANK: 0,
    ID: 0,
    PHONE: 0,
  };

  const replaceWithToken = (match: string, category: PiiCategory): string => {
    counters[category] += 1;
    const token = `[REDACTED_${category}_${counters[category]}]`;
    tokenMap[token] = match;
    redactions.push({
      token,
      category,
      maskedPreview: previewMask(match),
    });
    return token;
  };

  // 1. Credit / Debit cards (13-19 digits grouped by spaces or hyphens, or 16 contiguous digits)
  sanitized = sanitized.replace(
    /\b(?:\d{4}[-\s]?){3}\d{1,4}\b/g,
    (match) => {
      const digitsOnly = match.replace(/\D/g, "");
      if (digitsOnly.length >= 13 && digitsOnly.length <= 19) {
        return replaceWithToken(match, "CARD");
      }
      return match;
    }
  );

  // 2. Explicit Bank Account numbers & IBANs (labeled or 9-18 digit account strings)
  sanitized = sanitized.replace(
    /\b(?:Account(?:\s*(?:No\.?|Number|#))?|A\/C(?:\s*No\.?)?|Acct(?:\s*#)?|IBAN)[:\s#-]*([A-Z]{2}\d{2}[A-Z0-9]{10,24}|\d{9,18})\b/gi,
    (fullMatch, accountVal: string) => {
      const token = replaceWithToken(accountVal, "BANK");
      return fullMatch.replace(accountVal, token);
    }
  );

  // 3. Government IDs: SSN (XXX-XX-XXXX), Aadhaar (XXXX XXXX XXXX), Indian PAN (ABCDE1234F)
  sanitized = sanitized.replace(/\b\d{3}-\d{2}-\d{4}\b/g, (match) =>
    replaceWithToken(match, "ID")
  );
  sanitized = sanitized.replace(
    /\b[A-Z]{5}\d{4}[A-Z]\b/g,
    (match) => replaceWithToken(match, "ID")
  );
  sanitized = sanitized.replace(
    /\b(?:Aadhaar(?:\s*(?:No\.?|Number))?[:\s-]*)(\d{4}\s?\d{4}\s?\d{4})\b/gi,
    (fullMatch, idVal: string) => {
      const token = replaceWithToken(idVal, "ID");
      return fullMatch.replace(idVal, token);
    }
  );

  // 4. Phone numbers (Indian +91/10-digit mobile and US/International formats)
  sanitized = sanitized.replace(
    /(?:\+91[\s-]?[6-9]\d{4}[\s-]?\d{5}|\+\d{1,3}[\s-]?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}|\b[6-9]\d{9}\b|\(\d{3}\)\s?\d{3}[-\s]\d{4})/g,
    (match) => replaceWithToken(match, "PHONE")
  );

  const categories = Array.from(
    new Set(redactions.map((r) => r.category))
  ) as PiiCategory[];

  return {
    sanitizedText: sanitized,
    count: redactions.length,
    categories,
    redactions,
    tokenMap,
  };
}

/**
 * Restores reversible tokens strictly in memory when executing an approved action.
 */
export function restorePII(
  text: string,
  tokenMap: Record<string, string>
): string {
  let restored = text;
  for (const [token, original] of Object.entries(tokenMap)) {
    restored = restored.split(token).join(original);
  }
  return restored;
}

export function maskFieldValue(value: string, visibleTail = 4): string {
  if (!value) return "Not set";
  const trimmed = value.trim();
  if (trimmed.includes("@")) {
    const [local, domain] = trimmed.split("@");
    const prefix = local.slice(0, 2);
    return `${prefix}${"•".repeat(Math.max(3, local.length - 2))}@${domain}`;
  }
  if (trimmed.length <= visibleTail + 2) {
    return `${trimmed.slice(0, 1)}${"•".repeat(Math.max(3, trimmed.length - 1))}`;
  }
  return `${"•".repeat(Math.min(8, trimmed.length - visibleTail))}${trimmed.slice(-visibleTail)}`;
}
