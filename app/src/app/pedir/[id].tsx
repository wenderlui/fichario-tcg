// Pedir uma troca: a carta que eu quero, a minha que ofereço (opcional) e uma mensagem.
// O bot do WhatsApp avisa o grupo quando o pedido chega.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TradeThumb } from '../../components/TradeBits';
import { Button, Row, T, useTheme } from '../../components/ui';
import { money } from '../../core/text';
import { balance, Member, TradeCard } from '../../core/trades';
import { useStore } from '../../lib/store';
import * as api from '../../lib/trades';

export default function AskTrade() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { account, tradeCards, loadTradeCards, show } = useStore();
  const { bg, surface, sunk, line, text, muted, top } = useTheme();
  const insets = useSafeAreaInsets();
  const [wanted, setWanted] = useState<(TradeCard & { owner: Member | null }) | null | undefined>(undefined);
  const [offered, setOffered] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/trocas'));

  useEffect(() => { api.tradeCard(Number(id)).then(setWanted); loadTradeCards(); }, [id, loadTradeCards]);

  if (!account) {
    return (
      <View style={{ flex: 1, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 }}>
        <T muted>Entre na sua conta para pedir trocas.</T>
        <Button kind="ghost" title="Fechar" onPress={close} />
      </View>
    );
  }
  const offer = tradeCards.find((c) => c.id === offered) ?? null;
  const diff = wanted ? balance({ wanted, offered: offer }) : null;

  async function send() {
    if (!wanted || !account) return;
    setSending(true);
    const err = await api.sendRequest(account.id, wanted, offered, message);
    setSending(false);
    show(err ?? `Pedido enviado para ${wanted.owner?.display_name ?? 'a pessoa'}. O bot avisa no grupo.`);
    if (!err) close();
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: bg }}>
      <ScrollView contentContainerStyle={{ padding: 18, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 30, gap: 16 }} keyboardShouldPersistTaps="handled">
        <Row style={{ justifyContent: 'space-between' }}>
          <T size={11} muted weight="800">PEDIR TROCA</T>
          <Pressable accessibilityRole="button" accessibilityLabel="Fechar" onPress={close}><Ionicons name="close-circle" size={30} color={muted} /></Pressable>
        </Row>
        {wanted === undefined && <ActivityIndicator />}
        {wanted === null && <T muted>Essa carta não está mais para troca.</T>}
        {wanted && (
          <>
            <Row style={{ gap: 14, alignItems: 'flex-end' }}>
              <TradeThumb card={wanted} width={110} />
              <View style={{ flex: 1, gap: 4 }}>
                <T size={22} weight="800">{wanted.name}</T>
                <T size={13} muted weight="700">{[wanted.set_name, wanted.number && `#${wanted.number}`, wanted.condition].filter(Boolean).join(' · ')}</T>
                <T size={13} muted weight="700">com {wanted.owner?.display_name ?? '—'}</T>
                <T size={20} weight="800">{wanted.price_usd != null ? money.usd(wanted.price_usd) : 'Sem preço'}</T>
              </View>
            </Row>
            {wanted.owner_id === account.id ? <T muted>Essa carta é sua.</T> : (
              <>
                <T size={11} muted weight="800">OFERECER UMA CARTA SUA (OPCIONAL)</T>
                {tradeCards.length === 0 ? (
                  <T size={13} muted>Você ainda não pôs cartas para troca. Dá para mandar só a mensagem.</T>
                ) : (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                    {tradeCards.map((c) => {
                      const on = offered === c.id;
                      return (
                        <Pressable key={c.id} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`Oferecer ${c.name}`}
                          onPress={() => setOffered(on ? null : c.id)}
                          style={{ padding: 6, borderRadius: 12, borderWidth: 2, borderColor: on ? top : line, backgroundColor: surface, alignItems: 'center', gap: 4, width: 88 }}>
                          <TradeThumb card={c} width={72} />
                          <T size={11} weight="700" numberOfLines={1}>{c.name}</T>
                          <T size={11} muted weight="700">{c.price_usd != null ? money.usd(c.price_usd) : '—'}</T>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                )}
                {offer && diff != null && (
                  <T size={13} weight="700" muted>{Math.abs(diff) < 1 ? 'Troca equilibrada.' : diff > 0 ? `Você oferece ~${money.usd(diff)} a mais.` : `Você oferece ~${money.usd(-diff)} a menos.`}</T>
                )}
                <T size={11} muted weight="800">MENSAGEM</T>
                <TextInput value={message} onChangeText={setMessage} multiline maxLength={400} placeholder="Ex: topa essa + uma comum?" placeholderTextColor={muted}
                  accessibilityLabel="Mensagem do pedido" style={{ minHeight: 80, backgroundColor: sunk, borderRadius: 14, padding: 12, fontSize: 15, color: text, textAlignVertical: 'top' }} />
                <Button title="Enviar pedido" icon="paper-plane" busy={sending} onPress={send} />
                <T size={12} muted>A pessoa vê o pedido no app e no site, e o bot avisa no grupo do WhatsApp.</T>
              </>
            )}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
