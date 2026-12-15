import { useMemo } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, View, Text } from '@/tw';
import { useAppAlert } from '@/components/app-alert-dialog';
import {
  POST_REPORT_REASON_LABELS,
  POST_STATUS_COLORS,
  POST_STATUS_LABELS,
  buildEditPostRoute,
  buildModerationReviewRoute,
  buildPostDetailRoute,
  type CommunityPostStatus,
} from '@/features/community/post-display';
import { wasPostUnpublished } from '@/features/community/post-lifecycle';
import { PostAuthorActions } from '@/features/community/components/post-author-actions';
import { PostDetailContent } from '@/features/community/components/post-detail-content';
import { PostContactsDetailSection } from '@/features/community/components/post-contacts-detail-section';
import {
  useArchivePost,
  usePostDetail,
  useReportPost,
} from '@/features/community/use-posts';
import { usePostRealtime } from '@/features/community/use-post-realtime';
import { blockGuardMessage, useBlockPairStatus } from '@/features/blocks/use-user-blocks';
import { buildPlayerProfileRoute } from '@/features/safety/safety-display';
import { hrefWithReturn, useOptionalReturnHref, useReturnAwareBack } from '@/lib/app-navigation';
import { toUserFacingError } from '@/lib/error-message';
import type { Database } from '@/types/database';

type CommunityPostReportReason = Database['public']['Enums']['community_post_report_reason'];

const SCREEN_PADDING = 20;
const HEADER_BUTTON_SIZE = 44;

/** What a non-published status means for the person looking at the post. */
const STATUS_BANNER_COPY: Record<Exclude<CommunityPostStatus, 'approved'>, string> = {
  pending_review: 'Only you and moderators can see this until it is approved.',
  rejected: 'This event was not published.',
  archived: 'This event is no longer shown in the feed.',
};

const C = {
  background: '#0B0B0B',
  surface1: '#141417',
  mist: '#E4E4E4',
  dim: 'rgba(228,228,228,0.60)',
  faint: 'rgba(228,228,228,0.38)',
  hair: 'rgba(228,228,228,0.10)',
  success: '#5BE0A6',
  warning: '#E0B15B',
} as const;

const REPORT_REASONS: CommunityPostReportReason[] = [
  'spam',
  'inappropriate',
  'scam',
  'misleading',
  'other',
];

export default function PostDetailScreen() {
  const router = useRouter();
  const goBack = useReturnAwareBack();
  const optionalReturnHref = useOptionalReturnHref();
  const insets = useSafeAreaInsets();
  const appAlert = useAppAlert();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const postId = useMemo(() => {
    const raw = params.id;
    if (Array.isArray(raw)) return raw[0] ?? null;
    return raw ?? null;
  }, [params.id]);

  const detailQuery = usePostDetail(postId);
  usePostRealtime(postId);
  const reportPost = useReportPost();
  const archivePost = useArchivePost();
  const post = detailQuery.data;
  const authorBlockStatus = useBlockPairStatus(post?.author_id ?? null);
  const isLoadingPost =
    detailQuery.isPending || (detailQuery.isFetching && post === undefined);
  const headerTop = insets.top + 16;

  /** This page's own href (keeping its return target) so the editor can come back to it. */
  function currentDetailHref(id: string): string {
    return optionalReturnHref !== undefined
      ? (hrefWithReturn(buildPostDetailRoute(id), optionalReturnHref) as string)
      : buildPostDetailRoute(id);
  }

  function handleEdit(): void {
    if (post === undefined) return;
    router.push(hrefWithReturn(buildEditPostRoute(post.id), currentDetailHref(post.id)));
  }

  function handleReport(): void {
    if (post === undefined || post.isAuthor) return;

    appAlert('Report post', 'Why are you reporting this post?', [
      ...REPORT_REASONS.map((reason) => ({
        text: POST_REPORT_REASON_LABELS[reason],
        onPress: () => {
          void reportPost
            .mutateAsync({ postId: post.id, reason })
            .then(() => {
              appAlert('Report submitted', 'Thanks — moderators will review this post.');
            })
            .catch((error: unknown) => {
              appAlert('Report failed', toUserFacingError(error, 'Could not submit report.'));
            });
        },
      })),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  }

  function handleArchive(): void {
    if (post === undefined) return;
    appAlert('Archive post', 'This removes the post from the public feed.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Archive',
        style: 'destructive',
        onPress: () => {
          void archivePost
            .mutateAsync(post.id)
            .then(() => goBack())
            .catch((error: unknown) => {
              const message = error instanceof Error ? error.message : 'Could not archive post.';
              appAlert('Archive failed', message);
            });
        },
      },
    ]);
  }

  return (
    <View style={styles.root}>
      <Pressable
        onPress={goBack}
        style={[styles.backButton, { top: headerTop, left: SCREEN_PADDING }]}
        className="rounded-xl bg-surface-1 border border-neutral/10 items-center justify-center"
        accessibilityRole="button"
        accessibilityLabel="Go back"
      >
        <Ionicons name="chevron-back" size={22} color={C.mist} />
      </Pressable>

      {isLoadingPost ? (
        <View style={styles.centerState}>
          <ActivityIndicator color={C.mist} />
        </View>
      ) : detailQuery.isError || post === undefined ? (
        <View style={styles.centerState}>
          <Text style={styles.errorText}>
            {detailQuery.error instanceof Error
              ? detailQuery.error.message
              : 'Could not load post.'}
          </Text>
        </View>
      ) : authorBlockStatus.data?.isBlocked === true && !post.isAuthor ? (
        <View style={styles.centerState}>
          <Text style={styles.errorText}>{blockGuardMessage(authorBlockStatus.data)}</Text>
          <Pressable onPress={goBack} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>Go back</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{
            paddingTop: headerTop,
            // Authors get Renew / Edit / Archive stacked in the footer.
            paddingBottom: insets.bottom + (post?.isAuthor === true ? 200 : 120),
          }}
          refreshControl={
            <RefreshControl
              refreshing={detailQuery.isRefetching}
              onRefresh={() => void detailQuery.refetch()}
              tintColor={C.mist}
            />
          }
        >
          <PostDetailContent
            post={post}
            distanceM={post.distanceM}
            headerAccessory={
              post.status !== 'approved' ? (
                <View
                  style={[
                    styles.statusBanner,
                    {
                      backgroundColor: POST_STATUS_COLORS[post.status].bg,
                      borderColor: POST_STATUS_COLORS[post.status].bg,
                    },
                  ]}
                >
                  <Text
                    style={[styles.statusBannerTitle, { color: POST_STATUS_COLORS[post.status].fg }]}
                  >
                    {wasPostUnpublished(post) ? 'Unpublished' : POST_STATUS_LABELS[post.status]}
                  </Text>
                  <Text style={styles.statusBannerText}>
                    {post.status === 'rejected' && post.rejection_reason !== null
                      ? post.rejection_reason
                      : STATUS_BANNER_COPY[post.status]}
                  </Text>
                  {post.isAuthor && post.status === 'rejected' ? (
                    <Text style={styles.statusBannerText}>
                      Edit the event to fix it and send it back for review.
                    </Text>
                  ) : null}
                  {post.isModerator && post.status !== 'archived' ? (
                    <Pressable
                      onPress={() =>
                        router.push(
                          // Return to this page, keeping its own return target if it has one.
                          hrefWithReturn(
                            buildModerationReviewRoute(post.id),
                            currentDetailHref(post.id),
                          ),
                        )
                      }
                      accessibilityRole="button"
                      style={styles.statusBannerLink}
                    >
                      <Text style={styles.statusBannerLinkText}>Open moderator review</Text>
                      <Ionicons name="chevron-forward" size={14} color={C.mist} />
                    </Pressable>
                  ) : null}
                </View>
              ) : undefined
            }
          />

          <PostContactsDetailSection post={post} />

          {post.status === 'approved' && post.isModerator ? (
            <Pressable
              onPress={() =>
                router.push(
                  hrefWithReturn(buildModerationReviewRoute(post.id), currentDetailHref(post.id)),
                )
              }
              accessibilityRole="button"
              style={[styles.statusBannerLink, styles.moderatorLink]}
            >
              <Ionicons name="shield-outline" size={14} color={C.mist} />
              <Text style={styles.statusBannerLinkText}>Moderate this event</Text>
              <Ionicons name="chevron-forward" size={14} color={C.mist} />
            </Pressable>
          ) : null}

          <View style={styles.section}>
            <Text style={styles.sectionLabel}>
              Posted by
              {post.status === 'approved' && post.edited_at !== null ? ' · Edited' : ''}
            </Text>
            {post.status === 'approved' && !post.isAuthor ? (
              <Pressable
                onPress={() =>
                  router.push(
                    buildPlayerProfileRoute({
                      userId: post.author_id,
                      postId: post.id,
                      postReturnHref: optionalReturnHref,
                    }),
                  )
                }
                style={styles.organizerRow}
                className="active:opacity-70"
                accessibilityRole="button"
                accessibilityLabel={`View ${post.author?.display_name ?? 'Player'}'s profile`}
              >
                <View style={styles.organizerMeta}>
                  <View style={styles.organizerNameRow}>
                    <Text style={styles.sectionValue}>{post.author?.display_name ?? 'Player'}</Text>
                    <Ionicons name="chevron-forward" size={16} color={C.faint} />
                  </View>
                </View>
              </Pressable>
            ) : (
              <View style={styles.organizerRow}>
                <Text style={styles.sectionValue}>{post.author?.display_name ?? 'Player'}</Text>
              </View>
            )}
          </View>
        </ScrollView>
      )}

      {post !== undefined ? (
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          {post.status === 'approved' && !post.isAuthor ? (
            <Pressable onPress={handleReport} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>Report post</Text>
            </Pressable>
          ) : null}

          {post.isAuthor ? <PostAuthorActions post={post} onEdit={handleEdit} /> : null}

          {post.isAuthor && post.status === 'approved' ? (
            <Pressable onPress={handleArchive} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>Archive post</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: C.background,
  },
  backButton: {
    position: 'absolute',
    zIndex: 10,
    width: HEADER_BUTTON_SIZE,
    height: HEADER_BUTTON_SIZE,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  errorText: {
    color: C.dim,
    fontFamily: 'Hanken Grotesk',
    fontSize: 14,
    textAlign: 'center',
  },
  statusBanner: {
    marginHorizontal: 20,
    marginTop: 12,
    marginBottom: 8,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 4,
  },
  statusBannerLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
    alignSelf: 'flex-start',
  },
  moderatorLink: {
    marginHorizontal: 20,
    marginTop: 16,
  },
  statusBannerLinkText: {
    color: C.mist,
    fontFamily: 'HankenGrotesk-Bold',
    fontSize: 13,
  },
  statusBannerTitle: {
    fontFamily: 'Space Mono',
    fontSize: 10,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  statusBannerText: {
    color: C.dim,
    fontFamily: 'Hanken Grotesk',
    fontSize: 14,
    lineHeight: 20,
  },
  section: {
    paddingHorizontal: 20,
    paddingTop: 20,
    gap: 6,
  },
  sectionLabel: {
    color: C.faint,
    fontFamily: 'Space Mono',
    fontSize: 10,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  sectionValue: {
    color: C.mist,
    fontFamily: 'Hanken Grotesk',
    fontSize: 16,
    fontWeight: '700',
  },
  organizerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  organizerMeta: {
    flex: 1,
    gap: 4,
  },
  organizerNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionHint: {
    color: C.dim,
    fontFamily: 'Hanken Grotesk',
    fontSize: 13,
  },
  sectionBody: {
    color: C.dim,
    fontFamily: 'Hanken Grotesk',
    fontSize: 15,
    lineHeight: 22,
  },
  verifiedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  verifiedText: {
    color: C.success,
    fontFamily: 'Space Mono',
    fontSize: 10,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 10,
    backgroundColor: 'rgba(11,11,11,0.94)',
    borderTopWidth: 1,
    borderTopColor: C.hair,
  },
  primaryButton: {
    height: 52,
    borderRadius: 16,
    backgroundColor: '#2B396D',
    borderWidth: 1,
    borderColor: '#5E70B8',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryButtonText: {
    color: C.mist,
    fontFamily: 'Hanken Grotesk',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryButton: {
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.hair,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.surface1,
  },
  secondaryButtonText: {
    color: C.dim,
    fontFamily: 'Hanken Grotesk',
    fontSize: 14,
    fontWeight: '600',
  },
});
