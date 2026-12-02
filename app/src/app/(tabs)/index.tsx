// Tela de início: montada com os blocos que o usuário escolheu (ou que a IA arrumou).
import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { CardArt } from '../../components/CardArt';
import { confirm } from '../../components/confirm';
import { SetLogo } from '../../components/SetLogo';
import { Button, Card, DexHeader, HeaderSub, HeaderTitle, Hint, HPBar, LCD, LcdText, Row, SectionTitle, SyncPill, T, Tag, useTheme } from '../../components/ui';
import * as C from '../../core/collection';
import { Card as TCard, collectible, HomeBlock, RARITY_NAME } from '../../core/models';
import { describeFilter, matches } from '../../core/personalization';
import { headlineUSD } from '../../core/pricing';
import { money } from '../../core/text';
import { useStore } from '../../lib/store';
import { FIXED } from '../../lib/theme';


const openCard = (c: TCard) => router.push({ pathname: '/carta/[id]', params: { id: c.id } });

function MiniCard({ card }: { card: TCard }) {
  const { data } = useStore();
  const { surface, line, muted } = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={() => openCard(card)}
      style={{ width: 220, flexDirection: 'row', gap: 10, alignItems: 'center', padding: 10, borderRadius: 18, backgroundColor: surface, borderWidth: 1, borderColor: line }}>
      <CardArt card={card} width={44} />
      <View style={{ flex: 1 }}>
        <T size={14} weight="800" numberOfLines={1}>{card.name}</T>
        <Text style={{ color: muted, fontSize: 12, fontWeight: '600' }}>{C.setById(data, card.setId)?.code ?? ''} {card.number}</Text>
        <T size={12.5} weight="700">{headlineUSD(card) != null ? money.usd(headlineUSD(card)!) : 'Sem preço'}</T>
      </View>
    </Pressable>
  );
}

function Strip({ cards, empty }: { cards: TCard[]; empty: string }) {
  if (!cards.length) return <Hint text={empty} />;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18 }} contentContainerStyle={{ paddingHorizontal: 18, gap: 10 }}>
      {cards.map((c) => <MiniCard key={c.id} card={c} />)}
    </ScrollView>
  );
}

function ValueLCD() {
  const { data } = useStore();
  const t = C.totals(data);
  return (
    <LCD style={{ marginTop: 14 }}>
      <Row style={{ justifyContent: 'space-between' }}><LcdText size={12} dim>VALOR DA COLEÇÃO</LcdText>{t.estimate && <LcdText size={12} dim>≈ ESTIMADO</LcdText>}</Row>
      <LcdText size={34}>{money.usd(t.valueUSD)}</LcdText>
      {data.settings.showBRL && <LcdText size={14} dim>≈ {money.brl(t.valueUSD * data.settings.usdToBRL)}</LcdText>}
      <View style={{ height: 1, backgroundColor: FIXED.lcdDim, marginVertical: 4 }} />
      <Row style={{ justifyContent: 'space-between' }}>
        {[[t.copies, 'CARTAS'], [t.unique, 'DIFERENTES'], [data.wishlist.length, 'DESEJOS']].map(([v, l]) => (
          <View key={l as string} style={{ flex: 1 }}><LcdText size={22}>{v}</LcdText><LcdText size={11} dim>{l}</LcdText></View>
        ))}
      </Row>
    </LCD>
  );
}

function Collections() {
  const { data, change, pool } = useStore();
  const { top, deep, surface, line, muted } = useTheme();
  const [editing, setEditing] = useState(false);
  const sets = data.followedSets.map((id) => C.setById(data, id)).filter((s): s is NonNullable<typeof s> => !!s);
  const cards = pool();
  return (
    <View>
      <SectionTitle title="Minhas coleções" right={sets.length || data.smart.length ? (
        <Pressable accessibilityRole="button" onPress={() => setEditing(!editing)} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 99, backgroundColor: editing ? '#16171C' : line }}>
          <Text style={{ fontWeight: '800', fontSize: 13, color: editing ? '#fff' : undefined }}>{editing ? 'Concluir' : 'Editar'}</Text>
        </Pressable>) : undefined} />
      <View style={{ gap: 10 }}>
        {sets.map((s) => {
          const have = C.ownedInSet(data, s.id), total = collectible(s);
          return (
            <Row key={s.id}>
              {editing && (
                <Pressable accessibilityLabel={`Remover ${s.name}`} onPress={() => confirm(`Remover ${s.name}?`, 'A coleção sai do fichário junto com as cartas e desejos dela. Dá para desfazer logo depois.', 'Remover',
                  () => change('Coleção removida', (d) => C.unfollow(d, s.id)))}
                  style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: FIXED.bad, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="remove" size={20} color="#fff" />
                </Pressable>
              )}
              <Pressable accessibilityRole="button" disabled={editing} onPress={() => router.push({ pathname: '/colecao/[id]', params: { id: s.id } })}
                style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 20, backgroundColor: surface, borderWidth: 1, borderColor: line }}>
                {s.custom ? (
                  <View style={{ width: 64, height: 40, borderRadius: 12, backgroundColor: '#4A5160', alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: '#fff', fontWeight: '800' }} numberOfLines={1}>{s.code ?? s.name.slice(0, 4).toUpperCase()}</Text>
                  </View>
                ) : <SetLogo set={s} width={64} height={40} />}
                <View style={{ flex: 1, gap: 3 }}>
                  <Row style={{ gap: 6 }}><T size={15} weight="800" numberOfLines={1}>{s.name}</T>{s.custom && <Tag text="não verificada" color={FIXED.gold} />}</Row>
                  <Text style={{ color: muted, fontSize: 12.5, fontWeight: '600' }}>
                    {s.custom ? `Criada por você · ${have} carta${have === 1 ? '' : 's'}` : `${s.year ? s.year + ' · ' : ''}${have} de ${total ?? '?'} cartas`}
                  </Text>
                  {!s.custom && total ? <HPBar progress={have / total} /> : null}
                </View>
                {!s.custom && total ? <T size={20} weight="800">{Math.round((have / total) * 100)}%</T> : null}
              </Pressable>
            </Row>
          );
        })}
        {data.smart.map((a) => {
          const all = cards.filter((c) => matches(a.filter, c, data));
          const have = all.filter((c) => data.owned[c.id]).length;
          return (
            <Row key={a.name}>
              {editing && (
                <Pressable accessibilityLabel={`Apagar ${a.name}`} onPress={() => confirm(`Apagar o álbum ${a.name}?`, 'Só o álbum some. As cartas continuam na sua coleção.', 'Apagar',
                  () => change('Álbum apagado', (d) => ({ ...C.clone(d), smart: d.smart.filter((x) => x.name !== a.name) })))}
                  style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: FIXED.bad, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="remove" size={20} color="#fff" />
                </Pressable>
              )}
              <Pressable accessibilityRole="button" disabled={editing} onPress={() => router.push({ pathname: '/album/[name]', params: { name: a.name } })}
                style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 20, backgroundColor: surface, borderWidth: 1, borderColor: line }}>
                <View style={{ width: 58, height: 58, borderRadius: 16, backgroundColor: deep, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="sparkles" size={26} color="#fff" />
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <Row style={{ gap: 6 }}><T size={15} weight="800">{a.name}</T><Tag text="inteligente" color={top} /></Row>
                  <Text numberOfLines={2} style={{ color: muted, fontSize: 12.5, fontWeight: '600' }}>{describeFilter(a.filter, (id) => C.setById(data, id)?.name)}</Text>
                </View>
                <View style={{ alignItems: 'center' }}><T size={20} weight="800">{have}</T><Text style={{ color: muted, fontSize: 11, fontWeight: '700' }}>de {all.length}</Text></View>
              </Pressable>
            </Row>
          );
        })}
        {!sets.length && !data.smart.length && <Hint text="Seu fichário está vazio. Adicione uma coleção ou escaneie uma carta com a Pokébola." />}
        <Pressable accessibilityRole="button" onPress={() => router.push('/adicionar-colecao')}
          style={{ padding: 14, borderRadius: 20, borderWidth: 2, borderStyle: 'dashed', borderColor: line, alignItems: 'center' }}>
          <Text style={{ color: muted, fontWeight: '800' }}>+ Adicionar coleção</Text>
        </Pressable>
      </View>
    </View>
  );
}

function AlbumConteudo() {
  const { data, change } = useStore();
  const { top, bg } = useTheme();
  const home = data.layout.home;
  const ask = () => router.push('/personalizar');

  const block = (b: HomeBlock) => {
    switch (b) {
      case 'value': return <ValueLCD />;
      case 'alerts': {
        const movers = [...Object.keys(data.owned).map((id) => C.cardById(data, id)!), ...C.wishlistCards(data)]
          .filter((c) => c && headlineUSD(c) != null).sort((a, b) => (headlineUSD(b) ?? 0) - (headlineUSD(a) ?? 0)).slice(0, 6);
        return movers.length ? <View><SectionTitle title="Valem mais" right={data.settings.priceAlerts ? 'alertas ligados' : undefined} /><Strip cards={movers} empty="" /></View> : null;
      }
      case 'collections': return <Collections />;
      case 'wish': {
        const w = C.wishlistCards(data);
        return <View><SectionTitle title="Lista de desejos" right={
          <Pressable accessibilityRole="link" accessibilityLabel="Ver lista de desejos" onPress={() => router.push('/desejos')}>
            <T size={13} muted weight="700">{money.usd(w.reduce((a, c) => a + (headlineUSD(c) ?? 0), 0))} ›</T>
          </Pressable>} />
          <Strip cards={w} empty="Nenhuma carta na lista ainda. Abra uma carta que falta e toque em “Quero esta”." /></View>;
      }
      case 'recent':
        return <View><SectionTitle title="Últimas adicionadas" /><Strip cards={data.recent.map((id) => C.cardById(data, id)).filter((c): c is TCard => !!c && !!data.owned[c.id]).slice(0, 8)}
          empty="As cartas que você escanear ou adicionar aparecem aqui." /></View>;
      case 'goal': {
        const g = data.goal, s = g && C.setById(data, g.set);
        if (!g || !s) return <View><SectionTitle title="Meta" /><Hint text="Peça à IA: “Quero completar a 151 até dezembro”" onPress={ask} /></View>;
        const have = C.ownedInSet(data, s.id), total = collectible(s) ?? Math.max(have, 1);
        return (
          <View><SectionTitle title="Meta" right={g.deadline ? `até ${g.deadline}` : undefined} />
            <Card style={{ gap: 8 }}>
              <Row style={{ justifyContent: 'space-between' }}><T weight="800">Completar {s.name}</T><T weight="700">{have}/{total}</T></Row>
              <HPBar progress={have / total} height={12} />
              <T size={12.5} muted weight="700">Faltam {Math.max(0, total - have)} cartas</T>
            </Card></View>
        );
      }
      case 'favorite': {
        const c = data.favorite ? C.cardById(data, data.favorite) : null;
        if (!c) return <View><SectionTitle title="Carta em destaque" /><Hint text="Peça à IA: “Coloque minha carta mais valiosa em destaque”" onPress={ask} /></View>;
        return (
          <View><SectionTitle title="Carta em destaque" />
            <Pressable accessibilityRole="button" onPress={() => openCard(c)}>
              <Card style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
                <CardArt card={c} width={118} large />
                <View style={{ flex: 1, gap: 6 }}>
                  <T size={11} muted weight="800">{C.setById(data, c.setId)?.code} {c.number} · {RARITY_NAME[c.rarity]}</T>
                  <T size={24} weight="800">{c.name}</T>
                  <T size={20} weight="700">{headlineUSD(c) != null ? money.usd(headlineUSD(c)!) : 'Sem preço'}</T>
                  <T size={12.5} muted weight="700">{data.owned[c.id] ? 'Na sua coleção' : 'Você ainda não tem'}</T>
                </View>
              </Card>
            </Pressable></View>
        );
      }
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: bg }} contentContainerStyle={{ paddingBottom: 40 }}>
      <DexHeader right={<SyncPill />}>
        <HeaderTitle>Olá, {data.profile.trainerName || 'Treinador(a)'}</HeaderTitle>
        <HeaderSub>Seu fichário de cartas Pokémon</HeaderSub>
        <Pressable accessibilityRole="button" onPress={ask}
          style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fff', paddingHorizontal: 13, paddingVertical: 8, borderRadius: 99, marginTop: 4 }}>
          <Ionicons name="sparkles" size={16} color={top} /><Text style={{ color: top, fontWeight: '800' }}>Personalizar com IA</Text>
        </Pressable>
        {home[0] === 'value' && <ValueLCD />}
      </DexHeader>
      <View style={{ paddingHorizontal: 18 }}>
        {home.map((b, i) => (i === 0 && b === 'value' ? null : <View key={b}>{block(b)}</View>))}
        {!home.includes('collections') && (
          <View><SectionTitle title="Minhas coleções" />
            <Hint text="As coleções estão escondidas da tela de início. Toque para mostrar de novo."
              onPress={() => change('Personalização aplicada', (d) => ({ ...C.clone(d), layout: { ...d.layout, home: [...d.layout.home, 'collections'] } }))} /></View>
        )}
        {!home.length && <Button kind="ghost" title="Escolher o que aparece aqui" onPress={ask} style={{ marginTop: 16 }} />}
      </View>
    </ScrollView>
  );
}

/** Sem conta só dá para consultar cartas: o álbum leva para a consulta de preços. */
export default function Album() {
  const { consulta } = useStore();
  // Sem conta, a versão enxuta começa pela consulta de preços.
  if (consulta) return <Redirect href="/precos" />;
  return <AlbumConteudo />;
}
