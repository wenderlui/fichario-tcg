// Lista de desejos e repetidas. As trocas com a galera ficam na aba Trocas.
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, Share, Text, View } from 'react-native';
import { CardArt } from '../components/CardArt';
import { BackButton, Button, DexHeader, HeaderSub, HeaderTitle, Segmented, T, useTheme } from '../components/ui';
import * as C from '../core/collection';
import { Card } from '../core/models';
import { headlineUSD } from '../core/pricing';
import { money } from '../core/text';
import { useStore } from '../lib/store';
import { PrecisaConta } from '../components/PrecisaConta';

type Seg = 'want' | 'dup';

function WishesConteudo() {
  const { data, change, show } = useStore();
  const { bg, surface, line, muted } = useTheme();
  const [seg, setSeg] = useState<Seg>('want');

  const want = C.wishlistCards(data);
  const dups = C.duplicates(data);
  const text = C.shareText(data);

  async function share() {
    try { await Share.share({ message: text }); }
    catch { await Clipboard.setStringAsync(text); show('Lista copiada. É só colar no WhatsApp'); }
  }

  const row = (c: Card, right: string, onRemove?: () => void) => (
    <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 16, backgroundColor: surface, borderWidth: 1, borderColor: line }}>
      <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/carta/[id]', params: { id: c.id } })} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <CardArt card={c} width={44} />
        <View style={{ flex: 1 }}>
          <T size={14.5} weight="800">{c.name}</T>
          <Text style={{ color: muted, fontSize: 12.5, fontWeight: '600' }}>{C.setById(data, c.setId)?.code ?? ''} {c.number}</Text>
        </View>
        <T size={14} weight="800">{right}</T>
      </Pressable>
      {onRemove && (
        <Pressable accessibilityLabel={`Remover ${c.name}`} onPress={onRemove} style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: line, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="close" size={16} color={muted} />
        </Pressable>
      )}
    </View>
  );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: bg }} contentContainerStyle={{ paddingBottom: 40 }}>
      <DexHeader lens={false} left={<BackButton label="Voltar" />} right={
        <Pressable accessibilityRole="button" accessibilityLabel="Compartilhar lista" onPress={share} style={{ padding: 9, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.18)' }}>
          <Ionicons name="share-outline" size={20} color="#fff" />
        </Pressable>}>
        <HeaderTitle>Desejos e repetidas</HeaderTitle>
        <HeaderSub>O que você quer e o que tem sobrando</HeaderSub>
      </DexHeader>
      <View style={{ padding: 18, gap: 10 }}>
        <Segmented options={[['want', `Quero · ${want.length}`], ['dup', `Repetidas · ${dups.reduce((a, d) => a + d.extra, 0)}`]]} value={seg} onChange={setSeg} />
        {seg === 'want' && (want.length ? (
          <>
            {want.map((c) => row(c, headlineUSD(c) != null ? money.usd(headlineUSD(c)!) : '—', () => change('Removida da lista de desejos', (d) => C.toggleWish(d, c, null))))}
            <T size={13} muted>Total da lista: {money.usd(want.reduce((a, c) => a + (headlineUSD(c) ?? 0), 0))}.</T>
          </>
        ) : <T muted>Nenhuma carta na lista. Abra uma carta que falta e toque em “Quero esta”.</T>)}
        {seg === 'dup' && (dups.length ? (
          <>
            {dups.map(({ card, extra }) => row(card, `×${extra}`, () => change(`Uma ${card.name} a menos`, (d) => C.removeOneDuplicate(d, card.id))))}
            <T size={13} muted>O × tira uma repetida. Para trocar, abra a carta e toque em “Pôr para troca”.</T>
          </>
        ) : <T muted>Você não tem repetidas.</T>)}
        {seg === 'dup' && dups.length > 0 && (
          <Button kind="ghost" icon="swap-horizontal" title="Trocar repetidas com a galera" onPress={() => router.navigate('/trocas')} />
        )}
        <Button kind="ghost" icon="share-outline" title="Mandar minha lista a um amigo" onPress={share} style={{ marginTop: 6 }} />
      </View>
    </ScrollView>
  );
}

/** Sem conta só dá para consultar cartas: esta tela salva no álbum, então pede para entrar. */
export default function Wishes() {
  const { consulta } = useStore();
  return consulta ? <PrecisaConta titulo="Desejos e repetidas" texto="A lista de desejos e as repetidas ficam na sua conta." voltar /> : <WishesConteudo />;
}
