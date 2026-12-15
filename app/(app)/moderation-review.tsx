import { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View as RNView,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, View, Text, TextInput } from '@/tw';
import { useAppAlert } from '@/components/app-alert-dialog';
import { AppBottomSheet } from '@/components/app-bottom-sheet';
import {
  MODERATION_REJECTION_PRESETS,
  POST_STATUS_COLORS,
  POST_STATUS_LABELS,
  buildModerationReviewRoute,
  getConfirmedPostContacts,
} from '@/features/community/post-display';
import { wasPostUnpublished } from '@/features/community/post-lifecycle';
import { PostDetailContent } from '@/features/community/components/post-detail-content';
import { PostContactsDetailSection } from '@/features/community/components/post-contacts-detail-section';
import {
  useBanPostAuthor,
  useModeratePost,
  usePostDetail,
} from '@/features/community/use-posts';
import { usePostRealtime } from '@/features/community/use-post-realtime';
import { buildModerationBannedUsersRoute } from '@/features/safety/safety-display';
import { useBannedUsers } from '@/features/safety/use-banned-users';
import { useAuxScreenReturnChain } from '@/lib/app-navigation';
import { getErrorMessage } from '@/lib/error-message';

const C = {
  background: '#0B0B0B',
  surface1: '#141417',
  mist: '#E4E4E4',
  dim: 'rgba(228,228,228,0.60)',
  faint: 'rgba(228,228,228,0.38)',
  hair: 'rgba(228,228,228,0.10)',
  warning: '#E0B15B',
  success: '#5BE0A6',
  danger: '#E8706F',
} as const;

const SCREEN_PADDING = 20;
const HEADER_BUTTON_SIZE = 44;
const REJECTION_NOTE_MAX_LENGTH = 300;

/** Why a post is back in the queue (community_posts.review_reason); `new` needs no chip. */
const REVIEW_REASON_LABELS: Record<string, string> = {
  resubmitted: 'Resubmitted',
  edited: 'Edited after publishing',
  reported: 'Re-queued by reports',
};

type ChecklistItemProps = {
  /** `manual` is a judgement call the app cannot verify for the moderator. */
  state: 'done' | 'todo' | 'manual';
  title: string;
  detail: string;
};

const CHECK_ICONS = {
  done: { name: 'checkmark-circle', color: C.success },
  todo: { name: 'ellipse-outline', color: C.warning },
  manual: { name: 'eye-outline', color: C.dim },
} as const;

function ChecklistItem({ state, title, detail }: ChecklistItemProps) {
  return (
    <View style={styles.checkItem}>
      <Ionicons name={CHECK_ICONS[state].name} size={20} color={CHECK_ICONS[state].color} />
      <View style={styles.checkText}>
        <Text style={styles.checkTitle}>{title}</Text>
        <Text style={styles.checkDetail}>{detail}</Text>
      </View>
    </View>
  );
}

export default function ModerationReviewScreen() {
  const insets = useSafeAreaInsets();
  const appAlert = useAppAlert();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const postId = useMemo(() => {
    const raw = params.id;
    if (Array.isArray(raw)) return raw[0] ?? null;
    return raw ?? null;
  }, [params.id]);
  const { goBack, pushWithCurrentAsReturn } = useAuxScreenReturnChain(
    buildModerationReviewRoute(postId ?? ''),
  );

  const detailQuery = usePostDetail(postId);
  usePostRealtime(postId);
  const moderatePost = useModeratePost();
  const banAuthor = useBanPostAuthor();
  const post = detailQuery.data;
  const isModerator = post?.isModerator === true;
  const bannedUsersQuery = useBannedUsers({ enabled: isModerator });

  const scrollRef = useRef<ScrollView>(null);
  const contactsOffset = useRef(0);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectPreset, setRejectPreset] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  const headerTop = insets.top + 16;
  const isAuthorBanned =
    post !== undefined &&
    (bannedUsersQuery.data ?? []).some((user) => user.user_id === post.author_id);
  const authorName = post?.author?.display_name ?? 'this author';

  const confirmedCount = post !== undefined ? getConfirmedPostContacts(post.contacts).length : 0;
  const totalContacts = post?.contacts.length ?? 0;
  const canApprove = confirmedCount > 0;
  const isDecidable = post?.status === 'pending_review' || post?.status === 'rejected';
  /** A published post can be taken down (approved -> rejected) with a reason. */
  const isLive = post?.status === 'approved';
  const isBusy = moderatePost.isPending;

  const rejectionReason = useMemo(() => {
    const note = rejectNote.trim();
    if (rejectPreset !== null && note.length > 0) return `${rejectPreset}. ${note}`;
    return rejectPreset ?? note;
  }, [rejectNote, rejectPreset]);

  function handleApprove(): void {
    if (post === undefined || isBusy) return;
    if (!canApprove) {
      // The bar already says what is missing; bring the organizer numbers into view.
      scrollRef.current?.scrollTo({ y: Math.max(0, contactsOffset.current - 16), animated: true });
      return;
    }
    moderatePost
      .mutateAsync({ postId: post.id, status: 'approved' })
      .then(() => {
        goBack();
        appAlert('Event published', `"${post.title}" is now visible to players.`);
      })
      .catch((error: unknown) => {
        appAlert('Could not approve', getErrorMessage(error, 'Try again in a moment.'));
      });
  }

  function handleReject(): void {
    if (post === undefined || isBusy || rejectionReason.length === 0) return;
    const unpublishing = post.status === 'approved';
    moderatePost
      .mutateAsync({ postId: post.id, status: 'rejected', rejectionReason })
      .then(() => {
        setRejectOpen(false);
        setRejectPreset(null);
        setRejectNote('');
        goBack();
        appAlert(
          unpublishing ? 'Event unpublished' : 'Event rejected',
          unpublishing
            ? 'Players can no longer see it. The author was notified with your reason and can fix it.'
            : 'The author was notified with your reason.',
        );
      })
      .catch((error: unknown) => {
        appAlert(
          unpublishing ? 'Could not unpublish' : 'Could not reject',
          getErrorMessage(error, 'Try again in a moment.'),
        );
      });
  }

  function handleBanToggle(): void {
    if (post === undefined) return;
    setMenuOpen(false);
    const banning = !isAuthorBanned;
    appAlert(
      banning ? 'Ban author' : 'Unban author',
      banning
        ? `Ban ${authorName} from the platform? Their matches are cancelled and open reports resolved.`
        : `Unban ${authorName}? They will be able to create matches and events again.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: banning ? 'Ban' : 'Unban',
          style: banning ? 'destructive' : 'default',
          onPress: () => {
            banAuthor
              .mutateAsync({ userId: post.author_id, banned: banning })
              .then(() => {
                appAlert(
                  banning ? 'Author banned' : 'Author unbanned',
                  banning
                    ? `${authorName} can no longer use the platform.`
                    : `${authorName} can use the platform again.`,
                );
              })
              .catch((error: unknown) => {
                appAlert('Action failed', getErrorMessage(error, 'Try again in a moment.'));
              });
          },
        },
      ],
    );
  }

  const backButton = (
    <Pressable
      onPress={goBack}
      style={[styles.headerButton, { top: headerTop, left: SCREEN_PADDING }]}
      className="rounded-xl bg-surface-1 border border-neutral/10 items-center justify-center"
      accessibilityRole="button"
      accessibilityLabel="Back to the review queue"
    >
      <Ionicons name="chevron-back" size={22} color={C.mist} />
    </Pressable>
  );

  if (detailQuery.isPending) {
    return (
      <View style={styles.root}>
        {backButton}
        <View style={styles.centerState}>
          <ActivityIndicator color={C.mist} />
        </View>
      </View>
    );
  }

  if (detailQuery.isError || post === undefined || !isModerator) {
    return (
      <View style={styles.root}>
        {backButton}
        <View style={styles.centerState}>
          <Text style={styles.stateText}>
            {post !== undefined && !isModerator
              ? 'Moderator access required.'
              : 'Could not load this event. It may have been removed.'}
          </Text>
          {detailQuery.isError ? (
            <Pressable onPress={() => void detailQuery.refetch()} style={styles.retryButton}>
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  }

  const statusColors = POST_STATUS_COLORS[post.status];

  const unconfirmedCount = totalContacts - confirmedCount;

  let barMessage: { text: string; color: string };
  if (post.status === 'approved' && unconfirmedCount > 0) {
    barMessage = {
      text: `Live. ${unconfirmedCount} number${
        unconfirmedCount === 1 ? '' : 's'
      } hidden from players until confirmed.`,
      color: C.warning,
    };
  } else if (!isDecidable) {
    barMessage = {
      text: `This event is ${POST_STATUS_LABELS[post.status].toLowerCase()}.`,
      color: C.dim,
    };
  } else if (!canApprove) {
    barMessage = {
      text: 'Confirm at least one organizer number to approve.',
      color: C.warning,
    };
  } else if (confirmedCount < totalContacts) {
    barMessage = {
      text: `Ready. ${totalContacts - confirmedCount} unconfirmed number${
        totalContacts - confirmedCount === 1 ? '' : 's'
      } will stay hidden from players.`,
      color: C.dim,
    };
  } else {
    barMessage = { text: 'Ready to publish.', color: C.success };
  }

  return (
    <View style={styles.root}>
      {backButton}
      <Pressable
        onPress={() => setMenuOpen(true)}
        style={[styles.headerButton, { top: headerTop, right: SCREEN_PADDING }]}
        className="rounded-xl bg-surface-1 border border-neutral/10 items-center justify-center"
        accessibilityRole="button"
        accessibilityLabel="More moderator actions"
      >
        <Ionicons name="ellipsis-horizontal" size={20} color={C.mist} />
      </Pressable>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingTop: headerTop, paddingBottom: insets.bottom + 168 }}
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
          headerAccessory={
            <View style={styles.metaBlock}>
              <View style={styles.metaChips}>
                <View style={[styles.chip, { backgroundColor: statusColors.bg }]}>
                  <Text style={[styles.chipText, { color: statusColors.fg }]}>
                    {POST_STATUS_LABELS[post.status]}
                  </Text>
                </View>
                {post.status === 'pending_review' &&
                REVIEW_REASON_LABELS[post.review_reason] !== undefined ? (
                  <View style={[styles.chip, { backgroundColor: 'rgba(224,177,91,0.12)' }]}>
                    <Text style={[styles.chipText, { color: C.warning }]}>
                      {REVIEW_REASON_LABELS[post.review_reason]}
                    </Text>
                  </View>
                ) : null}
                {post.report_count > 0 ? (
                  <View style={[styles.chip, { backgroundColor: 'rgba(232,112,111,0.12)' }]}>
                    <Text style={[styles.chipText, { color: C.danger }]}>
                      {post.report_count === 1 ? '1 report' : `${post.report_count} reports`}
                    </Text>
                  </View>
                ) : null}
                {isAuthorBanned ? (
                  <View style={[styles.chip, { backgroundColor: 'rgba(232,112,111,0.12)' }]}>
                    <Text style={[styles.chipText, { color: C.danger }]}>Author banned</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.metaText}>
                Submitted by {post.author?.display_name ?? 'a player'} ·{' '}
                {new Intl.DateTimeFormat(undefined, {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                  hourCycle: 'h23',
                }).format(new Date(post.created_at))}
              </Text>
              {post.status === 'rejected' && post.rejection_reason !== null ? (
                <Text style={styles.metaText}>
                  {wasPostUnpublished(post) ? 'Unpublished' : 'Rejected'}: {post.rejection_reason}
                </Text>
              ) : null}
            </View>
          }
        />

        <RNView style={styles.checklistWrap}>
          <Text style={styles.sectionLabel}>Before you approve</Text>
          <View style={styles.checklist}>
            <ChecklistItem
              state="manual"
              title="Read the event"
              detail="Title, date, venue and flyer describe a real padel event."
            />
            <View style={styles.checkDivider} />
            <ChecklistItem
              state={canApprove ? 'done' : 'todo'}
              title="Organizer reachable"
              detail={
                canApprove
                  ? `${confirmedCount} of ${totalContacts} number${totalContacts === 1 ? '' : 's'} confirmed.`
                  : 'Message a number below, then mark it as confirmed once they reply.'
              }
            />
          </View>
        </RNView>

        <RNView
          onLayout={(event) => {
            contactsOffset.current = event.nativeEvent.layout.y;
          }}
        >
          <PostContactsDetailSection post={post} />
        </RNView>
      </ScrollView>

      <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <Text
          style={[styles.barMessage, { color: barMessage.color }]}
          accessibilityLiveRegion="polite"
        >
          {barMessage.text}
        </Text>
        {isLive ? (
          <View style={styles.barButtons}>
            <Pressable
              onPress={() => setRejectOpen(true)}
              disabled={isBusy}
              style={[styles.rejectButton, styles.unpublishButton, isBusy ? styles.disabled : null]}
              accessibilityRole="button"
              accessibilityHint="Removes the event from the feed and asks for a reason"
            >
              <Ionicons name="eye-off-outline" size={18} color={C.danger} />
              <Text style={styles.rejectButtonText}>Unpublish event</Text>
            </Pressable>
          </View>
        ) : null}
        {isDecidable ? (
          <View style={styles.barButtons}>
            {post.status === 'pending_review' ? (
              <Pressable
                onPress={() => setRejectOpen(true)}
                disabled={isBusy}
                style={[styles.rejectButton, isBusy ? styles.disabled : null]}
                accessibilityRole="button"
              >
                <Text style={styles.rejectButtonText}>Reject</Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={handleApprove}
              disabled={isBusy}
              style={[
                styles.approveButton,
                !canApprove ? styles.approveButtonBlocked : null,
                isBusy ? styles.disabled : null,
              ]}
              accessibilityRole="button"
              accessibilityHint={
                canApprove ? undefined : 'Shows the organizer numbers that need confirmation'
              }
            >
              {isBusy ? (
                <ActivityIndicator color={C.mist} />
              ) : (
                <>
                  <Ionicons
                    name={canApprove ? 'checkmark' : 'arrow-down'}
                    size={18}
                    color={C.mist}
                  />
                  <Text style={styles.approveButtonText}>
                    {canApprove ? 'Approve and publish' : 'Verify organizer first'}
                  </Text>
                </>
              )}
            </Pressable>
          </View>
        ) : null}
      </View>

      <AppBottomSheet
        visible={rejectOpen}
        onClose={() => setRejectOpen(false)}
        title={isLive ? 'Why is it being taken down?' : 'Why is it rejected?'}
        showClose
        maxHeight="70%"
        keyboardAware
        footer={
          <Pressable
            onPress={handleReject}
            disabled={rejectionReason.length === 0 || isBusy}
            style={[
              styles.confirmRejectButton,
              rejectionReason.length === 0 || isBusy ? styles.disabled : null,
            ]}
            accessibilityRole="button"
          >
            <Text style={styles.confirmRejectText}>
              {isLive
                ? isBusy
                  ? 'Unpublishing…'
                  : 'Unpublish and notify author'
                : isBusy
                  ? 'Rejecting…'
                  : 'Reject and notify author'}
            </Text>
          </Pressable>
        }
      >
        <Text style={styles.sheetHint}>
          {isLive
            ? 'The event leaves the feed right away. The author sees this reason and can edit it to send it back for review.'
            : 'The author sees this reason and can fix the event.'}
        </Text>
        <View style={styles.presetList} accessibilityRole="radiogroup">
          {MODERATION_REJECTION_PRESETS.map((preset) => {
            const selected = rejectPreset === preset;
            return (
              <Pressable
                key={preset}
                onPress={() => setRejectPreset(selected ? null : preset)}
                style={[styles.preset, selected ? styles.presetSelected : null]}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
              >
                <Ionicons
                  name={selected ? 'radio-button-on' : 'radio-button-off'}
                  size={18}
                  color={selected ? C.mist : C.faint}
                />
                <Text style={[styles.presetText, selected ? styles.presetTextSelected : null]}>
                  {preset}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <TextInput
          value={rejectNote}
          onChangeText={setRejectNote}
          placeholder="Add a note for the author (optional)"
          placeholderTextColor={C.faint}
          multiline
          maxLength={REJECTION_NOTE_MAX_LENGTH}
          textAlignVertical="top"
          style={styles.noteInput}
        />
        <RNView style={styles.sheetSpacer} />
      </AppBottomSheet>

      <AppBottomSheet
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        title="Moderator actions"
        maxHeight="34%"
      >
        <Pressable onPress={handleBanToggle} style={styles.menuRow} accessibilityRole="button">
          <Ionicons
            name={isAuthorBanned ? 'person-add-outline' : 'ban-outline'}
            size={20}
            color={isAuthorBanned ? C.mist : C.danger}
          />
          <Text style={[styles.menuText, isAuthorBanned ? null : { color: C.danger }]}>
            {isAuthorBanned ? 'Unban author' : 'Ban author'}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => {
            setMenuOpen(false);
            pushWithCurrentAsReturn(buildModerationBannedUsersRoute());
          }}
          style={styles.menuRow}
          accessibilityRole="button"
        >
          <Ionicons name="people-outline" size={20} color={C.mist} />
          <Text style={styles.menuText}>Manage banned users</Text>
        </Pressable>
      </AppBottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: C.background,
  },
  headerButton: {
    position: 'absolute',
    zIndex: 10,
    width: HEADER_BUTTON_SIZE,
    height: HEADER_BUTTON_SIZE,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  stateText: {
    color: C.dim,
    fontFamily: 'Hanken Grotesk',
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
  },
  retryButton: {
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
  metaBlock: {
    paddingHorizontal: SCREEN_PADDING,
    marginTop: 12,
    gap: 6,
  },
  metaChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  chipText: {
    fontFamily: 'Space Mono',
    fontSize: 9.5,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  metaText: {
    color: C.dim,
    fontFamily: 'Hanken Grotesk',
    fontSize: 13,
    lineHeight: 18,
  },
  checklistWrap: {
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: 28,
    gap: 10,
  },
  sectionLabel: {
    fontFamily: 'Space Mono',
    fontSize: 10.5,
    letterSpacing: 1.3,
    textTransform: 'uppercase',
    color: C.faint,
  },
  checklist: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.hair,
    backgroundColor: C.surface1,
    paddingHorizontal: 14,
  },
  checkItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 14,
  },
  checkDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: C.hair,
  },
  checkText: {
    flex: 1,
    gap: 2,
  },
  checkTitle: {
    color: C.mist,
    fontFamily: 'HankenGrotesk-Bold',
    fontSize: 15,
  },
  checkDetail: {
    color: C.dim,
    fontFamily: 'Hanken Grotesk',
    fontSize: 13,
    lineHeight: 18,
  },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: 12,
    gap: 10,
    backgroundColor: 'rgba(11,11,11,0.96)',
    borderTopWidth: 1,
    borderTopColor: C.hair,
  },
  barMessage: {
    fontFamily: 'Hanken Grotesk',
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  barButtons: {
    flexDirection: 'row',
    gap: 10,
  },
  rejectButton: {
    height: 54,
    paddingHorizontal: 22,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(232,112,111,0.35)',
    backgroundColor: 'rgba(232,112,111,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  unpublishButton: {
    flex: 1,
    flexDirection: 'row',
    gap: 8,
  },
  rejectButtonText: {
    color: C.danger,
    fontFamily: 'HankenGrotesk-Bold',
    fontSize: 15,
  },
  approveButton: {
    flex: 1,
    height: 54,
    borderRadius: 16,
    backgroundColor: '#1E6B4C',
    borderWidth: 1,
    borderColor: 'rgba(91,224,166,0.45)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  approveButtonBlocked: {
    backgroundColor: C.surface1,
    borderColor: 'rgba(224,177,91,0.40)',
  },
  approveButtonText: {
    color: C.mist,
    fontFamily: 'HankenGrotesk-Bold',
    fontSize: 15,
  },
  disabled: {
    opacity: 0.5,
  },
  sheetHint: {
    color: C.dim,
    fontFamily: 'Hanken Grotesk',
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 12,
  },
  presetList: {
    gap: 8,
  },
  preset: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.hair,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  presetSelected: {
    borderColor: '#5E70B8',
    backgroundColor: 'rgba(43,57,109,0.45)',
  },
  presetText: {
    flex: 1,
    color: C.dim,
    fontFamily: 'Hanken Grotesk',
    fontSize: 14,
  },
  presetTextSelected: {
    color: C.mist,
    fontFamily: 'HankenGrotesk-Bold',
  },
  noteInput: {
    marginTop: 12,
    minHeight: 84,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.hair,
    padding: 12,
    color: C.mist,
    fontFamily: 'Hanken Grotesk',
    fontSize: 14,
  },
  sheetSpacer: {
    height: 96,
  },
  confirmRejectButton: {
    height: 50,
    borderRadius: 14,
    backgroundColor: 'rgba(232,112,111,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(232,112,111,0.40)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmRejectText: {
    color: C.danger,
    fontFamily: 'HankenGrotesk-Bold',
    fontSize: 15,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    height: 52,
  },
  menuText: {
    color: C.mist,
    fontFamily: 'HankenGrotesk-Bold',
    fontSize: 15,
  },
});
