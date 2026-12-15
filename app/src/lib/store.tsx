// Estado do app inteiro. Toda mudança na coleção passa por `change(...)`: guarda a versão
// anterior (Desfazer), salva no aparelho e, com login, envia para o Supabase.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { ClaudeClient, ClaudeError } from '../core/claude';
import { cardById, clone, mergeData, setById } from '../core/collection';
import { localParse } from '../core/localParser';
import { AppData, Card, CardSet, emptyData, OwnedCard } from '../core/models';
import { appData } from '../core/normalize';
import * as P from '../core/personalization';
import { headlineUSD } from '../core/pricing';
import { resolveScan, ScanOutcome } from '../core/scan';
import { OfflineCache } from '../core/offlineCache';
import { TcgdexClient } from '../core/tcgdex';
import { fetchGraded, GradedPrices } from '../core/grades';
import { getClaudeKey, getPriceKey, setClaudeKey, setPriceKey } from './secrets';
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
  change: (message: string | null, edit: (d: AppData) => AppData, undoable?: boolean, opts?: { semConta?: boolean }) => void;
  /** Sem conta (com login disponível): só consulta cartas; nada do álbum é salvo. */
  consulta: boolean;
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
  /** Chave grátis dos preços das cartas graduadas (PokemonPriceTracker). */
  priceKey: string;
  savePriceKey: (k: string) => Promise<void>;
  /** Preço real por nota (PSA 10, CGC Pristine 10...). null = sem chave ou carta sem código de loja; lança GradedError com a mensagem. */
  loadGraded: (card: Card) => Promise<GradedPrices | null>;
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
/** Marca que há mudança deste aparelho ainda não enviada para a nuvem (sobrevive a fechar o app). */
const pendingKey = (uid: string) => `fichario:pendente:${uid}`;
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
  const [priceKey, setPKey] = useState('');
  const [catalogSets, setCatalogSets] = useState<CardSet[]>([]);
  const [setCards, setSetCards] = useState<Record<string, Card[]>>({});
  const [tradeCards, setTradeCards] = useState<TradeCard[]>([]);
  const cache = useRef<Record<string, { card: Card; set: CardSet | null }>>({});
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Plano B: as respostas da TCGdex ficam salvas no aparelho; se ela cair, o app mostra a última versão.
  const tcg = useMemo(() => { const c = new TcgdexClient(); c.useOffline(new OfflineCache(AsyncStorage)); return c; }, []);
  const started = useRef(false);
  // Segurança da nuvem: só grava depois de ler a versão da nuvem (senão a cópia do aparelho
  // poderia apagar cartas salvas de outro aparelho) e tenta de novo sozinho quando falha.
  const cloudReady = useRef(false);
  const dirty = useRef(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retries = useRef(0);
  const pushRef = useRef<(d: AppData, uid: string) => Promise<void>>(async () => {});
  const loadRemoteRef = useRef<(uid: string, acc: Account, cached: AppData | null) => Promise<void>>(async () => {});

  const replace = useCallback((d: AppData) => { dataRef.current = d; setData(d); }, []);

  const show = useCallback((text: string, undo = false) => {
    const t = { id: Date.now(), text, undo };
    setToast(t);
    setTimeout(() => setToast((cur) => (cur?.id === t.id ? null : cur)), undo ? 4500 : 2600);
  }, []);

  // ---------- salvar ----------
  const retryLater = useCallback((fn: () => void) => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
    const wait = Math.min(60000, 3000 * 2 ** retries.current++); // 3 s, 6 s, 12 s… até 1 min
    retryTimer.current = setTimeout(fn, wait);
  }, []);

  const pushCloud = useCallback(async (d: AppData, uid: string): Promise<void> => {
    if (!supabase || accountRef.current?.id !== uid) return;
    if (!cloudReady.current) { setSync('error'); return; } // ainda não leu a nuvem: não sobrescreve
    setSync('saving');
    const { error } = await supabase.from('fichario_state').upsert({ user_id: uid, state: d, version: d.version });
    if (accountRef.current?.id !== uid) return;
    if (error) {
      setSync('error');
      retryLater(() => pushRef.current(dataRef.current, uid));
      return;
    }
    retries.current = 0;
    if (dataRef.current === d) { dirty.current = false; AsyncStorage.removeItem(pendingKey(uid)).catch(() => {}); }
    setSync('saved');
  }, [retryLater]);

  const persist = useCallback((d: AppData) => {
    const uid = accountRef.current?.id ?? null;
    AsyncStorage.setItem(localKey(uid), JSON.stringify(d)).catch(() => {});
    if (uid) {
      dirty.current = true;
      AsyncStorage.setItem(pendingKey(uid), '1').catch(() => {});
      setSync('saving');
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => pushCloud(dataRef.current, uid), 900);
    }
  }, [pushCloud]);

  const change = useCallback((message: string | null, edit: (d: AppData) => AppData, undoable = true, opts?: { semConta?: boolean }) => {
    // Sem conta só dá para consultar: álbum, desejos e personalização precisam de conta.
    // (Só ajustes de consulta, como preços em reais, passam com semConta.)
    if (supabase && !accountRef.current && !opts?.semConta) { show('Entre na sua conta para salvar 🙂'); return; }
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

  /** Lê a coleção da nuvem. Se falhar, mostra "erro" e tenta de novo sozinho; não grava nada antes de ler. */
  const loadRemote = useCallback(async (uid: string, acc: Account, cached: AppData | null): Promise<void> => {
    if (!supabase || accountRef.current?.id !== uid) return;
    const { data: row, error } = await supabase.from('fichario_state').select('state').eq('user_id', uid).maybeSingle();
    if (accountRef.current?.id !== uid) return;
    if (error) {
      setSync('error');
      retryLater(() => loadRemoteRef.current(uid, acc, cached));
      return;
    }
    cloudReady.current = true;
    retries.current = 0;
    if (row?.state && !dirty.current) {
      const remote = appData(row.state);
      replace(remote);
      AsyncStorage.setItem(localKey(uid), JSON.stringify(remote)).catch(() => {});
      setSync('saved');
    } else if (row?.state) {
      // A pessoa mexeu enquanto a nuvem não respondia: junta as duas versões sem perder cartas e grava.
      const merged = mergeData(appData(row.state), dataRef.current);
      replace(merged);
      AsyncStorage.setItem(localKey(uid), JSON.stringify(merged)).catch(() => {});
      await pushCloud(merged, uid);
    } else {
      // Primeira vez na conta: leva a coleção deste aparelho.
      let d = dirty.current ? dataRef.current : cached ?? (await loadLocal(null)) ?? emptyData();
      if (!d.profile.trainerName && acc.name) d = { ...d, profile: { ...d.profile, trainerName: acc.name.slice(0, 30) } };
      replace(d);
      AsyncStorage.setItem(localKey(uid), JSON.stringify(d)).catch(() => {});
      await pushCloud(d, uid);
    }
  }, [loadLocal, pushCloud, replace, retryLater]);

  useEffect(() => { pushRef.current = pushCloud; loadRemoteRef.current = loadRemote; }, [pushCloud, loadRemote]);

  const onSession = useCallback(async (user: { id: string; email?: string | null; app_metadata?: any; user_metadata?: any } | null) => {
    // Eventos repetidos (ex.: renovação do token) não recarregam a coleção.
    if (started.current && (user?.id ?? null) === (accountRef.current?.id ?? null)) return;
    started.current = true;
    undoStack.current = [];
    if (!user || !supabase) {
      if (retryTimer.current) clearTimeout(retryTimer.current);
      cloudReady.current = false; dirty.current = false;
      accountRef.current = null; setAccount(null); setSync('local');
      replace((await loadLocal(null)) ?? emptyData());
      return;
    }
    const { data: prof } = await supabase.from('profiles').select('username, display_name').eq('id', user.id).maybeSingle();
    const acc: Account = { id: user.id, email: user.email ?? null, name: prof?.display_name ?? user.user_metadata?.full_name ?? null,
      username: prof?.username ?? null, provider: user.app_metadata?.provider ?? 'email' };
    accountRef.current = acc; setAccount(acc); setGuestState(false); AsyncStorage.setItem('fichario:guest', '0').catch(() => {});
    cloudReady.current = false; retries.current = 0;
    if (retryTimer.current) clearTimeout(retryTimer.current);
    const cached = await loadLocal(user.id);
    if (cached) replace(cached);
    // Mudança feita antes de fechar o app e que não chegou a ir para a nuvem: não pode ser apagada pela nuvem.
    dirty.current = !!cached && (await AsyncStorage.getItem(pendingKey(user.id)).catch(() => null)) === '1';
    await loadRemote(user.id, acc, cached);
  }, [loadLocal, loadRemote, replace]);

  useEffect(() => {
    let alive = true;
    (async () => {
      setKey(await getClaudeKey());
      setPKey(await getPriceKey());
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

  // "Sincronizar agora": se ainda não leu a nuvem, lê; senão, grava.
  const syncNow = useCallback(async () => {
    const acc = accountRef.current;
    if (!acc) return;
    retries.current = 0;
    if (cloudReady.current) await pushCloud(dataRef.current, acc.id);
    else await loadRemote(acc.id, acc, await loadLocal(acc.id));
  }, [loadLocal, loadRemote, pushCloud]);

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

  const savePriceKey = useCallback(async (k: string) => { await setPriceKey(k); setPKey(k.trim()); }, []);

  const loadGraded = useCallback(async (card: Card) => {
    const known = dataRef.current.knownCards[card.id]?.prices?.graded ?? cache.current[card.id]?.card.prices?.graded ?? card.prices?.graded;
    if (known && Date.now() - Date.parse(known.at) < 24 * 3600 * 1000) return known;
    if (!priceKey || !card.verified) return null;
    // Cartas salvas por versões antigas do app não têm o código da loja: busca de novo.
    const id = card.prices?.tcgplayerId ?? (await tcg.card(card.id).catch(() => null))?.card.prices?.tcgplayerId;
    if (!id) return null;
    const graded = await fetchGraded(id, priceKey);
    const hit = cache.current[card.id];
    if (hit?.card.prices) cache.current[card.id] = { ...hit, card: { ...hit.card, prices: { ...hit.card.prices, graded } } };
    if (dataRef.current.knownCards[card.id]?.prices) {
      const d = clone(dataRef.current);
      const prices = d.knownCards[card.id].prices!;
      d.knownCards[card.id].prices = { ...prices, tcgplayerId: prices.tcgplayerId ?? id, graded };
      replace(d); persist(d);
    }
    return graded;
  }, [persist, priceKey, replace, tcg]);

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
    try {
      const local = localParse(request.slice(0, 500), d, cards);
      return { reply: local.reply, actions: validate(local.actions), viaClaude: false };
    } catch {
      return { reply: 'Não consegui entender esse pedido. Pode dizer de outro jeito?', actions: [], viaClaude: false };
    }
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
    if (!card.verified) return 'Cartas fora do catálogo não podem ir para troca.';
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
    ready, data, change, consulta: !!supabase && !account, undo, toast, show, account, guest, setGuest, sync, syncNow, signOut, deleteCloudData,
    signInEmail, signUpEmail, resetPassword, signInOAuth, tcg, catalogSets, loadSets, setCards, loadSet, remember, lookupCard,
    fetchCard, pool, claudeKey, saveClaudeKey, priceKey, savePriceKey, loadGraded, identify, plan, applyPlan, tradeCards, loadTradeCards, putForTrade, removeTradeCard,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export { clone };
