// Trocas com a galera: quem tem a carta, os amigos, os pedidos e as minhas cartas para troca.
// Tudo direto no banco (Supabase), sem passar pelo site: o bot do WhatsApp lê as mesmas tabelas e avisa o grupo.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Share, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { confirm } from '../../components/confirm';
import { RequestItem, TradeRow } from '../../components/TradeBits';
import { Button, Card as Box, DexHeader, HeaderSub, HeaderTitle, Hint, Row, SectionTitle, Segmented, T, Tag, useTheme } from '../../components/ui';
import * as C from '../../core/collection';
import { Member, notListed, sortMembers, splitRequests, Status, TradeCard, TradeRequest, wishMatches } from '../../core/trades';
import { useStore } from '../../lib/store';
import { APP_URL, supabaseConfigured } from '../../lib/supabase';
import * as api from '../../lib/trades';
import { FIXED } from '../../lib/theme';

type Seg = 'galera' | 'pedidos' | 'minhas';

const profile = (m: Member) => router.push({ pathname: '/galera/[username]', params: { username: m.username } });
const ask = (c: TradeCard) => router.push({ pathname: '/pedir/[id]', params: { id: String(c.id) } });

/** Convite para a galera: link do app (e do meu perfil, se tiver usuário). Sem compartilhar, copia. */
async function invite(username: string | null | undefined, show: (t: string) => void) {
  const text = `Bora trocar cartas Pokémon no Fichário TCG? Monte seu álbum, veja preços e peça trocas: ${APP_URL}` +
    (username ? `\nMinhas cartas para troca: ${APP_URL}/galera/${username}` : '');
  try { await Share.share({ message: text }); }
  catch { await Clipboard.setStringAsync(text); show('Convite copiado. Cole no WhatsApp'); }
}

function BotBanner() {
  const { top, surface, line } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Bot do WhatsApp" onPress={() => router.push('/bot')}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: surface, borderWidth: 1, borderColor: line }}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#25D366', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="logo-whatsapp" size={22} color="#fff" />
      </View>
      <View style={{ flex: 1 }}>
        <Row style={{ gap: 6 }}><T size={15} weight="800">Bot do WhatsApp</T><Tag text="PLUS" color={top} /></Row>
        <T size={12.5} muted>Preço e “quem tem” direto no grupo, e aviso de cada pedido de troca</T>
      </View>
      <Ionicons name="chevron-forward" size={20} color={line} />
    </Pressable>
  );
}

export default function Trades() {
  const { data, account, setGuest, tradeCards, loadTradeCards, removeTradeCard, show } = useStore();
  const { bg, sunk, text, muted, top } = useTheme();
  const [seg, setSeg] = useState<Seg>('galera');
  const [galera, setGalera] = useState<api.Galera | null>(null);
  const [requests, setRequests] = useState<TradeRequest[] | null>(null);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Awaited<ReturnType<typeof api.whoHas>> | null>(null);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [wa, setWa] = useState<string | null>(null);
  const [waInput, setWaInput] = useState('');
  const me = account?.id ?? null;

  const load = useCallback(async () => {
    if (!me) return;
    setLoading(true);
    const [g, r, w] = await Promise.all([api.loadGalera(data.wishlist), api.myRequests(), api.myWhatsapp(me), loadTradeCards()]);
    setGalera(g); setRequests(r); setWa(w); setWaInput(w ?? '');
    setLoading(false);
  }, [me, loadTradeCards, data.wishlist]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const split = useMemo(() => (requests && me ? splitRequests(requests, me) : null), [requests, me]);
  const members = useMemo(() => (galera ? sortMembers(galera.members, galera.counts, me) : []), [galera, me]);
  const byId = useMemo(() => new Map(galera?.members.map((m) => [m.id, m]) ?? []), [galera]);
  const forMe = useMemo(() => (galera ? wishMatches(data.wishlist, galera.all, me) : []), [galera, data.wishlist, me]);
  const unlisted = useMemo(() => notListed(C.duplicates(data), tradeCards).filter((d) => d.card.verified), [data, tradeCards]);

  // Pedidos e galera mudam por outras pessoas: ao abrir a parte, busca de novo.
  function openSeg(next: Seg) {
    setSeg(next);
    if (next === 'pedidos') api.myRequests().then((r) => r && setRequests(r));
    if (next === 'galera') api.loadGalera(data.wishlist).then((g) => g && setGalera(g));
    if (next === 'minhas') loadTradeCards();
  }

  async function search() {
    if (q.trim().length < 2) return;
    setSearching(true); setFound(await api.whoHas(q)); setSearching(false);
  }

  async function changeStatus(id: number, s: Status) {
    setBusy(id);
    const err = await api.setStatus(id, s);
    setBusy(null);
    show(err ?? (s === 'aceita' ? 'Troca aceita! Combinem a entrega.' : s === 'recusada' ? 'Pedido recusado' : 'Pedido cancelado'));
    setRequests(await api.myRequests());
  }

  const header = (
    <DexHeader>
      <HeaderTitle>Trocas</HeaderTitle>
      <HeaderSub>{account ? `Troque com a galera${galera ? ` · ${members.length} ${members.length === 1 ? 'amigo' : 'amigos'}` : ''}` : 'Troque cartas com os amigos'}</HeaderSub>
    </DexHeader>
  );

  if (!account) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: bg }} contentContainerStyle={{ paddingBottom: 40 }}>
        {header}
        <View style={{ padding: 18, gap: 12 }}>
          <Box style={{ gap: 10 }}>
            <T size={17} weight="800">Troque cartas com a galera</T>
            {['Veja quem tem a carta que você procura', 'Mande pedidos oferecendo suas repetidas', 'Aceite ou recuse e combine pelo WhatsApp'].map((t) => (
              <Row key={t} style={{ gap: 8 }}><Ionicons name="checkmark-circle" size={18} color={FIXED.good} /><T size={14} style={{ flex: 1 }}>{t}</T></Row>
            ))}
            {supabaseConfigured
              ? <Button title="Entrar para trocar" icon="log-in-outline" onPress={() => { setGuest(false); router.push('/entrar'); }} />
              : <T size={13} muted>As trocas precisam do servidor da galera (Supabase). Ele ainda não foi configurado neste app.</T>}
          </Box>
          <Button kind="ghost" icon="heart-outline" title="Minha lista de desejos e repetidas" onPress={() => router.push('/desejos')} />
          <BotBanner />
        </View>
      </ScrollView>
    );
  }

  const waiting = split?.waiting ?? 0;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: bg }} contentContainerStyle={{ paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={loading && !!galera} onRefresh={load} />}>
      {header}
      <View style={{ padding: 18, gap: 10 }}>
        <Segmented options={[['galera', 'Galera'], ['pedidos', waiting ? `Pedidos · ${waiting}` : 'Pedidos'], ['minhas', `Minhas · ${tradeCards.length}`]]} value={seg} onChange={openSeg} />
        {loading && !galera && <ActivityIndicator style={{ marginTop: 20 }} />}
        {!loading && !galera && seg !== 'minhas' && <T muted>Não consegui falar com o servidor das trocas. Puxe para baixo para tentar de novo.</T>}

        {seg === 'galera' && galera && (
          <>
            <Row style={{ backgroundColor: sunk, borderRadius: 16, paddingHorizontal: 12 }}>
              <Ionicons name="search" size={18} color={muted} />
              <TextInput value={q} onChangeText={setQ} onSubmitEditing={search} returnKeyType="search" placeholder="Quem tem? Ex: Charizard" placeholderTextColor={muted}
                accessibilityLabel="Quem tem esta carta" style={{ flex: 1, minWidth: 0, fontSize: 15, color: text, paddingVertical: 12 }} />
              {q ? <Pressable accessibilityLabel="Limpar" onPress={() => { setQ(''); setFound(null); }}><Ionicons name="close-circle" size={18} color={muted} /></Pressable> : null}
              <Pressable accessibilityRole="button" accessibilityLabel="Procurar" onPress={search} style={{ paddingLeft: 8 }}><Ionicons name="arrow-forward-circle" size={30} color={q.trim().length >= 2 ? top : muted} /></Pressable>
            </Row>
            {searching && <ActivityIndicator />}
            {found && !searching && (
              <>
                <T size={13} muted weight="700">{found.length ? `${found.length} resultado(s) para “${q.trim()}”` : `Ninguém tem “${q.trim()}” para troca ainda.`}</T>
                {found.map((c) => (
                  <TradeRow key={c.id} card={c} owner={c.owner} onPress={() => (c.owner_id === me ? openSeg('minhas') : ask(c))}
                    right={c.owner_id === me ? <Tag text="SUA" color={muted} /> : undefined} />
                ))}
              </>
            )}

            {forMe.length > 0 && (
              <>
                <SectionTitle title="Da sua lista de desejos" right={`${forMe.length}`} />
                {forMe.map((c) => <TradeRow key={c.id} card={c} owner={byId.get(c.owner_id)} onPress={() => ask(c)} />)}
              </>
            )}

            <SectionTitle title="A galera" right={members.length ? undefined : ''} />
            {members.length === 0 && <T muted>Só você por aqui ainda. Chame os amigos: o app abre no navegador, no iPhone e no Android.</T>}
            <Button title="Convidar amigos" kind="ghost" icon="share-social" onPress={() => invite(account?.username, show)} />
            {members.map((m) => (
              <Pressable key={m.id} accessibilityRole="button" accessibilityLabel={`Perfil de ${m.display_name}`} onPress={() => profile(m)}>
                <Box style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: top + '22', alignItems: 'center', justifyContent: 'center' }}>
                    <T size={17} weight="800" style={{ color: top }}>{m.display_name.slice(0, 1).toUpperCase()}</T>
                  </View>
                  <View style={{ flex: 1 }}>
                    <T size={15} weight="800" numberOfLines={1}>{m.display_name}</T>
                    <T size={12.5} muted>@{m.username}</T>
                  </View>
                  <Tag text={`${galera.counts[m.id] ?? 0} ${(galera.counts[m.id] ?? 0) === 1 ? "carta" : "cartas"}`} color={muted} />
                </Box>
              </Pressable>
            ))}
          </>
        )}

        {seg === 'pedidos' && split && me && (
          <>
            <SectionTitle title="Recebidos" right={waiting ? `${waiting} esperando você` : undefined} />
            {split.received.length ? split.received.map((r) => <RequestItem key={r.id} r={r} me={me} busy={busy === r.id} onStatus={(s) => changeStatus(r.id, s)} />)
              : <T muted>Nenhum pedido ainda. Ponha cartas para troca para a galera pedir.</T>}
            <SectionTitle title="Enviados" />
            {split.sent.length ? split.sent.map((r) => <RequestItem key={r.id} r={r} me={me} busy={busy === r.id} onStatus={(s) => changeStatus(r.id, s)} />)
              : <T muted>Você ainda não pediu nenhuma troca. Procure uma carta na aba Galera.</T>}
          </>
        )}

        {seg === 'minhas' && (
          <>
            {tradeCards.length === 0 && <T muted>Você ainda não pôs cartas para troca. Abra uma carta do seu álbum e toque em “Pôr para troca”.</T>}
            {tradeCards.map((t) => (
              <TradeRow key={t.id} card={t} right={
                <Pressable accessibilityLabel={`Tirar ${t.name} das trocas`} onPress={() => confirm(`Tirar ${t.name} das trocas?`, 'A carta sai das trocas no app, no site e no bot. Pedidos dela também são apagados.', 'Tirar', () => removeTradeCard(t.id))}
                  style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: sunk, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="close" size={16} color={muted} />
                </Pressable>} />
            ))}
            {unlisted.length > 0 && (
              <>
                <SectionTitle title="Repetidas para pôr" right={`${unlisted.length}`} />
                {unlisted.slice(0, 8).map(({ card, extra }) => (
                  <Hint key={card.id} text={`${card.name} (${card.number}) · ×${extra} sobrando. Toque para pôr para troca.`}
                    onPress={() => router.push({ pathname: '/carta/[id]', params: { id: card.id } })} />
                ))}
              </>
            )}
            <SectionTitle title="Seu WhatsApp" />
            <Box style={{ gap: 8 }}>
              <T size={13} muted>Fica visível para a galera cadastrada. O botão “Combinar no WhatsApp” aparece quando uma troca com você é aceita.</T>
              <Row style={{ backgroundColor: sunk, borderRadius: 14, paddingHorizontal: 12 }}>
                <TextInput value={waInput} onChangeText={setWaInput} keyboardType="phone-pad" placeholder="11 99999-0000" placeholderTextColor={muted}
                  accessibilityLabel="Seu WhatsApp" style={{ flex: 1, minWidth: 0, fontSize: 15, color: text, paddingVertical: 11 }} />
              </Row>
              <Button kind="ghost" title={wa ? 'Atualizar número' : 'Salvar número'} disabled={(waInput.trim() || null) === (wa ?? null)} onPress={async () => {
                const err = await api.saveWhatsapp(account.id, waInput);
                show(err ?? 'WhatsApp salvo');
                if (!err) { const w = await api.myWhatsapp(account.id); setWa(w); setWaInput(w ?? ''); }
              }} />
            </Box>
          </>
        )}
        <View style={{ height: 6 }} />
        <Button kind="ghost" icon="heart-outline" title="Minha lista de desejos e repetidas" onPress={() => router.push('/desejos')} />
        <BotBanner />
      </View>
    </ScrollView>
  );
}
