// Estado do app inteiro. Toda mudança na coleção passa por `change(...)`: guarda a versão
// anterior (Desfazer), salva no aparelho e, com login, envia para o Supabase.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { ClaudeClient, ClaudeError } from '../core/claude';
import { cardById, clone, setById } from '../core/collection';
import { localParse } from '../core/localParser';
import { AppData, Card, CardSet, emptyData, OwnedCard } from '../core/models';
import { appData } from '../core/normalize';
import * as P from '../core/personalization';
import { headlineUSD } from '../core/pricing';
import { resolveScan, ScanOutcome } from '../core/scan';
import { TcgdexClient } from '../core/tcgdex';
import { getClaudeKey, setClaudeKey } from './secrets';
import { supabase } from './supabase';
import { cardsOf } from './trades';
import type { TradeCard } from '../core/trades';
export type { TradeCard };

WebBrowser.maybeCompleteAuthSession();

export type Account = { id: string; email: string | null; name: string | null; username: string | null; provider: string };
export type SyncState = 'local' | 'saving' | 'saved' | 'error';
export type Toast = { id: number; text: string; undo: boolean };
export type Plan = { reply: string; actions: P.Action[]; viaClaude: boolean };

type Store = {
  ready: boolean;
  data: AppData;
  change: (message: string | null, edit: (d: AppData) => AppData, undoable?: boolean) => void;
  undo: () => void;
  toast: Toast | null;
  show: (text: string, undo?: boolean) => void;
  // conta
  account: Account | null;
  guest: boolean;
  setGuest: (v: boolean) => void;
  sync: SyncState;
  syncNow: () => Promise<void>;
  signOut: () => Promise<void>;
  deleteCloudData: () => Promise<boolean>;
  signInEmail: (email: string, password: string) => Promise<string | null>;
  signUpEmail: (email: string, password: string, username: string, name: string) => Promise<string | null>;
  resetPassword: (email: string) => Promise<string | null>;
  signInOAuth: (provider: 'google' | 'apple') => Promise<string | null>;
  // catálogo
  tcg: TcgdexClient;
  catalogSets: CardSet[];
  loadSets: () => Promise<string | null>;
  setCards: Record<string, Card[]>;
  loadSet: (id: string) => Promise<{ set: CardSet | null; cards: Card[]; error: string | null }>;
  remember: (card: Card, set: CardSet | null) => void;
  lookupCard: (id: string) => { card: Card; set: CardSet | null } | null;
  fetchCard: (id: string) => Promise<{ card: Card; set: CardSet } | null>;
  pool: () => Card[];
  // IA
  claudeKey: string;
  saveClaudeKey: (k: string) => Promise<void>;
  identify: (base64Jpeg: string) => Promise<ScanOutcome>;
  plan: (request: string) => Promise<Plan>;
  applyPlan: (actions: P.Action[]) => void;
  // trocas (site)
  tradeCards: TradeCard[];
  loadTradeCards: () => Promise<void>;
  putForTrade: (card: Card, set: CardSet | null, copy: OwnedCard) => Promise<string | null>;
  removeTradeCard: (id: number) => Promise<void>;
};

const Ctx = createContext<Store | null>(null);
export const useStore = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore fora do StoreProvider');
  return s;
};

const localKey = (uid: string | null) => `fichario:data:${uid ?? 'convidado'}`;
const authMessage = (m: string) =>
  /invalid login/i.test(m) ? 'E-mail ou senha incorretos.'
  : /already registered|already exists/i.test(m) ? 'Já existe uma conta com esse e-mail. Toque em Entrar.'
  : /password/i.test(m) && /6/.test(m) ? 'A senha precisa ter pelo menos 6 caracteres.'
  : /duplicate key.*username|profiles_username_key/i.test(m) ? 'Esse nome de usuário já existe. Escolha outro.'
  : /network|fetch/i.test(m) ? 'Sem internet. Tente de novo quando estiver conectado.'
  : m;

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [data, setData] = useState<AppData>(emptyData());
  const dataRef = useRef(data);
  const undoStack = useRef<AppData[]>([]);
  const [toast, setToast] = useState<Toast | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const accountRef = useRef<Account | null>(null);
  const [guest, setGuestState] = useState(false);
  const [sync, setSync] = useState<SyncState>('local');
  const [claudeKey, setKey] = useState('');
  const [catalogSets, setCatalogSets] = useState<CardSet[]>([]);
  const [setCards, setSetCards] = useState<Record<string, Card[]>>({});
  const [tradeCards, setTradeCards] = useState<TradeCard[]>([]);
  const cache = useRef<Record<string, { card: Card; set: CardSet | null }>>({});
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tcg = useMemo(() => new TcgdexClient(), []);
  const started = useRef(false);

  const replace = useCallback((d: AppData) => { dataRef.current = d; setData(d); }, []);

  const show = useCallback((text: string, undo = false) => {
    const t = { id: Date.now(), text, undo };
    setToast(t);
    setTimeout(() => setToast((cur) => (cur?.id === t.id ? null : cur)), undo ? 4500 : 2600);
  }, []);

  // ---------- salvar ----------
  const pushCloud = useCallback(async (d: AppData, uid: string) => {
    if (!supabase) return;
    setSync('saving');
    const { error } = await supabase.from('fichario_state').upsert({ user_id: uid, state: d, version: d.version });
    setSync(error ? 'error' : 'saved');
  }, []);

  const persist = useCallback((d: AppData) => {
    const uid = accountRef.current?.id ?? null;
    AsyncStorage.setItem(localKey(uid), JSON.stringify(d)).catch(() => {});
    if (uid) {
      setSync('saving');
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => pushCloud(dataRef.current, uid), 900);
    }
  }, [pushCloud]);

  const change = useCallback((message: string | null, edit: (d: AppData) => AppData, undoable = true) => {
    const before = dataRef.current;
    const after = edit(before);
    if (after === before || JSON.stringify(after) === JSON.stringify(before)) return;
    if (undoable) { undoStack.current.push(before); if (undoStack.current.length > 20) undoStack.current.shift(); }
    replace(after);
    persist(after);
    if (message) show(message, undoable);
  }, [persist, replace, show]);

  const undo = useCallback(() => {
    const prev = undoStack.current.pop();
    if (!prev) return;
    replace(prev); persist(prev); show('Desfeito');
  }, [persist, replace, show]);

  // ---------- conta ----------
  const loadLocal = useCallback(async (uid: string | null) => {
    try { const raw = await AsyncStorage.getItem(localKey(uid)); return raw ? appData(JSON.parse(raw)) : null; } catch { return null; }
  }, []);

  const onSession = useCallback(async (user: { id: string; email?: string | null; app_metadata?: any; user_metadata?: any } | null) => {
    // Eventos repetidos (ex.: renovação do token) não recarregam a coleção.
    if (started.current && (user?.id ?? null) === (accountRef.current?.id ?? null)) return;
    started.current = true;
    undoStack.current = [];
    if (!user || !supabase) {
      accountRef.current = null; setAccount(null); setSync('local');
      replace((await loadLocal(null)) ?? emptyData());
      return;
    }
    const { data: prof } = await supabase.from('profiles').select('username, display_name').eq('id', user.id).maybeSingle();
    const acc: Account = { id: user.id, email: user.email ?? null, name: prof?.display_name ?? user.user_metadata?.full_name ?? null,
      username: prof?.username ?? null, provider: user.app_metadata?.provider ?? 'email' };
    accountRef.current = acc; setAccount(acc); setGuestState(false); AsyncStorage.setItem('fichario:guest', '0').catch(() => {});
    const cached = await loadLocal(user.id);
    if (cached) replace(cached);
    const { data: row, error } = await supabase.from('fichario_state').select('state').eq('user_id', user.id).maybeSingle();
    if (error) { setSync('error'); return; }
    if (row?.state) {
      const remote = appData(row.state);
      replace(remote);
      AsyncStorage.setItem(localKey(user.id), JSON.stringify(remote)).catch(() => {});
      setSync('saved');
    } else {
      // Primeira vez na conta: leva a coleção deste aparelho.
      let d = cached ?? (await loadLocal(null)) ?? emptyData();
      if (!d.profile.trainerName && acc.name) d = { ...d, profile: { ...d.profile, trainerName: acc.name.slice(0, 30) } };
      replace(d);
      AsyncStorage.setItem(localKey(user.id), JSON.stringify(d)).catch(() => {});
      await pushCloud(d, user.id);
    }
  }, [loadLocal, pushCloud, replace]);

  useEffect(() => {
    let alive = true;
    (async () => {
      setKey(await getClaudeKey());
      setGuestState((await AsyncStorage.getItem('fichario:guest').catch(() => null)) === '1');
      replace((await loadLocal(null)) ?? emptyData());
      if (!supabase) started.current = true;
      if (supabase) {
        const { data: s } = await supabase.auth.getSession();
        if (alive) await onSession(s.session?.user ?? null);
      }
      if (alive) setReady(true);
    })();
    const sub = supabase?.auth.onAuthStateChange((_e, session) => { onSession(session?.user ?? null); });
    return () => { alive = false; sub?.data.subscription.unsubscribe(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setGuest = useCallback((v: boolean) => { setGuestState(v); AsyncStorage.setItem('fichario:guest', v ? '1' : '0').catch(() => {}); }, []);

  const signInEmail = useCallback(async (email: string, password: string) => {
    if (!supabase) return 'O login ainda não foi configurado neste app.';
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return error ? authMessage(error.message) : null;
  }, []);

  const signUpEmail = useCallback(async (email: string, password: string, username: string, name: string) => {
    if (!supabase) return 'O login ainda não foi configurado neste app.';
    const { error } = await supabase.auth.signUp({ email, password, options: { data: { username, display_name: name || username } } });
    return error ? authMessage(error.message) : null;
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    if (!supabase) return 'O login ainda não foi configurado neste app.';
    const { error } = await supabase.auth.resetPasswordForEmail(email);
    return error ? authMessage(error.message) : null;
  }, []);

  const signInOAuth = useCallback(async (provider: 'google' | 'apple') => {
    if (!supabase) return 'O login ainda não foi configurado neste app.';
    const redirectTo = Platform.OS === 'web' ? globalThis.location?.href.split('?')[0] : Linking.createURL('/entrar');
    const { data: d, error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo, skipBrowserRedirect: Platform.OS !== 'web' } });
    if (error) return authMessage(error.message);
    if (Platform.OS === 'web') return null; // o navegador vai para o Google/Apple e volta
    if (!d?.url) return 'Não consegui abrir o login.';
    const res = await WebBrowser.openAuthSessionAsync(d.url, redirectTo);
    if (res.type !== 'success') return '';
    const code = new URL(res.url).searchParams.get('code');
    if (!code) return 'O login não foi concluído.';
    const { error: e2 } = await supabase.auth.exchangeCodeForSession(code);
    return e2 ? authMessage(e2.message) : null;
  }, []);

  const signOut = useCallback(async () => { await supabase?.auth.signOut(); }, []);

  const syncNow = useCallback(async () => { const uid = accountRef.current?.id; if (uid) await pushCloud(dataRef.current, uid); }, [pushCloud]);

  const deleteCloudData = useCallback(async () => {
    const uid = accountRef.current?.id;
    if (!supabase || !uid) return false;
    const { error } = await supabase.from('fichario_state').delete().eq('user_id', uid);
    if (error) return false;
    await AsyncStorage.removeItem(localKey(uid)).catch(() => {});
    await supabase.auth.signOut();
    return true;
  }, []);

  // ---------- catálogo ----------
  const remember = useCallback((card: Card, set: CardSet | null) => {
    const prev = cache.current[card.id];
    if (!prev || prev.card.partial || !card.partial) cache.current[card.id] = { card, set: set ?? prev?.set ?? null };
  }, []);

  const lookupCard = useCallback((id: string) => {
    const d = dataRef.current;
    const own = cardById(d, id);
    if (own) return { card: own, set: setById(d, own.setId) };
    return cache.current[id] ?? null;
  }, []);

  const fetchCard = useCallback(async (id: string) => {
    try {
      const r = await tcg.card(id);
      if (r) cache.current[id] = r;
      return r;
    } catch { return null; }
  }, [tcg]);

  const loadSets = useCallback(async () => {
    try { setCatalogSets(await tcg.sets()); return null; }
    catch { return 'Não consegui carregar as coleções agora. Tente de novo.'; }
  }, [tcg]);

  /** A carta vinda da busca traz a coleção resumida (sem sigla e ano); completa quando a coleção é aberta. */
  const refreshSet = useCallback((full: CardSet) => {
    const cur = dataRef.current.knownSets[full.id];
    if (!cur || (cur.code === full.code && cur.year === full.year && cur.logo === full.logo)) return;
    const d = clone(dataRef.current);
    d.knownSets[full.id] = { ...cur, ...Object.fromEntries(Object.entries(full).filter(([, v]) => v != null)) } as CardSet;
    replace(d); persist(d);
  }, [persist, replace]);

  const loadSet = useCallback(async (id: string) => {
    const d = dataRef.current;
    const custom = d.customSets.find((s) => s.id === id);
    if (custom) return { set: setById(d, id), cards: custom.cards, error: null };
    if (setCards[id]) return { set: setById(d, id) ?? catalogSets.find((s) => s.id === id) ?? null, cards: setCards[id], error: null };
    try {
      const r = await tcg.set(id);
      if (!r) return { set: setById(d, id), cards: [], error: 'Coleção não encontrada.' };
      setSetCards((m) => ({ ...m, [id]: r.cards }));
      refreshSet(r.set);
      for (const c of r.cards) remember(c, r.set);
      return { set: r.set, cards: r.cards, error: null };
    } catch {
      const offline = Object.values(d.knownCards).filter((c) => c.setId === id);
      return { set: setById(d, id), cards: offline, error: 'Sem internet: mostrando só as cartas que você já tem.' };
    }
  }, [catalogSets, refreshSet, remember, setCards, tcg]);

  // Completa em segundo plano as coleções do fichário que ainda estão sem sigla ou ano.
  useEffect(() => {
    if (!ready) return;
    const missing = dataRef.current.followedSets.filter((id) => { const s = dataRef.current.knownSets[id]; return s && !s.custom && (!s.code || !s.year); }).slice(0, 10);
    missing.forEach((id) => tcg.set(id).then((r) => r && refreshSet(r.set)).catch(() => {}));
  }, [ready, data.followedSets.length, refreshSet, tcg]);

  /** Cartas que o app conhece agora (coleção, desejos e coleções abertas). */
  const pool = useCallback(() => {
    const d = dataRef.current;
    const seen = new Set<string>(); const out: Card[] = [];
    for (const c of [...Object.values(d.knownCards), ...d.customSets.flatMap((s) => s.cards), ...Object.values(cache.current).map((x) => x.card)]) {
      if (!seen.has(c.id)) { seen.add(c.id); out.push(c); }
    }
    return out;
  }, []);

  // ---------- IA ----------
  const saveClaudeKey = useCallback(async (k: string) => { await setClaudeKey(k); setKey(k.trim()); }, []);

  const identify = useCallback(async (base64Jpeg: string) => {
    if (!claudeKey) throw new ClaudeError('no_key', 'Para escanear, salve a sua chave do Claude em Perfil.');
    const id = await new ClaudeClient(claudeKey).identify(base64Jpeg);
    const out = await resolveScan(id, dataRef.current, (name, number, official) => tcg.find(name, number, official));
    if (out.kind === 'found') remember(out.card, out.set);
    return out;
  }, [claudeKey, remember, tcg]);

  const plan = useCallback(async (request: string): Promise<Plan> => {
    const d = dataRef.current;
    const cards = pool();
    const ids = new Set(cards.map((c) => c.id));
    const sets = new Set([...d.followedSets, ...catalogSets.map((s) => s.id), ...Object.keys(d.knownSets)]);
    const validate = (raw: unknown) => P.validate(raw, d, (id) => ids.has(id), (id) => sets.has(id) && !setById(d, id)?.custom);
    if (claudeKey) {
      try {
        const setList = [...d.followedSets.map((id) => setById(d, id)).filter((s): s is CardSet => !!s), ...catalogSets.slice(0, 40)];
        const r = await new ClaudeClient(claudeKey).personalize(request, d, cards, setList);
        const acts = validate(r.actions);
        if (acts.length || r.reply) return { reply: r.reply, actions: acts, viaClaude: true };
      } catch { /* sem IA agora: usa a leitura local */ }
    }
    const local = localParse(request, d, cards);
    return { reply: local.reply, actions: validate(local.actions), viaClaude: false };
  }, [catalogSets, claudeKey, pool]);

  const applyPlan = useCallback((actions: P.Action[]) => {
    const only = actions.every(P.isRequest);
    change(only ? 'Sugestão anotada' : 'Personalização aplicada', (d) => P.apply(d, actions, (id) => lookupCard(id)?.card ?? null), !only);
  }, [change, lookupCard]);

  // ---------- trocas (mesmas tabelas do site e do bot) ----------
  const loadTradeCards = useCallback(async () => {
    const uid = accountRef.current?.id;
    if (!supabase || !uid) { setTradeCards([]); return; }
    setTradeCards(await cardsOf(uid));
  }, []);

  const putForTrade = useCallback(async (card: Card, set: CardSet | null, copy: OwnedCard) => {
    const uid = accountRef.current?.id;
    if (!supabase || !uid) return 'Entre na sua conta para pôr cartas para troca.';
    if (!card.verified) return 'Cartas fora do catálogo não podem ir para o site de trocas.';
    const { error } = await supabase.from('trade_cards').insert({
      owner_id: uid, card_id: card.id, name: card.name, number: card.number, set_name: set?.name ?? null, rarity: card.rarity,
      image: card.image ? `${card.image}/high.webp` : null, price_usd: headlineUSD(card), condition: copy.condition, quantity: Math.max(1, copy.quantity),
    });
    if (error) return 'Não consegui pôr a carta para troca agora.';
    await loadTradeCards();
    return null;
  }, [loadTradeCards]);

  const removeTradeCard = useCallback(async (id: number) => {
    if (!supabase) return;
    await supabase.from('trade_cards').delete().eq('id', id);
    await loadTradeCards();
  }, [loadTradeCards]);

  const value: Store = {
    ready, data, change, undo, toast, show, account, guest, setGuest, sync, syncNow, signOut, deleteCloudData,
    signInEmail, signUpEmail, resetPassword, signInOAuth, tcg, catalogSets, loadSets, setCards, loadSet, remember, lookupCard,
    fetchCard, pool, claudeKey, saveClaudeKey, identify, plan, applyPlan, tradeCards, loadTradeCards, putForTrade, removeTradeCard,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export { clone };
