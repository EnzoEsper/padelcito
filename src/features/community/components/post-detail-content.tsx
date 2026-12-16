import { useState, type ReactNode } from 'react';
import { StyleSheet, View as RNView } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, Text, View } from '@/tw';
import {
  formatPostDistanceKm,
  formatPostEventSchedule,
  formatPostFee,
  formatPostTypeLine,
  formatRegistrationDeadline,
  postHasEventTime,
} from '@/features/community/post-display';
import { PostEventDetailSections } from '@/features/community/components/post-event-detail-sections';
import { PostFlyerImage } from '@/features/community/components/post-flyer-image';
import { PostImageViewer } from '@/features/community/components/post-image-viewer';
import { buildPostImageUrl } from '@/lib/post-storage';
import type { PostSummary } from '@/features/community/use-posts';

const C = {
  mist: '#E4E4E4',
  dim: 'rgba(228,228,228,0.60)',
  faint: 'rgba(228,228,228,0.38)',
  hair: 'rgba(228,228,228,0.10)',
  surface1: '#141417',
  surface3: '#232429',
} as const;

/** Space the floating back button takes on a full screen (button + gap). */
const BACK_BUTTON_INSET = 56;
const BACK_BUTTON_HEIGHT = 44;

type PostDetailContentProps = {
  post: PostSummary;
  localFlyerUri?: string | null;
  distanceM?: number;
  /** `screen` leaves room for the floating back button; `preview` is embedded in a card. */
  variant?: 'screen' | 'preview';
  horizontalPadding?: number;
  /** Rendered under the title, e.g. a moderation status banner. */
  headerAccessory?: ReactNode;
};

type InfoRowProps = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  hint?: string | null;
  isLast?: boolean;
};

function InfoRow({ icon, label, value, hint = null, isLast = false }: InfoRowProps) {
  return (
    <View style={[styles.infoRow, isLast ? null : styles.infoRowDivider]}>
      <View style={styles.infoIcon}>
        <Ionicons name={icon} size={18} color={C.dim} />
      </View>
      <View style={styles.infoText}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={styles.infoValue}>{value}</Text>
        {hint !== null && hint.length > 0 ? <Text style={styles.infoHint}>{hint}</Text> : null}
      </View>
    </View>
  );
}

/** Body of an event page, shared by the live screen, the moderator review and the preview. */
export function PostDetailContent({
  post,
  localFlyerUri = null,
  distanceM,
  variant = 'screen',
  horizontalPadding = 20,
  headerAccessory,
}: PostDetailContentProps) {
  const [viewerOpen, setViewerOpen] = useState(false);
  const remoteImageUrl = buildPostImageUrl(post.image_path);
  const hasLocalFlyer = localFlyerUri !== null && localFlyerUri.length > 0;
  const flyerUri = hasLocalFlyer ? localFlyerUri : remoteImageUrl;
  const isScreen = variant === 'screen';
  const padded = { paddingHorizontal: horizontalPadding };

  const scheduleLabel = formatPostEventSchedule(
    post.event_start,
    post.event_end,
    postHasEventTime(post),
  );
  const feeLabel = formatPostFee(post.entry_fee, post.fee_unit, post.divisions.length > 0);
  const deadlineLabel = formatRegistrationDeadline(post.registration_deadline);
  const hasEntryRow = feeLabel !== null || deadlineLabel !== null;

  const venueTitle = post.venue_name ?? post.formatted_address ?? 'See the flyer for the venue';
  const venueHints: string[] = [];
  if (post.venue_name !== null && post.formatted_address !== null) {
    venueHints.push(post.formatted_address);
  }
  const distanceLabel = formatPostDistanceKm(distanceM);
  if (distanceLabel !== null) {
    venueHints.push(`${distanceLabel} away`);
  }

  return (
    <RNView>
      <RNView
        style={[
          padded,
          isScreen
            ? { height: BACK_BUTTON_HEIGHT, justifyContent: 'center', marginBottom: 6 }
            : { paddingTop: 16, marginBottom: 6 },
        ]}
      >
        <Text
          className="font-mono text-[10.5px] tracking-[1.5px] uppercase text-neutral/45"
          style={isScreen ? { paddingLeft: BACK_BUTTON_INSET } : null}
          numberOfLines={1}
        >
          {formatPostTypeLine(post.type, post.subtype, post.subtype_note)}
        </Text>
      </RNView>

      <Text
        className={`font-grotesk font-extrabold text-neutral ${isScreen ? 'text-[28px]' : 'text-[22px]'}`}
        style={[padded, { letterSpacing: -0.7 }]}
      >
        {post.title}
      </Text>

      {headerAccessory !== undefined ? headerAccessory : null}

      {flyerUri !== null ? (
        <RNView style={[padded, { marginTop: 16 }]}>
          {hasLocalFlyer ? (
            <Pressable
              onPress={() => setViewerOpen(true)}
              style={styles.localHero}
              accessibilityRole="button"
              accessibilityLabel="View full image"
            >
              <Image source={{ uri: flyerUri }} style={styles.localHeroImage} contentFit="contain" />
            </Pressable>
          ) : (
            <PostFlyerImage uri={flyerUri} variant="hero" onPress={() => setViewerOpen(true)} />
          )}
          <PostImageViewer visible={viewerOpen} uri={flyerUri} onClose={() => setViewerOpen(false)} />
        </RNView>
      ) : null}

      <RNView style={[padded, { marginTop: 16 }]}>
        <View style={styles.infoCard}>
          <InfoRow icon="calendar-outline" label="When" value={scheduleLabel} />
          <InfoRow
            icon="location-outline"
            label="Where"
            value={venueTitle}
            hint={venueHints.join(' · ')}
            isLast={!hasEntryRow}
          />
          {hasEntryRow ? (
            <InfoRow
              icon="ticket-outline"
              label="Entry"
              value={feeLabel ?? 'Ask the organizer'}
              hint={deadlineLabel !== null ? `Registration closes ${deadlineLabel}` : null}
              isLast
            />
          ) : null}
        </View>
      </RNView>

      {post.description !== null && post.description.length > 0 ? (
        <View style={[styles.section, padded]}>
          <Text style={styles.sectionLabel}>About</Text>
          <Text style={styles.sectionBody}>{post.description}</Text>
        </View>
      ) : null}

      <PostEventDetailSections post={post} horizontalPadding={horizontalPadding} />
    </RNView>
  );
}

const styles = StyleSheet.create({
  infoCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.hair,
    backgroundColor: C.surface1,
    paddingHorizontal: 14,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 14,
  },
  infoRowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.hair,
  },
  infoIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: C.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoText: {
    flex: 1,
    gap: 2,
  },
  infoLabel: {
    color: C.faint,
    fontFamily: 'Space Mono',
    fontSize: 10,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  infoValue: {
    color: C.mist,
    fontFamily: 'HankenGrotesk-Bold',
    fontSize: 15,
    lineHeight: 21,
  },
  infoHint: {
    color: C.dim,
    fontFamily: 'Hanken Grotesk',
    fontSize: 13,
    lineHeight: 18,
  },
  section: {
    paddingTop: 24,
    gap: 10,
  },
  sectionLabel: {
    color: C.faint,
    fontFamily: 'Space Mono',
    fontSize: 10.5,
    letterSpacing: 1.3,
    textTransform: 'uppercase',
  },
  sectionBody: {
    color: C.dim,
    fontFamily: 'Hanken Grotesk',
    fontSize: 15,
    lineHeight: 22,
  },
  localHero: {
    width: '100%',
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: C.surface1,
    borderWidth: 1,
    borderColor: C.hair,
  },
  localHeroImage: {
    width: '100%',
    height: 260,
  },
});
