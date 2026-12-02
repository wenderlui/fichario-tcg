// Conexão com o mesmo Supabase do site de trocas e do bot.
// Configure EXPO_PUBLIC_SUPABASE_URL e EXPO_PUBLIC_SUPABASE_ANON_KEY (veja .env.example).
// Sem elas, o app funciona sem conta, com a coleção salva só no aparelho.
import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export const supabase: SupabaseClient | null =
  url && anonKey
    ? createClient(url, anonKey, {
        auth: {
          storage: AsyncStorage,
          autoRefreshToken: true,
          persistSession: true,
          // No site o login com Google/Apple volta para a mesma página com ?code=.
          detectSessionInUrl: Platform.OS === 'web',
          flowType: 'pkce',
        },
      })
    : null;

export const supabaseConfigured = supabase !== null;

/** Endereço do app na web (links de convite e de perfil). As trocas são todas pelo app: o site é opcional. */
export const APP_URL = (process.env.EXPO_PUBLIC_APP_URL || 'https://wenderlui.github.io/fichario-tcg/app').replace(/\/$/, '');

/** Logins sociais ligados no Supabase (EXPO_PUBLIC_LOGIN_PROVIDERS, ex.: "google,apple"). Padrão: só Google. */
const providers = (process.env.EXPO_PUBLIC_LOGIN_PROVIDERS ?? 'google').toLowerCase().split(/[\s,]+/).filter(Boolean);
export const loginGoogle = providers.includes('google');
export const loginApple = providers.includes('apple');
