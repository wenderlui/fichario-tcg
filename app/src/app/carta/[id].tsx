// Abrir uma carta: editar estado, variante, graduação, idioma e quantidade; remover;
// pôr na lista de desejos ou para troca; ver preços e onde comprar.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CardArt } from '../../components/CardArt';
import { confirm } from '../../components/confirm';
import { Button, Card as Box, Chip, Energy, Row, T, Tag, Voltar, useTheme } from '../../components/ui';
import * as C from '../../core/collection';
import {
  Card, CardSet, CONDITION_NAME, CONDITIONS, isFoil, LANG_NAME, LANGS, OwnedCard, RARITY_NAME, TYPE_NAME, Variant, VARIANT_NAME,
} from '../../core/models';
import { Grade, GRADES, gradeName, isGrade } from '../../core/grades';
import { conditionTable, EUR_USD, explainValue, gradeTable, soldLink, storeLinks, valueOf } from '../../core/pricing';
import { money } from '../../core/text';
import { useStore } from '../../lib/store';
import { FIXED } from '../../lib/theme';

function Options<K extends string>({ title, keys, names, value, onChange, caption }: {
  title: string; keys: readonly K[]; names: Record<K, string>; value: K; onChange: (k: K) => void; caption?: string;
}) {
  return (
    <View style={{ gap: 7 }}>
      <T size={11} muted weight="800">{title.toUpperCase()}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {keys.map((k) => <Chip key={k} label={names[k]} on={value === k} onPress={() => onChange(k)} />)}
      </View>
      {caption ? <T size={12} muted>{caption}</T> : null}
    </View>
  );
}

export default function CardSheet() {
  const { id, nota } = useLocalSearchParams<{ id: string; nota?: string }>();
  const store = useStore();
  const { data, change, lookupCard, fetchCard, account, putForTrade, show, consulta, setGuest, priceKey, loadGraded } = store;
  const { bg, line, muted } = useTheme();
  const insets = useSafeAreaInsets();
  const initial = lookupCard(id);
  const [card, setCard] = useState<Card | null>(initial?.card ?? null);
  const [set, setSet] = useState<CardSet | null>(initial?.set ?? null);
  const [loading, setLoading] = useState(!initial || initial.card.partial);
  const owned = data.owned[id];
  // Nota que veio da foto ou da busca ("charizard ex 199 pristine 10").
  const pedida: Grade | null = nota && nota !== 'none' && isGrade(nota) ? nota : null;
  const [gradedMsg, setGradedMsg] = useState<string | null>(null);
  const [draft, setDraft] = useState<OwnedCard>(owned ? { ...owned, grade: pedida ?? owned.grade } : {
    quantity: 1, condition: data.settings.defaultCondition, variant: initial && isFoil(initial.card.rarity) ? 'holo' : 'normal', grade: pedida ?? 'none', lang: data.settings.defaultLang,
  });
  const [trading, setTrading] = useState(false);

  useEffect(() => {
    if (!loading) return;
    fetchCard(id).then((r) => {
      if (r) {
        setCard(r.card); setSet(r.set);
        if (!owned) setDraft((d) => ({ ...d, variant: isFoil(r.card.rarity) ? 'holo' : 'normal' }));
      }
      setLoading(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Preço real das graduadas: precisa da chave de preços do usuário; sem ela a tabela mostra o que dá.
  useEffect(() => {
    if (loading || !card) return;
    let alive = true;
    loadGraded(card).then((graded) => {
      if (alive && graded) { setGradedMsg(null); setCard((c) => (c?.prices ? { ...c, prices: { ...c.prices, graded } } : c)); }
    }).catch((e) => { if (alive) setGradedMsg(e instanceof Error ? e.message : 'Os preços graduados não responderam agora.'); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, loading, priceKey]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  if (!card) {
    return (
      <View style={{ flex: 1, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 }}>
        {loading ? <ActivityIndicator /> : <T muted>Não consegui carregar esta carta. Confira a internet.</T>}
        <Button kind="ghost" title="Fechar" onPress={close} />
      </View>
    );
  }
  const value = valueOf(card, draft);
  const semPrecoDaNota = draft.grade !== 'none' && !card.prices?.graded?.by[draft.grade];
  const notas: Grade[] = ['none', ...(draft.grade === 'none' || GRADES.includes(draft.grade) ? [] : [draft.grade]), ...GRADES];
  const set2 = set ?? C.setById(data, card.setId);
  const wished = data.wishlist.includes(card.id);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: bg }} contentContainerStyle={{ padding: 18, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 40, gap: 18 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T size={11} muted weight="800">{owned ? 'EDITAR CARTA' : 'NOVA CARTA'}</T>
        <Voltar onPress={close} />
      </Row>
      <Row style={{ alignItems: 'flex-end', gap: 16 }}>
        <CardArt card={card} width={130} large />
        <View style={{ flex: 1, gap: 6 }}>
          <T size={25} weight="800">{card.name}</T>
          <T size={13} muted weight="700">{set2?.code ?? set2?.name ?? card.setId} {card.number}{card.partial ? '' : ` · ${RARITY_NAME[card.rarity]}`}</T>
          {set2 && <T size={13} muted weight="600">{set2.name}</T>}
          <Row style={{ gap: 6 }}><Energy type={card.type} /><T size={13} weight="700">{TYPE_NAME[card.type]}</T></Row>
          {!card.verified && <Tag text="não verificada" color={FIXED.gold} />}
          {loading ? <ActivityIndicator style={{ alignSelf: 'flex-start' }} /> : value ? (
            <>
              <T size={22} weight="800">{money.usd(value.unitUSD)}</T>
              {data.settings.showBRL && <T size={13} muted weight="700">≈ {money.brl(value.unitUSD * data.settings.usdToBRL)}</T>}
              <T size={12} muted>{draft.grade !== 'none' && !semPrecoDaNota ? `cada, ${gradeName(draft.grade)}, preço de vendas` : draft.grade !== 'none' && !gradeTable(card, draft.grade).find((r) => r.grade === draft.grade)?.usd ? `sem graduação (${gradeName(draft.grade)} ainda sem preço)` : value.estimate ? 'cada, estimado para este estado' : 'cada, preço de mercado'}</T>
            </>
          ) : <T size={16} muted weight="700">Sem preço ainda</T>}
        </View>
      </Row>

      {consulta ? (
        <Box style={{ gap: 10 }}>
          <T size={15} weight="700">Quer guardar esta carta?</T>
          <T size={13} muted>Com uma conta você põe a carta no seu álbum, na lista de desejos ou para troca com a galera.</T>
          <Button icon="log-in-outline" title="Entrar para salvar" onPress={() => { setGuest(false); router.push('/entrar'); }} />
        </Box>
      ) : (
        <>
      <Options title="Estado" keys={CONDITIONS} names={Object.fromEntries(CONDITIONS.map((c) => [c, c])) as any} value={draft.condition}
        onChange={(condition) => setDraft({ ...draft, condition })} caption={CONDITION_NAME[draft.condition]} />
      <Options title="Variante" keys={['normal', 'holo', 'reverse', 'first'] as Variant[]} names={VARIANT_NAME} value={draft.variant} onChange={(variant) => setDraft({ ...draft, variant })} />
      <Options title="Graduação" keys={notas} names={Object.fromEntries(notas.map((g) => [g, gradeName(g)]))} value={draft.grade} onChange={(grade) => setDraft({ ...draft, grade })} />
      <Options title="Idioma" keys={LANGS} names={LANG_NAME} value={draft.lang} onChange={(lang) => setDraft({ ...draft, lang })}
        caption="Fica salvo na sua carta. Não muda o valor: a fonte só tem preço das cartas em inglês." />
      {value && (
        <Box style={{ gap: 4 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T size={11} muted weight="800">VALOR COM ESTAS OPÇÕES</T>
            <T size={16} weight="800">{money.usd(value.unitUSD)}</T>
          </Row>
          {explainValue(card, draft).map((linha) => <T key={linha} size={12.5} muted>• {linha}</T>)}
        </Box>
      )}
      <Row style={{ justifyContent: 'space-between' }}>
        <View><T size={11} muted weight="800">QUANTIDADE</T><T size={12} muted>{draft.quantity > 1 ? `${draft.quantity - 1} vai para Repetidas` : 'Sem repetidas'}</T></View>
        <Row style={{ backgroundColor: line, borderRadius: 14 }}>
          <Pressable accessibilityLabel="Menos" onPress={() => setDraft({ ...draft, quantity: Math.max(1, draft.quantity - 1) })} style={{ width: 44, height: 40, alignItems: 'center', justifyContent: 'center' }}><T size={20} weight="800">−</T></Pressable>
          <T size={16} weight="800">{draft.quantity}</T>
          <Pressable accessibilityLabel="Mais" onPress={() => setDraft({ ...draft, quantity: Math.min(999, draft.quantity + 1) })} style={{ width: 44, height: 40, alignItems: 'center', justifyContent: 'center' }}><T size={20} weight="800">+</T></Pressable>
        </Row>
      </Row>

      <View style={{ gap: 8 }}>
        <Button disabled={loading} title={owned ? 'Salvar alterações' : 'Adicionar ao álbum'} onPress={() => {
          if (owned) change('Alterações salvas', (d) => C.updateCard(d, card.id, draft));
          else change(`${card.name} entrou no álbum`, (d) => C.addCard(d, card, set2, draft));
          close();
        }} />
        {owned ? (
          <Button kind="danger" icon="trash" title="Remover do álbum" onPress={() => confirm(`Remover ${card.name}?`,
            `Sai do álbum com ${owned.quantity > 1 ? `as ${owned.quantity} cópias` : 'a cópia'} que você tem. Dá para desfazer logo depois.`, 'Remover',
            () => { change(`${card.name} removida do álbum`, (d) => C.removeCard(d, card.id)); close(); })} />
        ) : (
          <Button kind="ghost" icon={wished ? 'heart-dislike' : 'heart'} title={wished ? 'Tirar da lista de desejos' : 'Quero esta (lista de desejos)'}
            onPress={() => change(wished ? 'Removida da lista de desejos' : 'Adicionada à lista de desejos', (d) => C.toggleWish(d, card, set2))} />
        )}
        {owned && account && card.verified && (
          <Button kind="ghost" icon="swap-horizontal" busy={trading} title="Pôr para troca" onPress={async () => {
            setTrading(true); const err = await putForTrade(card, set2, draft); setTrading(false);
            show(err ?? 'Carta para troca. A galera já pode pedir pelo app e ver pelo bot.');
          }} />
        )}
      </View>
        </>
      )}

      {card.prices && (
        <View style={{ gap: 10 }}>
          <T size={11} muted weight="800">PREÇOS</T>
          <Box>
            {conditionTable(card).map((r) => {
              // Destaca a linha que corresponde ao que está escolhido acima
              const escolhida = draft.grade === 'none' && r.label.startsWith(draft.condition + ' ');
              return (
                <Row key={r.label} style={{ justifyContent: 'space-between', paddingVertical: 7, paddingHorizontal: 6, borderRadius: 8, borderBottomWidth: 1, borderBottomColor: line, backgroundColor: escolhida ? FIXED.gold + '33' : 'transparent' }}>
                  <T size={14} weight={escolhida ? '800' : '600'}>{r.label}</T><T size={14} weight="800">{money.usd(r.usd)}</T>
                </Row>
              );
            })}
            {card.prices.eur != null && (
              <Row style={{ justifyContent: 'space-between', paddingVertical: 7, paddingHorizontal: 6 }}>
                <T size={14}>Cardmarket (Europa)</T>
                <View style={{ alignItems: 'flex-end' }}>
                  <T size={14} weight="800">≈ {money.usd(card.prices.eur * EUR_USD)}</T>
                  <T size={11} muted>{money.eur(card.prices.eur)}</T>
                </View>
              </Row>
            )}
            <T size={12} muted style={{ marginTop: 6 }}>Fonte: TCGplayer e Cardmarket pela TCGdex{card.prices.updatedAt ? `, atualizado em ${card.prices.updatedAt.slice(0, 10)}` : ''}. LP e MP são estimativas sobre o preço NM.</T>
          </Box>
          <T size={11} muted weight="800">CARTA GRADUADA</T>
          <Box>
            {gradeTable(card, draft.grade).map((r) => {
              const escolhida = r.grade === draft.grade;
              return (
                <Pressable key={r.grade} accessibilityRole="link" accessibilityLabel={`${r.label}: ver vendas no eBay`} onPress={() => WebBrowser.openBrowserAsync(soldLink(card, r.grade, set2?.official))}
                  style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, paddingHorizontal: 6, borderRadius: 8, borderBottomWidth: 1, borderBottomColor: line, backgroundColor: escolhida ? FIXED.gold + '33' : 'transparent' }}>
                  <T size={14} weight={escolhida ? '800' : '600'}>{r.label}</T>
                  <View style={{ alignItems: 'flex-end' }}>
                    {r.usd != null ? <T size={14} weight="800">{r.estimate ? '≈ ' : ''}{money.usd(r.usd)}</T> : <T size={13} muted weight="700">Ver vendas</T>}
                    {r.usd != null && <T size={11} muted>{r.estimate ? 'estimativa' : `${r.sales} venda${r.sales === 1 ? '' : 's'}`}</T>}
                  </View>
                </Pressable>
              );
            })}
            <T size={12} muted style={{ marginTop: 6 }}>{card.prices.graded
              ? `Preços reais de venda (eBay e Fanatics, pelo PokemonPriceTracker), de ${card.prices.graded.at.slice(0, 10)}. Toque numa nota para ver as vendas no eBay.`
              : 'Sem preço real ainda: as estimativas são só uma ideia. Toque numa nota para ver as vendas no eBay.'}</T>
            {gradedMsg && <T size={12} weight="700" style={{ marginTop: 6 }}>{gradedMsg}</T>}
            {!priceKey && !card.prices.graded && <Button kind="ghost" icon="key-outline" title="Ligar preços reais (chave grátis)" onPress={() => router.push('/perfil')} style={{ marginTop: 8 }} />}
          </Box>
        </View>
      )}
      {card.verified && (
        <Box>
          {storeLinks(card, set2?.name, data.settings.showBRL, set2?.official).map((s) => (
            <Pressable key={s.name} accessibilityRole="link" onPress={() => WebBrowser.openBrowserAsync(s.url)}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: line }}>
              <View><Row style={{ gap: 6 }}><T size={14.5} weight="800">{s.name}</T>{s.brazil && <Tag text="BR" color={FIXED.good} />}</Row><T size={12} muted>{s.detail}</T></View>
              <Ionicons name="open-outline" size={18} color={muted} />
            </Pressable>
          ))}
          {!data.settings.showBRL && <T size={12} muted style={{ marginTop: 8 }}>Ative as lojas do Brasil em Perfil › Preços.</T>}
        </Box>
      )}
      <Text style={{ color: muted, fontSize: 11, textAlign: 'center' }}>Pokémon é marca da Nintendo, Creatures e Game Freak. App não oficial.</Text>
    </ScrollView>
  );
}
