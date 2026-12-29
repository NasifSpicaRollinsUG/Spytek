import { getBotSettings, updateBotSettings } from './store.js';

export const IDENTITY_MODES = Object.freeze(['boss', 'guest']);

export function normalizeIdentityMode(value) {
  return value === 'guest' ? 'guest' : 'boss';
}

export async function getIdentityMode() {
  const settings = await getBotSettings();
  return normalizeIdentityMode(settings.identityMode);
}

export async function setIdentityMode(mode) {
  if (!IDENTITY_MODES.includes(mode)) {
    throw new Error('Identity mode must be boss or guest.');
  }
  await updateBotSettings((settings) => ({ ...settings, identityMode: mode }));
  return mode;
}

export async function isCreatorIdentityEnabled() {
  return (await getIdentityMode()) === 'boss';
}
