// Perfil de um amigo: as cartas que ele pôs para troca. Toque numa carta para pedir.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { TradeRow } from '../../components/TradeBits';
import { DexHeader, HeaderSub, HeaderTitle, T, Tag } from '../../components/ui';
import { money } from '../../core/text';
import { Member, TradeCard } from '../../core/trades';
import { useStore } from '../../lib/store';
import * as api from '../../lib/trades';
import { usePalette } from '../../lib/theme';

export default function FriendProfile() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const { account, data } = useStore();
  const p = usePalette();
  const [member, setMember] = useState<Member | null | undefined>(undefined);
  const [cards, setCards] = useState<TradeCard[] | null>(null);

  useEffect(() => {
    (async () => {
      const m = await api.memberByUsername(username);
      setMember(m);
      if (m) setCards(await api.cardsOf(m.id));
    })();
  }, [username]);

  const mine = member && account?.id === member.id;
  const total = (cards ?? []).reduce((a, c) => a + (c.price_usd ?? 0) * c.quantity, 0);
  const wish = new Set(data.wishlist);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: p.bg }} contentContainerStyle={{ paddingBottom: 40 }}>
      <DexHeader lens={false} left={
        <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={() => (router.canGoBack() ? router.back() : router.replace('/trocas'))}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 2, padding: 6, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.18)' }}>
          <Ionicons name="chevron-back" size={20} color="#fff" /><T size={14} weight="800" style={{ color: '#fff' }}>Trocas</T>
        </Pressable>}>
        <HeaderTitle>{member?.display_name ?? (member === null ? 'Não encontrado' : '…')}</HeaderTitle>
        <HeaderSub>{member ? `@${member.username}${cards ? ` · ${cards.length} ${cards.length === 1 ? "carta" : "cartas"} · ~${money.usd(total)}` : ''}` : ''}</HeaderSub>
      </DexHeader>
      <View style={{ padding: 18, gap: 10 }}>
        {member === undefined || (member && !cards) ? <ActivityIndicator /> : null}
        {member === null && <T muted>Não achei ninguém com o usuário @{username}.</T>}
        {mine && <T muted>Este é o seu perfil. Para mudar suas cartas, use Trocas › Minhas.</T>}
        {cards?.length === 0 && <T muted>{member?.display_name} ainda não pôs cartas para troca.</T>}
        {cards?.map((c) => (
          <TradeRow key={c.id} card={c} onPress={mine ? undefined : () => router.push({ pathname: '/pedir/[id]', params: { id: String(c.id) } })}
            right={wish.has(c.card_id) ? <Tag text="QUERO" color="#E0A526" /> : undefined} />
        ))}
        {!!cards?.length && !mine && <T size={13} muted>Toque numa carta para pedir a troca.</T>}
      </View>
    </ScrollView>
  );
}
