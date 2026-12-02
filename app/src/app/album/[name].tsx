// Álbum inteligente: as cartas que batem com as regras, atualizado sozinho.
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Binder } from '../../components/Binder';
import { BackButton, DexHeader, HeaderSub, HeaderTitle, Segmented, T, useTheme } from '../../components/ui';
import { setById } from '../../core/collection';
import { describeFilter, matches } from '../../core/personalization';
import { useStore } from '../../lib/store';
import { PrecisaConta } from '../../components/PrecisaConta';

function SmartAlbumConteudo() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const { data, pool } = useStore();
  const { bg } = useTheme();
  const [filter, setFilter] = useState<'all' | 'have' | 'miss'>('all');
  const album = data.smart.find((a) => a.name === name);
  const all = album ? pool().filter((c) => matches(album.filter, c, data)).sort((a, b) => a.setId.localeCompare(b.setId) || a.number.localeCompare(b.number)) : [];
  const shown = filter === 'have' ? all.filter((c) => data.owned[c.id]) : filter === 'miss' ? all.filter((c) => !data.owned[c.id]) : all;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: bg }} contentContainerStyle={{ paddingBottom: 40 }}>
      <DexHeader lens={false} left={<BackButton />}>
        <HeaderTitle>{album?.name ?? 'Álbum'}</HeaderTitle>
        {album && <HeaderSub>Álbum inteligente · {describeFilter(album.filter, (id) => setById(data, id)?.name)}</HeaderSub>}
      </DexHeader>
      <View style={{ padding: 18, gap: 12 }}>
        {!album ? <T muted>Este álbum não existe mais.</T> : (
          <>
            <Segmented options={[['all', 'Todas'], ['have', 'Tenho'], ['miss', 'Faltam']]} value={filter} onChange={setFilter} />
            {shown.length ? <Binder cards={shown} editing={false} range={false} onPocket={(c) => router.push({ pathname: '/carta/[id]', params: { id: c.id } })} />
              : <T muted size={14}>Nenhuma carta bate com este álbum ainda. Ele mostra as cartas da sua coleção, dos seus desejos e das coleções que você já abriu.</T>}
          </>
        )}
      </View>
    </ScrollView>
  );
}

/** Sem conta só dá para consultar cartas: esta tela salva no álbum, então pede para entrar. */
export default function SmartAlbum() {
  const { consulta } = useStore();
  return consulta ? <PrecisaConta titulo="Álbum" texto="Os álbuns ficam na sua conta." voltar /> : <SmartAlbumConteudo />;
}
