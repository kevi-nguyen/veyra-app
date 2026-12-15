import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PieceGrid } from '@/components/studio/PieceGrid';
import { ProvenanceEditor } from '@/components/studio/ProvenanceEditor';
import { Button, Sheet } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useDeletePiece, useUserPieces, type Piece } from '@/lib/queries/pieces';
import { color, radius, screenPadding, space, type } from '@/theme/tokens';

/** Private reusable Piece library. */
export default function PieceLibrary() {
  const router = useRouter();
  const { pieceId } = useLocalSearchParams<{ pieceId?: string }>();
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const piecesQuery = useUserPieces(userId);
  const deletePiece = useDeletePiece();
  const [editingId, setEditingId] = useState<string | null>(pieceId ?? null);

  const pieces = piecesQuery.data ?? [];
  const editing = pieces.find((piece) => piece.id === editingId) ?? null;

  const confirmDelete = (piece: Piece) => {
    if (deletePiece.isPending) {
      return;
    }
    Alert.alert('Delete this Piece?', 'It will be removed from your library. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          deletePiece.mutate(piece.id, {
            onError: () =>
              Alert.alert('Couldn’t delete', 'This Piece may be in use, or the network dropped. Try again.'),
          });
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={8}
          style={styles.headerButton}>
          <Feather name="chevron-left" size={22} color={color.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>Piece library</Text>
        <Pressable
          onPress={() => router.push('/studio/add' as Href)}
          accessibilityRole="button"
          accessibilityLabel="Add images"
          hitSlop={8}
          style={styles.headerButton}>
          <Feather name="plus" size={22} color={color.textPrimary} />
        </Pressable>
      </View>

      {piecesQuery.isPending ? (
        <View style={styles.state}>
          <ActivityIndicator color={color.accent} />
        </View>
      ) : piecesQuery.isError ? (
        <View style={styles.state}>
          <Text style={styles.stateTitle} accessibilityRole="header">
            Couldn’t load your library
          </Text>
          <Text style={styles.stateBody}>Check your connection and try again.</Text>
          <Button label="Try again" variant="ghost" onPress={() => piecesQuery.refetch()} />
        </View>
      ) : pieces.length === 0 ? (
        <View style={styles.state}>
          <View style={styles.emptyIcon}>
            <Feather name="image" size={26} color={color.accent} />
          </View>
          <Text style={styles.stateTitle} accessibilityRole="header">
            Your library is empty
          </Text>
          <Text style={styles.stateBody}>
            Pieces are the reusable images you compose Capsules from. They stay private until you place them in a
            published Capsule.
          </Text>
          <Button label="Add images" onPress={() => router.push('/studio/add' as Href)} />
        </View>
      ) : (
        <View style={styles.gridWrap}>
          <PieceGrid
            pieces={pieces}
            onPressPiece={(piece) => setEditingId(piece.id)}
            onLongPressPiece={confirmDelete}
          />
        </View>
      )}
      <Sheet visible={editing != null} onClose={() => setEditingId(null)} title="Edit source credit">
        {editing ? (
          <ProvenanceEditor piece={editing} onCancel={() => setEditingId(null)} onDone={() => setEditingId(null)} />
        ) : null}
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    paddingHorizontal: screenPadding,
    paddingVertical: space[3],
  },
  headerButton: { padding: space[1] },
  headerTitle: { ...type.h2, color: color.textPrimary, flex: 1 },
  gridWrap: { flex: 1, paddingHorizontal: screenPadding },
  state: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: screenPadding,
    gap: space[3],
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.surfaceMuted,
  },
  stateTitle: { ...type.h2, color: color.textPrimary, textAlign: 'center' },
  stateBody: { ...type.body, color: color.textSecondary, textAlign: 'center', maxWidth: 320 },
});
