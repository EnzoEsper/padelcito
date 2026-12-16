import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Pressable, View, Text } from '@/tw';
import {
  POST_TAG_LABELS,
  TAG_GROUPS,
  formatDivision,
  formatScoring,
} from '@/features/community/post-display';
import { PostFlyerImage } from '@/features/community/components/post-flyer-image';
import { PostImageViewer } from '@/features/community/components/post-image-viewer';
import { buildPostImageUrl } from '@/lib/post-storage';
import type { PostSummary } from '@/features/community/use-posts';

const C = {
  mist: '#E4E4E4',
  dim: 'rgba(228,228,228,0.60)',
  faint: 'rgba(228,228,228,0.38)',
  hair: 'rgba(228,228,228,0.10)',
  surface2: '#1B1C21',
} as const;

type PostEventDetailSectionsProps = {
  post: PostSummary;
  horizontalPadding?: number;
};

/** Categories, match rules and inclusions of an event page; renders nothing when all are empty. */
export function PostEventDetailSections({
  post,
  horizontalPadding = 20,
}: PostEventDetailSectionsProps) {
  const [rulesViewerUri, setRulesViewerUri] = useState<string | null>(null);

  const scoringLine = formatScoring(
    post.scoring_format,
    post.golden_point,
    post.guaranteed_matches,
  );
  const rulesImageUrls = post.rules_image_paths
    .map((path) => buildPostImageUrl(path))
    .filter((url): url is string => url !== null);

  const hasTags = post.tags.length > 0;
  const hasDivisions = post.divisions.length > 0;
  const hasRulesNote = post.rules_note !== null && post.rules_note.length > 0;
  const hasRules = scoringLine !== null || hasRulesNote || rulesImageUrls.length > 0;

  if (!hasDivisions && !hasRules && !hasTags) {
    return null;
  }

  const sectionStyle = [styles.section, { paddingHorizontal: horizontalPadding }];

  return (
    <>
      {hasDivisions ? (
        <View style={sectionStyle}>
          <Text style={styles.sectionLabel}>Categories</Text>
          <View style={styles.chipWrap}>
            {post.divisions.map((division) => (
              <View key={division.id} style={styles.chip}>
                <Text style={styles.chipText}>{formatDivision(division)}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {hasRules ? (
        <View style={sectionStyle}>
          <Text style={styles.sectionLabel}>Match rules</Text>
          {scoringLine !== null ? <Text style={styles.sectionValue}>{scoringLine}</Text> : null}
          {hasRulesNote ? <Text style={styles.sectionBody}>{post.rules_note}</Text> : null}
          {rulesImageUrls.length > 0 ? (
            <View style={styles.rulesRow}>
              {rulesImageUrls.map((uri) => (
                <Pressable key={uri} onPress={() => setRulesViewerUri(uri)} style={styles.rulesThumb}>
                  <PostFlyerImage
                    uri={uri}
                    variant="preview"
                    onPress={() => setRulesViewerUri(uri)}
                  />
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {hasTags ? (
        <View style={sectionStyle}>
          <Text style={styles.sectionLabel}>What&apos;s included</Text>
          {TAG_GROUPS.map((group) => {
            const activeTags = group.tags.filter((tag) => post.tags.includes(tag));
            if (activeTags.length === 0) return null;
            return (
              <View key={group.id} style={styles.tagGroup}>
                <Text style={styles.tagGroupLabel}>{group.label}</Text>
                <View style={styles.chipWrap}>
                  {activeTags.map((tag) => (
                    <View key={tag} style={styles.chip}>
                      <Text style={styles.chipText}>{POST_TAG_LABELS[tag]}</Text>
                    </View>
                  ))}
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      {rulesViewerUri !== null ? (
        <PostImageViewer
          visible
          uri={rulesViewerUri}
          onClose={() => setRulesViewerUri(null)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  section: {
    paddingTop: 24,
    gap: 10,
  },
  sectionLabel: {
    fontFamily: 'Space Mono',
    fontSize: 10.5,
    letterSpacing: 1.3,
    textTransform: 'uppercase',
    color: C.faint,
  },
  sectionValue: {
    fontFamily: 'HankenGrotesk-Bold',
    fontSize: 15,
    lineHeight: 21,
    color: C.mist,
  },
  sectionBody: {
    fontFamily: 'Hanken Grotesk',
    fontSize: 14,
    lineHeight: 21,
    color: C.dim,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    borderRadius: 10,
    backgroundColor: C.surface2,
    borderWidth: 1,
    borderColor: C.hair,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chipText: {
    fontFamily: 'HankenGrotesk-Medium',
    fontSize: 13,
    color: C.mist,
  },
  rulesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  rulesThumb: {
    width: 96,
    height: 96,
    borderRadius: 12,
    overflow: 'hidden',
  },
  tagGroup: {
    gap: 8,
  },
  tagGroupLabel: {
    fontFamily: 'Hanken Grotesk',
    fontSize: 13,
    color: C.dim,
  },
});
