import { useRouter, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { WorldEntrance, WorldSearchRow } from '@/components/world/WorldEntrance';
import { Input } from '@/components/ui';
import { track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import {
  useWorldSearch,
  useWorldStrand,
  type WorldEntrance as WorldEntranceData,
  type WorldSearchResult,
} from '@/lib/queries/worldDiscovery';
import { useSignedUrls } from '@/lib/signedUrls';
import { color, screenPadding, space, type } from '@/theme/tokens';

export function WorldsScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const [searchText, setSearchText] = useState('');
  const search = useWorldSearch(searchText);
  const searching = searchText.trim().length >= 2;
  const featured = useWorldStrand('featured');
  const following = useWorldStrand('following', Boolean(session));
  const recent = useWorldStrand('new');
  const featuredItems = useMemo(() => featured.data?.pages.flat() ?? [], [featured.data]);
  const followingItems = useMemo(() => following.data?.pages.flat() ?? [], [following.data]);
  const recentItems = useMemo(() => recent.data?.pages.flat() ?? [], [recent.data]);
  const paths = useMemo(
    () =>
      [...featuredItems, ...followingItems, ...recentItems]
        .map((item) => item.coverStoragePath)
        .filter((path): path is string => Boolean(path)),
    [featuredItems, followingItems, recentItems],
  );
  const urls = useSignedUrls(paths);
  const refreshing = featured.isRefetching || following.isRefetching || recent.isRefetching;

  useEffect(() => track('worlds_viewed'), []);

  const open = (item: WorldEntranceData, strand: string) => {
    track('world_entered', { strand });
    router.push(`/world/${item.username}` as Href);
  };
  const refresh = () => {
    void Promise.all([featured.refetch(), following.refetch(), recent.refetch()]);
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={color.accent} />}>
        <View style={styles.header}>
          <Text style={styles.eyebrow}>VEYRA WORLDS</Text>
          <Text accessibilityRole="header" style={styles.title}>
            Enter someone’s world.
          </Text>
          <Text style={styles.subtitle}>Authored Capsules, opened in context—not a stream of isolated posts.</Text>
          <Input
            accessibilityLabel="Search public Worlds and Capsules"
            placeholder="Search Worlds and Capsules"
            value={searchText}
            onChangeText={setSearchText}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            containerStyle={styles.searchInput}
          />
        </View>

        {searching ? (
          <View style={styles.searchResults}>
            {search.isLoading ? <ActivityIndicator color={color.accent} /> : null}
            {search.data?.some((result) => result.resultType === 'world') ? (
              <SearchGroup
                title="Worlds"
                results={search.data.filter((result) => result.resultType === 'world')}
                onOpen={(result) => router.push(`/world/${result.username}` as Href)}
              />
            ) : null}
            {search.data?.some((result) => result.resultType === 'capsule') ? (
              <SearchGroup
                title="Capsules"
                results={search.data.filter((result) => result.resultType === 'capsule')}
                onOpen={(result) => router.push(`/world/${result.username}/capsules/${result.capsuleSlug}` as Href)}
              />
            ) : null}
            {!search.isLoading && search.data?.length === 0 ? (
              <Text style={styles.empty}>No public Worlds or Capsules match that search.</Text>
            ) : null}
            {search.isError ? <Text style={styles.error}>Search couldn’t be completed.</Text> : null}
          </View>
        ) : featuredItems.length ? (
          <Strand
            title="Featured worlds"
            subtitle="A small editorial selection"
            items={featuredItems}
            urls={urls.data}
            onOpen={(item) => open(item, 'featured')}
          />
        ) : null}

        {!searching && session ? (
          <Strand
            title="New openings"
            subtitle="From Worlds you follow"
            items={followingItems}
            urls={urls.data}
            onOpen={(item) => open(item, 'following')}
            empty={following.isPending ? undefined : 'Follow a World and its next opening will appear here.'}
          />
        ) : null}

        {!searching ? (
          <Strand
            title="New voices"
            subtitle="Recently opened Worlds"
            items={recentItems}
            urls={urls.data}
            onOpen={(item) => open(item, 'new')}
            empty={recent.isPending ? undefined : 'No public Worlds have opened yet.'}
          />
        ) : null}

        {!searching && recent.isPending ? <ActivityIndicator color={color.accent} style={styles.loader} /> : null}
        {!searching && recent.hasNextPage ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => recent.fetchNextPage()}
            disabled={recent.isFetchingNextPage}
            style={styles.more}>
            {recent.isFetchingNextPage ? (
              <ActivityIndicator color={color.accent} />
            ) : (
              <Text style={styles.moreText}>Open more Worlds</Text>
            )}
          </Pressable>
        ) : null}
        {recent.isError && !recentItems.length ? (
          <Text accessibilityRole="alert" style={styles.error}>
            Worlds couldn’t be loaded. Pull down to try again.
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function SearchGroup({
  title,
  results,
  onOpen,
}: {
  title: string;
  results: WorldSearchResult[] | undefined;
  onOpen: (result: WorldSearchResult) => void;
}) {
  if (!results?.length) return null;
  return (
    <View>
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        {title}
      </Text>
      {results.map((result) => (
        <WorldSearchRow
          key={`${result.resultType}-${result.capsuleId ?? result.worldId}`}
          result={result}
          onPress={() => onOpen(result)}
        />
      ))}
    </View>
  );
}

function Strand({
  title,
  subtitle,
  items,
  urls,
  onOpen,
  empty,
}: {
  title: string;
  subtitle: string;
  items: WorldEntranceData[];
  urls: Map<string, string | null> | undefined;
  onOpen: (item: WorldEntranceData) => void;
  empty?: string;
}) {
  return (
    <View style={styles.strand}>
      <Text style={styles.sectionEyebrow}>{subtitle}</Text>
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        {title}
      </Text>
      {items.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.row}
          style={styles.bleed}>
          {items.map((item) => (
            <WorldEntrance
              key={`${title}-${item.worldId}`}
              entrance={item}
              imageUrl={item.coverStoragePath ? urls?.get(item.coverStoragePath) : null}
              onPress={() => onOpen(item)}
            />
          ))}
        </ScrollView>
      ) : empty ? (
        <Text style={styles.empty}>{empty}</Text>
      ) : (
        <ActivityIndicator color={color.accent} style={styles.strandLoader} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.background },
  content: { paddingBottom: space[12] },
  header: { paddingHorizontal: screenPadding, paddingTop: space[5], paddingBottom: space[8], gap: space[2] },
  eyebrow: { ...type.eyebrow, color: color.accent },
  title: { ...type.display, color: color.textPrimary, maxWidth: 320 },
  subtitle: { ...type.body, color: color.textSecondary, maxWidth: 350 },
  searchInput: { marginTop: space[4] },
  searchResults: { paddingHorizontal: screenPadding, gap: space[8] },
  strand: { marginBottom: space[10] },
  sectionEyebrow: { ...type.eyebrow, color: color.textMuted, paddingHorizontal: screenPadding },
  sectionTitle: { ...type.h1, color: color.textPrimary, paddingHorizontal: screenPadding, marginTop: space[1] },
  bleed: { marginTop: space[4] },
  row: { paddingHorizontal: screenPadding, gap: space[4] },
  empty: { ...type.bodySmall, color: color.textSecondary, paddingHorizontal: screenPadding, marginTop: space[4] },
  strandLoader: { alignSelf: 'flex-start', marginLeft: screenPadding, marginTop: space[5] },
  loader: { marginVertical: space[6] },
  more: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginHorizontal: screenPadding },
  moreText: { ...type.button, color: color.accent },
  error: { ...type.bodySmall, color: color.error, textAlign: 'center', paddingHorizontal: screenPadding },
});
