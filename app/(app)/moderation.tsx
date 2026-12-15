import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { FlashList, Pressable, View, Text } from '@/tw';
import { SegmentedControl } from '@/features/matches/create-match/components/segmented-control';
import {
  buildModerationReviewRoute,
  buildModerationRoute,
  countUnconfirmedContacts,
  formatPostEventSchedule,
  formatPostTypeLine,
  formatUnconfirmedContactsLabel,
  hasConfirmedOrganizerContact,
  postHasEventTime,
} from '@/features/community/post-display';
import { useAuxScreenReturnChain } from '@/lib/app-navigation';
import {
  useModerationQueue,
  useProfileContactGate,
  useUnconfirmedContactsQueue,
} from '@/features/community/use-posts';
import { CachedRemoteImage } from '@/components/cached-remote-image';
import { buildPostImageUrl } from '@/lib/post-storage';
import { buildModerationBannedUsersRoute } from '@/features/safety/safety-display';
import { useBannedUsers } from '@/features/safety/use-banned-users';
import type { PostSummary } from '@/features/community/use-posts';

const C = {
  background: '#0B0B0B',
  surface1: '#141417',
  surface3: '#232429',
  mist: '#E4E4E4',
  dim: 'rgba(228,228,228,0.60)',
  faint: 'rgba(228,228,228,0.38)',
  hair: 'rgba(228,228,228,0.10)',
  warning: '#E0B15B',
  success: '#5BE0A6',
  danger: '#E8706F',
  blueHi: '#8FA0E8',
} as const;

type QueueTab = 'pending_review' | 'rejected' | 'unconfirmed_contacts';

type Readiness = {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  background: string;
};

/** The single next step for a queued post, so the list can be triaged at a glance. */
function resolveReadiness(post: PostSummary, isAuthorBanned: boolean): Readiness {
  if (isAuthorBanned) {
    return {
      label: 'Author banned',
      icon: 'ban-outline',
      color: C.danger,
      background: 'rgba(232,112,111,0.12)',
    };
  }
  if (post.status === 'rejected') {
    return {
      label: 'Rejected',
      icon: 'close-circle-outline',
      color: C.dim,
      background: C.surface3,
    };
  }
  if (post.status === 'approved') {
    return {
      label: formatUnconfirmedContactsLabel(countUnconfirmedContacts(post.contacts)),
      icon: 'logo-whatsapp',
      color: C.warning,
      background: 'rgba(224,177,91,0.12)',
    };
  }
  if (!hasConfirmedOrganizerContact(post.contacts)) {
    return {
      label: 'Verify organizer number',
      icon: 'logo-whatsapp',
      color: C.warning,
      background: 'rgba(224,177,91,0.12)',
    };
  }
  return {
    label: 'Ready to approve',
    icon: 'checkmark-circle-outline',
    color: C.success,
    background: 'rgba(91,224,166,0.12)',
  };
}

const EMPTY_STATES: Record<
  QueueTab,
  { icon: keyof typeof Ionicons.glyphMap; title: string; text: string }
> = {
  pending_review: {
    icon: 'checkmark-done-outline',
    title: 'All caught up',
    text: 'New submissions appear here as soon as they arrive.',
  },
  rejected: {
    icon: 'file-tray-outline',
    title: 'No rejected events',
    text: 'Events you reject stay here so they can be reconsidered.',
  },
  unconfirmed_contacts: {
    icon: 'shield-checkmark-outline',
    title: 'All numbers verified',
    text: 'Extra organizer numbers on live events appear here until you confirm or remove them.',
  },
};

function formatWaitingTime(createdAt: string): string {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(createdAt).getTime()) / 60_000));
  if (minutes < 60) return `${Math.max(1, minutes)} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? '1 day ago' : `${days} days ago`;
}

type QueueCardProps = {
  post: PostSummary;
  isAuthorBanned: boolean;
  onPress: () => void;
};

function QueueCard({ post, isAuthorBanned, onPress }: QueueCardProps) {
  const imageUrl = buildPostImageUrl(post.image_path);
  const readiness = resolveReadiness(post, isAuthorBanned);
  const schedule = formatPostEventSchedule(
    post.event_start,
    post.event_end,
    postHasEventTime(post),
  );

  return (
    <Pressable
      onPress={onPress}
      style={styles.card}
      accessibilityRole="button"
      accessibilityLabel={`Review ${post.title}. ${readiness.label}`}
    >
      {imageUrl !== null ? (
        <CachedRemoteImage uri={imageUrl} style={styles.thumb} contentFit="cover" />
      ) : (
        <View style={[styles.thumb, styles.thumbPlaceholder]}>
          <Ionicons name="image-outline" size={20} color={C.faint} />
        </View>
      )}

      <View style={styles.cardBody}>
        <Text style={styles.typeLine} numberOfLines={1}>
          {formatPostTypeLine(post.type, post.subtype, post.subtype_note)}
        </Text>
        <Text style={styles.cardTitle} numberOfLines={2}>
          {post.title}
        </Text>
        <Text style={styles.cardSub} numberOfLines={1}>
          {schedule}
        </Text>
        <Text style={styles.cardSub} numberOfLines={1}>
          {post.author?.display_name ?? 'Player'} ·{' '}
          {post.status === 'approved'
            ? `Live · ${formatWaitingTime(post.published_at ?? post.created_at)}`
            : formatWaitingTime(post.created_at)}
        </Text>

        <View style={styles.pillRow}>
          <View style={[styles.pill, { backgroundColor: readiness.background }]}>
            <Ionicons name={readiness.icon} size={13} color={readiness.color} />
            <Text style={[styles.pillText, { color: readiness.color }]}>{readiness.label}</Text>
          </View>
          {post.report_count > 0 ? (
            <View style={[styles.pill, { backgroundColor: 'rgba(232,112,111,0.12)' }]}>
              <Ionicons name="flag-outline" size={13} color={C.danger} />
              <Text style={[styles.pillText, { color: C.danger }]}>
                {post.report_count === 1 ? '1 report' : `${post.report_count} reports`}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      <Ionicons name="chevron-forward" size={18} color={C.faint} style={styles.chevron} />
    </Pressable>
  );
}

export default function ModerationScreen() {
  const { goBack, pushWithCurrentAsReturn } = useAuxScreenReturnChain(buildModerationRoute());
  const insets = useSafeAreaInsets();
  const contactGate = useProfileContactGate();
  const isModerator = contactGate.data?.isModerator === true;
  const reviewQuery = useModerationQueue({ enabled: isModerator });
  const contactsQuery = useUnconfirmedContactsQueue({ enabled: isModerator });
  const bannedUsersQuery = useBannedUsers({ enabled: isModerator });
  const [tab, setTab] = useState<QueueTab>('pending_review');

  const queueQuery = tab === 'unconfirmed_contacts' ? contactsQuery : reviewQuery;
  const posts = useMemo(() => reviewQuery.data ?? [], [reviewQuery.data]);
  const contactPosts = useMemo(() => contactsQuery.data ?? [], [contactsQuery.data]);
  const bannedUserIds = useMemo(
    () => new Set((bannedUsersQuery.data ?? []).map((user) => user.user_id)),
    [bannedUsersQuery.data],
  );

  const pendingCount = useMemo(
    () => posts.filter((post) => post.status === 'pending_review').length,
    [posts],
  );
  const rejectedCount = posts.length - pendingCount;

  // Review tabs: reported posts first, then the ones waiting longest.
  // Numbers tab: already ordered by the soonest event, since urgency follows the event date.
  const visiblePosts = useMemo(
    () =>
      tab === 'unconfirmed_contacts'
        ? contactPosts
        : posts
            .filter((post) => post.status === tab)
            .sort(
              (a, b) =>
                b.report_count - a.report_count || a.created_at.localeCompare(b.created_at),
            ),
    [contactPosts, posts, tab],
  );

  const renderItem = useCallback(
    ({ item }: { item: PostSummary }) => (
      <QueueCard
        post={item}
        isAuthorBanned={bannedUserIds.has(item.author_id)}
        onPress={() => pushWithCurrentAsReturn(buildModerationReviewRoute(item.id))}
      />
    ),
    [bannedUserIds, pushWithCurrentAsReturn],
  );

  const keyExtractor = useCallback((item: PostSummary) => item.id, []);

  const listHeader = useMemo(
    () => (
      <View className="px-5 pb-4">
        <View style={styles.headerRow}>
          <Pressable
            onPress={goBack}
            className="w-11 h-11 rounded-xl bg-surface-1 border border-neutral/10 items-center justify-center"
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="chevron-back" size={22} color={C.mist} />
          </Pressable>
          <Pressable
            onPress={() => pushWithCurrentAsReturn(buildModerationBannedUsersRoute())}
            style={styles.headerLink}
            accessibilityRole="button"
          >
            <Ionicons name="ban-outline" size={15} color={C.blueHi} />
            <Text style={styles.headerLinkText}>Banned users</Text>
          </Pressable>
        </View>

        <Text
          className="font-grotesk font-extrabold text-[28px] text-neutral mt-4"
          style={{ letterSpacing: -0.8 }}
        >
          Review queue
        </Text>
        <Text className="font-grotesk text-sm text-neutral/55 mt-1.5 mb-4">
          {tab === 'unconfirmed_contacts'
            ? 'Live events with organizer numbers players cannot see yet.'
            : 'Open an event to check it, verify its organizer and decide.'}
        </Text>

        <SegmentedControl
          options={[
            { value: 'pending_review' as const, label: `Pending · ${pendingCount}` },
            { value: 'rejected' as const, label: `Rejected · ${rejectedCount}` },
            { value: 'unconfirmed_contacts' as const, label: `Numbers · ${contactPosts.length}` },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>
    ),
    [contactPosts.length, goBack, pendingCount, pushWithCurrentAsReturn, rejectedCount, tab],
  );

  const listEmpty = useMemo(() => {
    if (queueQuery.isLoading) {
      return (
        <View style={styles.centerState}>
          <ActivityIndicator color={C.mist} />
        </View>
      );
    }
    if (queueQuery.isError) {
      return (
        <View style={styles.centerState}>
          <Text style={styles.emptyTitle}>Could not load the queue</Text>
          <Pressable onPress={() => void queueQuery.refetch()} style={styles.retryButton}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      );
    }
    const empty = EMPTY_STATES[tab];
    return (
      <View style={styles.centerState}>
        <Ionicons name={empty.icon} size={28} color={C.faint} />
        <Text style={styles.emptyTitle}>{empty.title}</Text>
        <Text style={styles.emptyText}>{empty.text}</Text>
      </View>
    );
  }, [queueQuery, tab]);

  if (contactGate.isLoading) {
    return (
      <View style={[styles.root, styles.centerState]}>
        <ActivityIndicator color={C.mist} />
      </View>
    );
  }

  if (!isModerator) {
    return (
      <View style={[styles.root, { paddingTop: insets.top + 16, paddingHorizontal: 20 }]}>
        <Pressable
          onPress={goBack}
          className="w-11 h-11 rounded-xl bg-surface-1 border border-neutral/10 items-center justify-center"
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={22} color={C.mist} />
        </Pressable>
        <View style={styles.centerState}>
          <Text style={styles.emptyTitle}>Moderator access required</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <FlashList
        contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }}
        data={visiblePosts}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        refreshControl={
          <RefreshControl
            refreshing={queueQuery.isRefetching}
            onRefresh={() => void queueQuery.refetch()}
            tintColor={C.mist}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: C.background,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 44,
    paddingHorizontal: 4,
  },
  headerLinkText: {
    color: C.blueHi,
    fontFamily: 'HankenGrotesk-Bold',
    fontSize: 14,
  },
  centerState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingVertical: 48,
    gap: 8,
  },
  emptyTitle: {
    color: C.mist,
    fontFamily: 'HankenGrotesk-Bold',
    fontSize: 16,
    textAlign: 'center',
  },
  emptyText: {
    color: C.faint,
    fontFamily: 'Hanken Grotesk',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 8,
    height: 44,
    paddingHorizontal: 18,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.hair,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: {
    color: C.mist,
    fontFamily: 'HankenGrotesk-Bold',
    fontSize: 14,
  },
  card: {
    marginHorizontal: 20,
    marginBottom: 10,
    padding: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.hair,
    backgroundColor: C.surface1,
    flexDirection: 'row',
    gap: 12,
  },
  thumb: {
    width: 64,
    height: 80,
    borderRadius: 12,
    backgroundColor: C.surface3,
  },
  thumbPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    flex: 1,
    gap: 3,
  },
  typeLine: {
    color: C.blueHi,
    fontFamily: 'Space Mono',
    fontSize: 9.5,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  cardTitle: {
    color: C.mist,
    fontFamily: 'HankenGrotesk-ExtraBold',
    fontSize: 16,
    lineHeight: 21,
    letterSpacing: -0.2,
  },
  cardSub: {
    color: C.dim,
    fontFamily: 'Hanken Grotesk',
    fontSize: 13,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  pillText: {
    fontFamily: 'HankenGrotesk-Bold',
    fontSize: 12,
  },
  chevron: {
    alignSelf: 'center',
  },
});
