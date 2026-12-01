// A chave do Claude é do próprio usuário e fica só neste aparelho:
// Keychain (iPhone) e armazenamento seguro (Android) pelo expo-secure-store; no navegador,
// o armazenamento local do site. Ela nunca vai para o Supabase.
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const KEY = 'anthropic_api_key';

export async function getClaudeKey(): Promise<string> {
  try {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(KEY) ?? '';
    return (await SecureStore.getItemAsync(KEY)) ?? '';
  } catch {
    return '';
  }
}

export async function setClaudeKey(value: string): Promise<void> {
  const v = value.trim();
  try {
    if (Platform.OS === 'web') {
      if (v) globalThis.localStorage?.setItem(KEY, v); else globalThis.localStorage?.removeItem(KEY);
      return;
    }
    if (v) await SecureStore.setItemAsync(KEY, v); else await SecureStore.deleteItemAsync(KEY);
  } catch {
    /* sem armazenamento disponível: a chave vale só nesta sessão */
  }
}
