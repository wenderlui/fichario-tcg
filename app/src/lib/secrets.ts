// A chave do Claude é do próprio usuário e fica só neste aparelho:
// Keychain (iPhone) e armazenamento seguro (Android) pelo expo-secure-store; no navegador,
// o armazenamento local do site. Ela nunca vai para o Supabase.
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const KEY = 'anthropic_api_key';
const PRICE_KEY = 'pokemonpricetracker_api_key';

export const getClaudeKey = () => read(KEY);
export const setClaudeKey = (value: string) => write(KEY, value);

/** Chave grátis dos preços das cartas graduadas (PokemonPriceTracker): mesma regra, só neste aparelho. */
export const getPriceKey = () => read(PRICE_KEY);
export const setPriceKey = (value: string) => write(PRICE_KEY, value);

async function read(KEY: string): Promise<string> {
  try {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(KEY) ?? '';
    return (await SecureStore.getItemAsync(KEY)) ?? '';
  } catch {
    return '';
  }
}

async function write(KEY: string, value: string): Promise<void> {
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
