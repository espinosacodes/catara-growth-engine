/**
 * Structural quality checks for outbound emails. Run AFTER the model
 * produces a draft so we can refuse to send anything that violates the
 * "indistinguishable from a human Mexican SDR" contract.
 *
 * Tests verify these rules; production code in workers/draftAndSend.ts
 * runs the same check before marking a draft sendable.
 */

export const BANNED_TOKENS: readonly string[] = [
  "revolucionario",
  "sinergia",
  "potenciar",
  "desbloquear",
  "no dudes en",
  "solución",
  "espero que este correo te encuentre bien",
  "ojalá te encuentre",
  "espero que estés muy bien",
  "permíteme presentarte"
];

// em-dash (—), en-dash (–), and double-hyphen typed dash
const FORBIDDEN_DASH_REGEX = /[—–]|--/u;
const EXCLAMATION_REGEX = /[!¡]/u;

export interface QualityReport {
  ok: boolean;
  violations: string[];
  bodyWords: number;
  questionCount: number;
}

export function countWords(text: string): number {
  return text
    .trim()
    .split(/\s+/u)
    .filter((t) => t.length > 0).length;
}

export function countQuestions(text: string): number {
  // Spanish uses ¿ ... ? pairs; count closing ? as the canonical marker.
  return (text.match(/\?/gu) ?? []).length;
}

export function validateEmail(subject: string, body: string): QualityReport {
  const violations: string[] = [];
  const lowered = `${subject}\n${body}`.toLowerCase().normalize("NFC");

  for (const token of BANNED_TOKENS) {
    if (lowered.includes(token.toLowerCase())) {
      violations.push(`contains banned token: "${token}"`);
    }
  }

  if (FORBIDDEN_DASH_REGEX.test(body) || FORBIDDEN_DASH_REGEX.test(subject)) {
    violations.push("contains forbidden dash (— – or --)");
  }
  if (EXCLAMATION_REGEX.test(body) || EXCLAMATION_REGEX.test(subject)) {
    violations.push("contains exclamation marks");
  }

  const bodyWords = countWords(body);
  if (bodyWords > 90) {
    violations.push(`body is ${bodyWords} words (max 90)`);
  }
  if (bodyWords < 25) {
    violations.push(`body is ${bodyWords} words (min 25, likely too thin)`);
  }

  const questionCount = countQuestions(body);
  if (questionCount > 1) {
    violations.push(`body has ${questionCount} questions (max 1)`);
  }

  const subjectWords = countWords(subject);
  if (subjectWords < 4 || subjectWords > 8) {
    violations.push(`subject is ${subjectWords} words (target 4-8 — accommodates proper-noun company names)`);
  }
  if (/[.!?]$/u.test(subject.trim())) {
    violations.push("subject ends in punctuation");
  }

  // Basic ROI anchor: must reference one of the three pains.
  const anchors = ["pagos incompletos", "referencias equivocadas", "pagos consolidados"];
  const hasAnchor = anchors.some((a) => lowered.includes(a));
  if (!hasAnchor) {
    violations.push("body does not reference any ROI anchor (pagos incompletos / referencias equivocadas / pagos consolidados)");
  }

  return {
    ok: violations.length === 0,
    violations,
    bodyWords,
    questionCount
  };
}
