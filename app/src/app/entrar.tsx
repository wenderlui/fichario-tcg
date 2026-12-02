// Entrar: Google, Apple ou e-mail (Supabase, a mesma conta do site de trocas) ou usar sem conta.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Lens, T, useTheme } from '../components/ui';
import { useStore } from '../lib/store';
import { loginApple, loginGoogle, supabaseConfigured } from '../lib/supabase';
import { FIXED } from '../lib/theme';

type Mode = 'choose' | 'signin' | 'signup';
const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

export default function SignIn() {
  const { account, setGuest, signInEmail, signUpEmail, resetPassword, signInOAuth } = useStore();
  const { bg, surface, text, muted, sunk } = useTheme();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<Mode>('choose');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => { if (account) router.replace('/'); }, [account]);

  async function run(fn: () => Promise<string | null>) {
    setBusy(true); setError(null); setInfo(null);
    const err = await fn();
    setBusy(false);
    if (err) setError(err);
  }

  function submit() {
    if (!validEmail(email)) { setError('Digite um e-mail válido, como voce@exemplo.com.'); return; }
    if (password.length < 6) { setError('A senha precisa ter pelo menos 6 caracteres.'); return; }
    if (mode === 'signup') {
      const u = username.trim().toLowerCase();
      if (!/^[a-z0-9_]{3,20}$/.test(u)) { setError('O nome de usuário precisa ter de 3 a 20 letras minúsculas, números ou _.'); return; }
      run(async () => {
        const e = await signUpEmail(email.trim(), password, u, name.trim());
        if (!e) setInfo('Conta criada. Se o app pedir, confirme pelo e-mail e depois entre.');
        return e;
      });
    } else run(() => signInEmail(email.trim(), password));
  }

  const field = (value: string, set: (v: string) => void, label: string, extra: object = {}) => (
    <TextInput value={value} onChangeText={set} placeholder={label} placeholderTextColor={muted} accessibilityLabel={label}
      style={{ backgroundColor: sunk, borderRadius: 14, padding: 13, fontSize: 15, color: text }} {...extra} />
  );

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <View style={{ backgroundColor: FIXED.pokeball, paddingTop: insets.top + 40, paddingBottom: 70, paddingHorizontal: 24, alignItems: 'center', gap: 14 }}>
          <Lens size={86} />
          <Text style={{ color: '#fff', fontSize: 36, fontWeight: '800' }}>Fichário TCG</Text>
          <Text style={{ color: 'rgba(255,255,255,0.9)', fontWeight: '700', textAlign: 'center' }}>Escaneie, organize e acompanhe o valor das suas cartas Pokémon.</Text>
        </View>
        <View style={{ marginTop: -44, marginHorizontal: 16, backgroundColor: surface, borderRadius: 26, padding: 18, gap: 10,
          shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 20, shadowOffset: { width: 0, height: 10 }, elevation: 6 }}>
          {mode === 'choose' ? (
            <>
              <T size={20} weight="700" style={{ textAlign: 'center', marginBottom: 4 }}>Entre para salvar sua coleção</T>
              {loginGoogle && <Button kind="light" icon="logo-google" title="Continuar com Google" disabled={!supabaseConfigured} onPress={() => run(() => signInOAuth('google'))} />}
              {loginApple && Platform.OS !== 'android' && (
                <Pressable accessibilityRole="button" disabled={!supabaseConfigured} onPress={() => run(() => signInOAuth('apple'))}
                  style={{ minHeight: 50, borderRadius: 16, backgroundColor: '#000', flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', opacity: supabaseConfigured ? 1 : 0.45 }}>
                  <Ionicons name="logo-apple" size={20} color="#fff" /><Text style={{ color: '#fff', fontWeight: '800', fontSize: 15.5 }}>Continuar com Apple</Text>
                </Pressable>
              )}
              <Button kind="ghost" icon="mail" title="Entrar com e-mail" disabled={!supabaseConfigured} onPress={() => { setMode('signin'); setError(null); }} />
              <Pressable accessibilityRole="button" onPress={() => { setGuest(true); router.replace(supabaseConfigured ? '/precos' : '/'); }} style={{ alignSelf: 'center', padding: 8 }}>
                <Text style={{ color: muted, fontWeight: '800', textDecorationLine: 'underline' }}>{supabaseConfigured ? 'Só consultar cartas (sem conta)' : 'Usar sem conta'}</Text>
              </Pressable>
              <T size={12} muted style={{ textAlign: 'center' }}>
                {supabaseConfigured ? 'A mesma conta vale no navegador, no iPhone e no Android. Sem conta, você só consulta cartas e preços: para montar o álbum, entre.'
                  : 'O login ainda não foi configurado neste app (falta o Supabase). Você pode usar sem conta.'}
              </T>
            </>
          ) : (
            <>
              <T size={20} weight="700" style={{ textAlign: 'center' }}>{mode === 'signup' ? 'Criar conta' : 'Entrar com e-mail'}</T>
              {mode === 'signup' && field(username, setUsername, 'Nome de usuário (ex.: wender)', { autoCapitalize: 'none', autoCorrect: false })}
              {mode === 'signup' && field(name, setName, 'Seu nome (opcional)')}
              {field(email, setEmail, 'E-mail', { autoCapitalize: 'none', autoCorrect: false, keyboardType: 'email-address', textContentType: 'emailAddress' })}
              {field(password, setPassword, 'Senha (pelo menos 6 caracteres)', { secureTextEntry: true, textContentType: mode === 'signup' ? 'newPassword' : 'password' })}
              <Button title={mode === 'signup' ? 'Criar conta' : 'Entrar'} busy={busy} onPress={submit} />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Pressable onPress={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setError(null); }}><Text style={{ color: FIXED.pokeball, fontWeight: '800' }}>{mode === 'signup' ? 'Já tenho conta' : 'Criar conta'}</Text></Pressable>
                {mode === 'signin' && (
                  <Pressable onPress={() => {
                    if (!validEmail(email)) { setError('Digite seu e-mail acima para receber o link.'); return; }
                    run(async () => { const e = await resetPassword(email.trim()); if (!e) setInfo(`Enviamos um link para ${email.trim()} criar uma senha nova.`); return e; });
                  }}><Text style={{ color: FIXED.pokeball, fontWeight: '800' }}>Esqueci a senha</Text></Pressable>
                )}
              </View>
              <Pressable onPress={() => { setMode('choose'); setError(null); }} style={{ alignSelf: 'center', padding: 6 }}><Text style={{ color: muted, fontWeight: '800' }}>Voltar</Text></Pressable>
            </>
          )}
          {busy && mode === 'choose' && <ActivityIndicator />}
          {!!error && <Text style={{ color: FIXED.bad, fontWeight: '700', textAlign: 'center' }}>{error}</Text>}
          {!!info && <Text style={{ color: FIXED.good, fontWeight: '700', textAlign: 'center' }}>{info}</Text>}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
