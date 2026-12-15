import type { ReactElement } from 'react';
import { FlatList, StyleSheet } from 'react-native';

import type { Piece } from '@/lib/queries/pieces';
import { useSignedUrls } from '@/lib/signedUrls';
import { space } from '@/theme/tokens';

import { PieceCard } from './PieceCard';

type PieceGridProps = {
  pieces: Piece[];
  onPressPiece?: (piece: Piece) => void;
  onLongPressPiece?: (piece: Piece) => void;
  ListHeaderComponent?: ReactElement;
};

/** Three-column Piece grid with batched thumbnail signing. */
export function PieceGrid({ pieces, onPressPiece, onLongPressPiece, ListHeaderComponent }: PieceGridProps) {
  const paths = pieces.map((piece) => piece.asset?.storage_path).filter((path): path is string => path != null);
  const urls = useSignedUrls(paths);

  return (
    <FlatList
      data={pieces}
      keyExtractor={(piece) => piece.id}
      numColumns={3}
      columnWrapperStyle={styles.row}
      contentContainerStyle={styles.content}
      ListHeaderComponent={ListHeaderComponent}
      renderItem={({ item, index }) => (
        <PieceCard
          piece={item}
          url={item.asset ? (urls.data?.get(item.asset.storage_path) ?? null) : null}
          onPress={onPressPiece ? () => onPressPiece(item) : undefined}
          onLongPress={onLongPressPiece ? () => onLongPressPiece(item) : undefined}
          accessibilityLabel={`Piece ${index + 1} of ${pieces.length}`}
        />
      )}
    />
  );
}

const styles = StyleSheet.create({
  content: { gap: space[2], paddingBottom: space[6] },
  row: { gap: space[2] },
});
