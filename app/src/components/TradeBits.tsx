// Peças das telas de troca: miniatura, linha de carta da galera e o cartão de um pedido.
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { actionsFor, balance, Member, Status, STATUS_NAME, TradeCard, TradeRequest, whatsappLink } from '../core/trades';
import { money } from '../core/text';
import { FIXED } from '../lib/theme';
import { Button, Row, T, Tag, useTheme } from './ui';

const RATIO = 88 / 63;
const price = (v: number | null | undefined) => (v == null ? '—' : money.usd(Number(v)));

export function TradeThumb({ card, width = 44 }: { card: TradeCard | null; width?: number }) {
  const { line, muted } = useTheme();
  if (!card?.image) {
    return (
      <View style={{ width, height: width * RATIO, borderRadius: 5, backgroundColor: line, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="help" size={width * 0.4} color={muted} />
      </View>
    );
  }
  return <Image accessibilityLabel={card.name} source={{ uri: card.image }} style={{ width, height: width * RATIO, borderRadius: 5 }} contentFit="contain" />;
}

/** Linha de uma carta para troca. Com `owner`, mostra de quem é e abre o perfil da pessoa. */
export function TradeRow({ card, owner, right, onPress }: { card: TradeCard; owner?: Member | null; right?: React.ReactNode; onPress?: () => void }) {
  const { surface, line, muted } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 16, backgroundColor: surface, borderWidth: 1, borderColor: line }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${card.name}${owner ? `, com ${owner.display_name}` : ''}`} disabled={!onPress} onPress={onPress}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <TradeThumb card={card} />
        <View style={{ flex: 1 }}>
          <T size={14.5} weight="800" numberOfLines={1}>{card.name}</T>
          <Text numberOfLines={1} style={{ color: muted, fontSize: 12.5, fontWeight: '600' }}>
            {[card.set_name, card.number && `#${card.number}`, card.condition, card.quantity > 1 && `×${card.quantity}`].filter(Boolean).join(' · ')}
          </Text>
          {owner && <Text numberOfLines={1} style={{ color: muted, fontSize: 12.5, fontWeight: '700' }}>com {owner.display_name}</Text>}
        </View>
        <T size={14} weight="800">{price(card.price_usd)}</T>
      </Pressable>
      {right}
    </View>
  );
}

const STATUS_COLOR: Record<Status, string> = { pendente: FIXED.gold, aceita: FIXED.good, recusada: FIXED.bad, cancelada: '#8A8F9C' };
const ACTION_TITLE: Record<Status, string> = { aceita: 'Aceitar', recusada: 'Recusar', cancelada: 'Cancelar pedido', pendente: '' };

/** Um pedido de troca, recebido ou enviado, com os botões de cada lado. */
export function RequestItem({ r, me, busy, onStatus }: { r: TradeRequest; me: string; busy: boolean; onStatus: (s: Status) => void }) {
  const { surface, line, muted } = useTheme();
  const incoming = r.to_user === me;
  const other = incoming ? r.from : r.to;
  const wa = whatsappLink(r, me);
  const diff = balance(r);
  const openProfile = () => other && router.push({ pathname: '/galera/[username]', params: { username: other.username } });
  return (
    <View style={{ padding: 12, borderRadius: 18, backgroundColor: surface, borderWidth: 1, borderColor: line, gap: 10 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Pressable accessibilityRole="link" onPress={openProfile} style={{ flex: 1 }}>
          <T size={13} muted weight="800">{incoming ? 'DE' : 'PARA'} {(other?.display_name ?? 'alguém').toUpperCase()}</T>
        </Pressable>
        <Tag text={STATUS_NAME[r.status]} color={STATUS_COLOR[r.status]} />
      </Row>
      <Row style={{ gap: 10, alignItems: 'center' }}>
        <View style={{ alignItems: 'center', gap: 4, width: 70 }}>
          <TradeThumb card={incoming ? r.wanted : r.offered} width={56} />
          <T size={11} muted weight="700" numberOfLines={1}>você dá</T>
        </View>
        <Ionicons name="swap-horizontal" size={22} color={muted} />
        <View style={{ alignItems: 'center', gap: 4, width: 70 }}>
          <TradeThumb card={incoming ? r.offered : r.wanted} width={56} />
          <T size={11} muted weight="700" numberOfLines={1}>você recebe</T>
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <T size={13.5} weight="700">
            {incoming
              ? `Quer sua ${r.wanted?.name ?? 'carta removida'}${r.offered ? ` e oferece ${r.offered.name}` : ''}`
              : `Você pediu ${r.wanted?.name ?? 'carta removida'}${r.offered ? ` oferecendo ${r.offered.name}` : ''}`}
          </T>
          <T size={12} muted>{price(r.offered?.price_usd)} ⇄ {price(r.wanted?.price_usd)}</T>
          {diff != null && r.offered && (
            <T size={12} muted weight="700">{Math.abs(diff) < 1 ? 'Troca equilibrada' : `${(incoming ? diff : -diff) > 0 ? 'Você ganha' : 'Você perde'} ~${money.usd(Math.abs(diff))}`}</T>
          )}
        </View>
      </Row>
      {r.message ? <T size={13} muted>“{r.message}”</T> : null}
      {actionsFor(r, me).length > 0 && (
        <Row style={{ gap: 8 }}>
          {actionsFor(r, me).map((s) => (
            <Button key={s} kind={s === 'aceita' ? 'primary' : 'ghost'} title={ACTION_TITLE[s]} busy={busy} style={{ flex: 1 }} onPress={() => onStatus(s)} />
          ))}
        </Row>
      )}
      {wa && <Button kind="ghost" icon="logo-whatsapp" title="Combinar no WhatsApp" onPress={() => WebBrowser.openBrowserAsync(wa)} />}
      {r.status === 'aceita' && !wa && <T size={12} muted>{other?.display_name ?? 'A pessoa'} não cadastrou WhatsApp. Combinem pelo grupo.</T>}
    </View>
  );
}
