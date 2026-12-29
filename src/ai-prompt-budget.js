const MAX_SYSTEM_CHARS = 9000;
const MAX_CONTENT_CHARS = 4600;
const MAX_RESEARCH_CONTENT_CHARS = 30000;
const MAX_RESEARCH_EVIDENCE_CHARS = 26000;
const MAX_CONTENT_MESSAGES = 8;

function truncatePreservingEdges(value, limit) {
  const text = String(value || '');
  if (text.length <= limit) return text;
  const marker = '\n[…context compacted to protect provider limits…]\n';
  const available = Math.max(0, limit - marker.length);
  const head = Math.ceil(available * 0.72);
  const tail = available - head;
  return text.slice(0, head) + marker + (tail ? text.slice(-tail) : '');
}

function shrinkStructuredValue(value, maxStringChars, maxArrayItems, field = '') {
  if (typeof value === 'string') {
    if (field === 'researchEvidence') return truncatePreservingEdges(value, MAX_RESEARCH_EVIDENCE_CHARS);
    if (field === 'pageText') return truncatePreservingEdges(value, 9000);
    return truncatePreservingEdges(value, maxStringChars);
  }
  if (Array.isArray(value)) return value.slice(-maxArrayItems).map((item) => shrinkStructuredValue(item, maxStringChars, maxArrayItems));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, shrinkStructuredValue(item, maxStringChars, maxArrayItems, key)]));
  }
  return value;
}

function fitContentText(value, limit) {
  const text = String(value || '');
  if (text.length <= limit) return text;
  try {
    const parsed = JSON.parse(text);
    for (const [maxStringChars, maxArrayItems] of [[26000, 10], [12000, 8], [8000, 6], [5000, 4], [3000, 2], [1000, 2]]) {
      const compact = JSON.stringify(shrinkStructuredValue(parsed, maxStringChars, maxArrayItems));
      if (compact.length <= limit) return compact;
    }
  } catch {
    // Ordinary chat history and research evidence are not JSON.
  }
  return truncatePreservingEdges(text, limit);
}

export function estimateAIRequestCharacters(payload = {}) {
  const system = (payload.systemInstruction?.parts || []).reduce((sum, part) => sum + String(part.text || '').length, 0);
  const content = (payload.contents || []).reduce((sum, item) => sum + (item.parts || []).reduce((n, part) => n + String(part.text || '').length, 0), 0);
  return system + content;
}

export function boundAIRequestPayload(payload = {}, budget = 'standard') {
  if (budget !== 'conversation' && budget !== 'research') return payload;
  const isResearch = budget === 'research';
  const contentLimit = isResearch ? MAX_RESEARCH_CONTENT_CHARS : MAX_CONTENT_CHARS;
  const systemInstruction = payload.systemInstruction || {};
  const systemText = (Array.isArray(systemInstruction.parts) ? systemInstruction.parts : []).map((part) => String(part?.text || '')).join('\n');
  const boundedSystem = truncatePreservingEdges(systemText, MAX_SYSTEM_CHARS);
  const sourceContents = Array.isArray(payload.contents) ? payload.contents.slice(-MAX_CONTENT_MESSAGES) : [];
  const boundedContents = [];
  let remaining = contentLimit;
  for (let index = sourceContents.length - 1; index >= 0; index -= 1) {
    const item = sourceContents[index] || {};
    const partsText = (Array.isArray(item.parts) ? item.parts : []).map((part) => String(part?.text || '')).join('\n');
    if (!partsText || remaining <= 0) continue;
    const reserve = isResearch
      ? (index === sourceContents.length - 1 ? Math.min(28000, remaining) : Math.min(500, remaining))
      : (sourceContents.length === 1 ? Math.min(4000, remaining)
        : index === sourceContents.length - 1 ? Math.min(1600, remaining) : Math.min(420, remaining));
    const compact = fitContentText(partsText, Math.min(reserve, remaining));
    if (!compact) continue;
    boundedContents.unshift({ ...item, parts: [{ text: compact }] });
    remaining -= compact.length;
  }
  return { ...payload, systemInstruction: { ...systemInstruction, parts: [{ text: boundedSystem }] }, contents: boundedContents };
}

export const AI_PROMPT_BUDGET_LIMITS = Object.freeze({
  maxSystemChars: MAX_SYSTEM_CHARS,
  maxContentChars: MAX_CONTENT_CHARS,
  maxResearchContentChars: MAX_RESEARCH_CONTENT_CHARS,
  maxResearchEvidenceChars: MAX_RESEARCH_EVIDENCE_CHARS,
  maxContentMessages: MAX_CONTENT_MESSAGES
});
