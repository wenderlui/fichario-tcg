import React from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import { Card } from '../core/models';
import { useStore } from '../lib/store';
import { usePalette } from '../lib/theme';
import { Pocket } from './CardArt';

/** Páginas do fichário com 9 (3×3) ou 16 (4×4) bolsos. */
export function Binder({ cards, editing, onPocket, range = true }: { cards: Card[]; editing: boolean; onPocket: (c: Card) => void; range?: boolean }) {
  const { data } = useStore();
  const p = usePalette();
  const { width } = useWindowDimensions();
  const cols = data.layout.grid;
  const per = cols * cols;
  const pageW = Math.min(width, 640) - 36 - 24; // margens da tela e da página
  const gap = cols === 4 ? 7 : 9;
  const pocketW = Math.floor((pageW - gap * (cols - 1)) / cols);
  const pages: Card[][] = [];
  for (let i = 0; i < cards.length; i += per) pages.push(cards.slice(i, i + per));
  if (!pages.length) return <Text style={{ color: p.muted, textAlign: 'center', padding: 30, fontWeight: '600' }}>Nada por aqui com esse filtro.</Text>;
  return (
    <View style={{ gap: 14 }}>
      {pages.map((page, i) => (
        <View key={i} style={{ backgroundColor: p.sunk, borderRadius: 22, padding: 12, gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: p.muted, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 }}>PÁGINA {i + 1}</Text>
            <Text style={{ color: p.muted, fontSize: 11, fontWeight: '800' }}>{range ? `${page[0].number}–${page[page.length - 1].number}` : `${page.length} cartas`}</Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
            {page.map((c) => (
              <Pocket key={c.id} card={c} width={pocketW} qty={data.owned[c.id]?.quantity ?? 0} wished={data.wishlist.includes(c.id)}
                editing={editing} onPress={() => onPocket(c)} />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}
