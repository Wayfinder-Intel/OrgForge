import { isNetlifyApiMode } from '../../data/wixStore';
import type { VaultHistoryEntry, VaultLot, VaultState } from '../types/vault';

const LOCAL_VAULT_KEY = 'orgforge_material_vault_v1';

const EMPTY_VAULT: VaultState = {
  lots: [],
  history: [],
  updatedAt: new Date(0).toISOString(),
};

export function readLocalVaultState(): VaultState {
  try {
    const raw = window.localStorage.getItem(LOCAL_VAULT_KEY);
    if (!raw) return { ...EMPTY_VAULT, updatedAt: new Date().toISOString() };
    const parsed = JSON.parse(raw) as Partial<VaultState>;
    return {
      lots: Array.isArray(parsed.lots) ? parsed.lots : [],
      history: Array.isArray(parsed.history) ? parsed.history : [],
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return { ...EMPTY_VAULT, updatedAt: new Date().toISOString() };
  }
}

export function writeLocalVaultState(state: VaultState): void {
  try {
    window.localStorage.setItem(LOCAL_VAULT_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export async function loadVaultState(): Promise<{ state: VaultState; synced: boolean }> {
  if (isNetlifyApiMode()) {
    try {
      const res = await fetch('/api/vault', { credentials: 'include' });
      if (res.ok) {
        const data = (await res.json()) as { myVault?: VaultState | null };
        if (data.myVault) {
          writeLocalVaultState(data.myVault);
          return { state: data.myVault, synced: true };
        }
      }
    } catch {
      // Fall back to local cache
    }
  }
  return { state: readLocalVaultState(), synced: false };
}

export async function saveVaultState(
  lots: VaultLot[],
  history: VaultHistoryEntry[],
): Promise<{ state: VaultState; synced: boolean }> {
  const nextState: VaultState = {
    lots,
    history: history.slice(0, 150),
    updatedAt: new Date().toISOString(),
  };

  // Always update local cache immediately (enables zero-login usage + instant Crafter Log reads)
  writeLocalVaultState(nextState);

  if (isNetlifyApiMode()) {
    try {
      const res = await fetch('/api/vault', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'saveMyVault',
          lots: nextState.lots,
          history: nextState.history,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { myVault?: VaultState };
        if (data.myVault) {
          writeLocalVaultState(data.myVault);
          return { state: data.myVault, synced: true };
        }
      }
    } catch {
      // Keep local cache saved
    }
  }

  return { state: nextState, synced: false };
}
