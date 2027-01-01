const RESPONSE_SIGNATURES = Object.freeze({
  groq: '..',
  gemini: '...',
  cloudflare: '....',
  selfResearch: '....'
});

/**
 * Append a diagnostic signature on a separate final line.
 * The signature is added after response generation, never by the model.
 */
export function appendResponseSignature(reply, engine, enabled = false) {
  const original = String(reply || '');
  if (!original.trim() || enabled !== true) return original;
  const text = original.trim();
  const signature = RESPONSE_SIGNATURES[engine];
  if (!signature) return text;
  return text + '\n' + signature;
}
