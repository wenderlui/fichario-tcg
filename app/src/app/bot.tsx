// O plus do app: o bot do WhatsApp do grupo. Ele usa o mesmo banco do app,
// responde comandos no grupo e avisa quando chega ou é aceito um pedido de troca.
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card as Box, Row, T, Tag, Voltar, useTheme } from '../components/ui';
import { useStore } from '../lib/store';

const GROUP_URL = process.env.EXPO_PUBLIC_WHATSAPP_GROUP_URL || '';

const BOT_COMMANDS: { cmd: string; what: string }[] = [
  { cmd: '!carta charizard ex 199', what: 'Preço, raridade e links de compra (TCGplayer, Cardmarket, Liga Pokémon)' },
  { cmd: '!carta charizard ex 199 pristine 10', what: 'Valor da carta graduada (PSA, CGC, BGS, SGC, TAG, ACE)' },
  { cmd: '!lorcana elsa 207', what: 'Carta de Disney Lorcana: preço, raridade, tinta e links (ou !lor 1-207)' },
  { cmd: '!carta (na legenda de uma foto)', what: 'Identifica a carta pela foto (Pokémon ou Lorcana) e lê a nota se ela for graduada' },
  { cmd: '🎤 Mensagem de voz', what: 'Mande um áudio (no privado, ou respondendo o bot no grupo): ele entende e responde também por áudio' },
  { cmd: '!quemtem pikachu', what: 'Quem da galera tem para trocar' },
  { cmd: '!troca usuario', what: 'As cartas de troca de alguém' },
  { cmd: '!galera', what: 'Quem está cadastrado' },
  { cmd: '!app', what: 'Link do app, onde ficam as trocas' },
  { cmd: '!personalizar', what: 'Explica como personalizar o seu app (é no app, cada um no seu)' },
  { cmd: '!status', what: 'Mostra se o bot, as bases de cartas, o banco e a voz estão funcionando' },
  { cmd: '!menu', what: 'Menu em enquete: toque na opção em vez de digitar' },
  { cmd: '!ajuda', what: 'Lista de comandos' },
  { cmd: 'bot, alguém tem pikachu pra trocar?', what: 'Ou só converse: comece com "bot" ou marque o bot com @' },
];

export default function Bot() {
  const { account, show } = useStore();
  const { bg, line, muted, top } = useTheme();
  const insets = useSafeAreaInsets();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/trocas'));
  const mine = account?.username ? `!troca ${account.username}` : null;

  const copy = async (t: string) => { await Clipboard.setStringAsync(t.replace(/ \(.*\)$/, '')); show('Comando copiado. Cole no grupo'); };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: bg }} contentContainerStyle={{ padding: 18, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 30, gap: 16 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row style={{ gap: 10 }}>
          <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: '#25D366', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="logo-whatsapp" size={21} color="#fff" />
          </View>
          <T size={20} weight="800">Bot do WhatsApp</T>
          <Tag text="PLUS" color={top} />
        </Row>
        <Voltar onPress={close} />
      </Row>
      <T size={14} muted>Um extra do Fichário para o grupo dos amigos. O bot lê as mesmas cartas e trocas do app, então o que você põe aqui aparece lá.</T>

      <Box style={{ gap: 10 }}>
        <T size={11} muted weight="800">O QUE ELE FAZ SOZINHO</T>
        {['Avisa no grupo quando alguém pede uma troca', 'Avisa quando a troca é aceita', 'Responde preço e “quem tem” sem abrir o app', 'Entende conversa normal, com o Claude'].map((t) => (
          <Row key={t} style={{ gap: 8 }}><Ionicons name="notifications" size={16} color={top} /><T size={14} style={{ flex: 1 }}>{t}</T></Row>
        ))}
      </Box>

      <Box style={{ gap: 2 }}>
        <T size={11} muted weight="800" style={{ marginBottom: 6 }}>COMANDOS NO GRUPO · TOQUE PARA COPIAR</T>
        {[...(mine ? [{ cmd: mine, what: 'Mostra as suas cartas de troca no grupo' }] : []), ...BOT_COMMANDS].map((c) => (
          <Pressable key={c.cmd} accessibilityRole="button" accessibilityLabel={`Copiar ${c.cmd}`} onPress={() => copy(c.cmd)}
            style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: line, gap: 10 }}>
            <View style={{ flex: 1 }}>
              <T size={14.5} weight="800" style={{ fontFamily: 'monospace' }}>{c.cmd}</T>
              <T size={12.5} muted>{c.what}</T>
            </View>
            <Ionicons name="copy-outline" size={18} color={muted} />
          </Pressable>
        ))}
      </Box>

      {GROUP_URL ? <Button icon="logo-whatsapp" title="Abrir o grupo" onPress={() => WebBrowser.openBrowserAsync(GROUP_URL)} /> : null}
      <Button kind="ghost" icon="swap-horizontal" title="Ir para as Trocas" onPress={() => router.navigate('/trocas')} />
      <T size={12} muted>Para pôr o bot no seu grupo: ele roda num computador ou servidor com o código da pasta bot/ do projeto (veja o README). Quem cuida do grupo configura uma vez.</T>
    </ScrollView>
  );
}
