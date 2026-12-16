import { memo } from 'react';
import { StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, View, Text } from '@/tw';
import { CachedRemoteImage } from '@/components/cached-remote-image';
import {
  POST_STATUS_COLORS,
  POST_STATUS_LABELS,
  POST_TAG_LABELS,
  formatDivision,
  formatPostDateBadge,
  formatPostDistanceKm,
  formatPostEventSchedule,
  formatPostFeeShort,
  formatPostTypeLine,
  hasConfirmedOrganizerContact,
  postHasEventTime,
  type CommunityPostType,
} from '@/features/community/post-display';
import { wasPostUnpublished } from '@/features/community/post-lifecycle';
import { buildPostImageUrl } from '@/lib/post-storage';
import type { PostSummary } from '@/features/community/use-posts';

const C = {
  surface1: '#141417',
  surface2: '#1B1C21',
  surface3: '#232429',
  primary: '#2B396D',
  blueMid: '#5E70B8',
  blueHi: '#8FA0E8',
  mist: '#E4E4E4',
  dim: 'rgba(228,228,228,0.60)',
  faint: 'rgba(228,228,228,0.38)',
  hair: 'rgba(228,228,228,0.10)',
  success: '#5BE0A6',
} as const;

const TYPE_ICONS: Record<CommunityPostType, keyof typeof Ionicons.glyphMap> = {
  tournament: 'trophy-outline',
  social: 'people-outline',
  league: 'ribbon-outline',
  training: 'school-outline',
  special_event: 'sparkles-outline',
};

const MAX_DIVISION_CHIPS = 3;

type PostSummaryCardProps = {
  post: PostSummary;
  onPress?: () => void;
  showStatus?: boolean;
  /** Local flyer file, used by the create-post preview before upload. */
  localFlyerUri?: string | null;
  /** Organizer name for previews, where the post has no hydrated author yet. */
  authorNameOverride?: string | null;
  /** Adds the feed's side margins; turn off inside an already padded container. */
  inset?: boolean;
};

export const PostSummaryCard = memo(function PostSummaryCard({
  post,
  onPress,
  showStatus = false,
  localFlyerUri = null,
  authorNameOverride = null,
  inset = true,
}: PostSummaryCardProps) {
  const imageUrl = buildPostImageUrl(post.image_path);
  const hasLocalFlyer = localFlyerUri !== null && localFlyerUri.length > 0;
  const hasFlyer = hasLocalFlyer || imageUrl !== null;
  const distanceLabel = formatPostDistanceKm(post.distanceM);
  const scheduleLabel = formatPostEventSchedule(
    post.event_start,
    post.event_end,
    postHasEventTime(post),
  );
  const dateBadge = formatPostDateBadge(post.event_start);
  const verified = hasConfirmedOrganizerContact(post.contacts);
  const statusColors = POST_STATUS_COLORS[post.status];
  const typeLine = formatPostTypeLine(post.type, post.subtype, post.subtype_note);
  const feeLabel = formatPostFeeShort(post.entry_fee);
  const venueLabel = post.venue_name ?? post.formatted_address;
  const divisionChips = post.divisions.slice(0, MAX_DIVISION_CHIPS);
  const hiddenDivisions = post.divisions.length - divisionChips.length;
  const highlightTags = post.tags.slice(0, 2);
  const authorName = authorNameOverride ?? post.author?.display_name ?? 'Organizer';
  // Disclose resurfaced / changed live posts (renewal wins: it is why the card moved up).
  const lifecycleNote =
    post.status !== 'approved'
      ? null
      : post.bumped_at !== null
        ? 'Renewed'
        : post.edited_at !== null
          ? 'Edited'
          : null;

  const typeChip = (
    <View style={[styles.typeChip, hasFlyer ? styles.typeChipOnImage : null]}>
      <Ionicons name={TYPE_ICONS[post.type]} size={12} color={hasFlyer ? C.mist : C.blueHi} />
      <Text
        style={[styles.typeChipText, hasFlyer ? styles.typeChipTextOnImage : null]}
        numberOfLines={1}
      >
        {typeLine}
      </Text>
    </View>
  );

  const statusChip = showStatus ? (
    <View style={[styles.statusChip, { backgroundColor: statusColors.bg }]}>
      <Text style={[styles.statusChipText, { color: statusColors.fg }]}>
        {wasPostUnpublished(post) ? 'Unpublished' : POST_STATUS_LABELS[post.status]}
      </Text>
    </View>
  ) : null;

  return (
    <Pressable
      onPress={onPress}
      disabled={onPress === undefined}
      style={[styles.card, inset ? styles.cardInset : null]}
      accessibilityRole={onPress !== undefined ? 'button' : undefined}
      accessibilityLabel={`${typeLine}. ${post.title}. ${scheduleLabel}${
        venueLabel !== null ? `. ${venueLabel}` : ''
      }`}
    >
      {hasFlyer ? (
        <View style={styles.imageWrap}>
          {hasLocalFlyer ? (
            <Image source={{ uri: localFlyerUri }} style={styles.image} contentFit="cover" />
          ) : imageUrl !== null ? (
            <CachedRemoteImage uri={imageUrl} style={styles.image} contentFit="cover" />
          ) : null}
          <LinearGradient
            colors={['rgba(11,11,11,0)', 'rgba(11,11,11,0.78)']}
            style={styles.imageFade}
            pointerEvents="none"
          />
          <View style={styles.imageOverlayRow}>
            {typeChip}
            {statusChip}
          </View>
        </View>
      ) : null}

      <View style={styles.body}>
        {!hasFlyer ? (
          <View style={styles.chipRow}>
            {typeChip}
            {statusChip}
          </View>
        ) : null}

        <View style={styles.headRow}>
          <View style={styles.dateBadge}>
            {dateBadge !== null ? (
              <>
                <Text style={styles.dateBadgeMonth}>{dateBadge.month}</Text>
                <Text style={styles.dateBadgeDay}>{dateBadge.day}</Text>
              </>
            ) : (
              <>
                <Ionicons name="calendar-outline" size={16} color={C.dim} />
                <Text style={styles.dateBadgeMonth}>TBD</Text>
              </>
            )}
          </View>
          <View style={styles.headText}>
            <Text style={styles.title} numberOfLines={2}>
              {post.title}
            </Text>
            <Text style={styles.schedule} numberOfLines={1}>
              {scheduleLabel}
            </Text>
          </View>
        </View>

        {venueLabel !== null || distanceLabel !== null ? (
          <View style={styles.metaRow}>
            <Ionicons name="location-outline" size={14} color={C.faint} />
            <Text style={styles.metaText} numberOfLines={1}>
              {venueLabel ?? 'Location on the event page'}
            </Text>
            {distanceLabel !== null ? (
              <Text style={styles.distanceText}>{distanceLabel}</Text>
            ) : null}
          </View>
        ) : null}

        {divisionChips.length > 0 || feeLabel !== null || highlightTags.length > 0 ? (
          <View style={styles.chipRow}>
            {feeLabel !== null ? (
              <View style={[styles.chip, post.entry_fee === 0 ? styles.chipFree : styles.chipFee]}>
                <Text
                  style={[
                    styles.chipText,
                    post.entry_fee === 0 ? styles.chipFreeText : styles.chipFeeText,
                  ]}
                >
                  {feeLabel}
                </Text>
              </View>
            ) : null}
            {divisionChips.map((division) => (
              <View key={division.id} style={styles.chip}>
                <Text style={styles.chipText} numberOfLines={1}>
                  {formatDivision(division)}
                </Text>
              </View>
            ))}
            {hiddenDivisions > 0 ? (
              <View style={styles.chip}>
                <Text style={styles.chipText}>+{hiddenDivisions}</Text>
              </View>
            ) : null}
            {divisionChips.length === 0
              ? highlightTags.map((tag) => (
                  <View key={tag} style={styles.chip}>
                    <Text style={styles.chipText}>{POST_TAG_LABELS[tag]}</Text>
                  </View>
                ))
              : null}
          </View>
        ) : null}

        <View style={styles.footerRow}>
          <Text style={styles.author} numberOfLines={1}>
            By {authorName}
            {lifecycleNote !== null ? ` · ${lifecycleNote}` : ''}
          </Text>
          {verified ? (
            <View style={styles.verifiedChip}>
              <Ionicons name="shield-checkmark" size={12} color={C.success} />
              <Text style={styles.verifiedText}>Verified</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: C.surface1,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.hair,
    marginBottom: 12,
    overflow: 'hidden',
  },
  cardInset: {
    marginHorizontal: 20,
  },
  imageWrap: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: C.surface2,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  imageFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '55%',
  },
  imageOverlayRow: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  body: {
    padding: 14,
    gap: 12,
  },
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(94,112,184,0.18)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    flexShrink: 1,
  },
  typeChipOnImage: {
    backgroundColor: 'rgba(11,11,11,0.62)',
    borderWidth: 1,
    borderColor: 'rgba(228,228,228,0.16)',
  },
  typeChipText: {
    color: C.blueHi,
    fontFamily: 'Space Mono',
    fontSize: 10,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    flexShrink: 1,
  },
  typeChipTextOnImage: {
    color: C.mist,
  },
  statusChip: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  statusChipText: {
    fontFamily: 'Space Mono',
    fontSize: 9.5,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  dateBadge: {
    width: 48,
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: C.surface3,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    gap: 1,
  },
  dateBadgeMonth: {
    color: C.blueHi,
    fontFamily: 'SpaceMono-Bold',
    fontSize: 9.5,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  dateBadgeDay: {
    color: C.mist,
    fontFamily: 'HankenGrotesk-ExtraBold',
    fontSize: 20,
    lineHeight: 24,
    letterSpacing: -0.5,
  },
  headText: {
    flex: 1,
    gap: 3,
  },
  title: {
    color: C.mist,
    fontFamily: 'HankenGrotesk-ExtraBold',
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: -0.3,
  },
  schedule: {
    color: C.dim,
    fontFamily: 'Hanken Grotesk',
    fontSize: 13,
    lineHeight: 18,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    flex: 1,
    color: C.dim,
    fontFamily: 'Hanken Grotesk',
    fontSize: 13,
  },
  distanceText: {
    color: C.faint,
    fontFamily: 'Space Mono',
    fontSize: 10,
    letterSpacing: 0.5,
  },
  chip: {
    borderRadius: 8,
    backgroundColor: C.surface2,
    borderWidth: 1,
    borderColor: C.hair,
    paddingHorizontal: 8,
    paddingVertical: 4,
    maxWidth: '100%',
  },
  chipText: {
    color: C.dim,
    fontFamily: 'HankenGrotesk-Medium',
    fontSize: 12,
  },
  chipFee: {
    backgroundColor: 'rgba(94,112,184,0.16)',
    borderColor: 'rgba(94,112,184,0.30)',
  },
  chipFeeText: {
    color: C.mist,
    fontFamily: 'HankenGrotesk-Bold',
  },
  chipFree: {
    backgroundColor: 'rgba(91,224,166,0.12)',
    borderColor: 'rgba(91,224,166,0.28)',
  },
  chipFreeText: {
    color: C.success,
    fontFamily: 'HankenGrotesk-Bold',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: C.hair,
  },
  author: {
    color: C.faint,
    fontFamily: 'Hanken Grotesk',
    fontSize: 12,
    flex: 1,
  },
  verifiedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  verifiedText: {
    color: C.success,
    fontFamily: 'Space Mono',
    fontSize: 9.5,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
});
