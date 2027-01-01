export function parsePrivatePersonalizationCommand(value) {
  const text = String(value || '').trim();
  if (!text) return null;

  const command = text.match(/^!\s*personalization(?:\s+(show|clear|confirm|cancel))?$/i);
  if (command) return (command[1] || 'show').toLowerCase();

  if (/^(?:personalization(?:\s+show)?|(?:show|view) my personalization|what do you remember about me\??)$/i.test(text)) return 'show';
  if (/^(?:forget|clear|delete) my personalization$/i.test(text)) return 'clear';
  if (/^confirm personalization clear$/i.test(text)) return 'confirm';
  if (/^cancel personalization clear$/i.test(text)) return 'cancel';
  return null;
}
