import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, Text, View } from '@/tw';
import { useAppAlert } from '@/components/app-alert-dialog';
import { canEditPost, getBumpEligibility } from '@/features/community/post-lifecycle';
import { useBumpPost, type PostSummary } from '@/features/community/use-posts';

const C = {
  mist: '#E4E4E4',
  hair: 'rgba(228,228,228,0.10)',
  surface1: '#141417',
  accent: '#8FA0E8',
} as const;

const CLOCK_TICK_MS = 60_000;

/** Re-renders every minute so "Renew post" shows up as soon as it becomes available. */
function useMinuteClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), CLOCK_TICK_MS);
    return () => clearInterval(id);
  }, []);
  return now;
}

type PostAuthorActionsProps = {
  post: PostSummary;
  onEdit: () => void;
  /** `footer`: full-width buttons (post detail). `compact`: inline row under a card. */
  variant?: 'footer' | 'compact';
};

/**
 * Author-only Edit + Renew actions. "Renew post" (backed by bump_community_post) appears only
 * while the post can be renewed; otherwise it is simply not shown.
 */
export function PostAuthorActions({ post, onEdit, variant = 'footer' }: PostAuthorActionsProps) {
  const appAlert = useAppAlert();
  const renewPost = useBumpPost();
  const now = useMinuteClock();

  const editable = canEditPost(post, now);
  const canRenew = getBumpEligibility(post, now).canBump;
  if (!editable && !canRenew) return null;

  const editLabel = post.status === 'rejected' ? 'Edit and resubmit' : 'Edit event';

  function handleRenew(): void {
    if (renewPost.isPending) return;
    renewPost
      .mutateAsync(post.id)
      .then(() => {
        appAlert('Post renewed', 'Your event is back at the top of Recently posted.');
      })
      .catch(() => {
        appAlert('Could not renew', 'This post cannot be renewed right now.');
      });
  }

  if (variant === 'compact') {
    return (
      <View style={styles.compactRow}>
        {editable ? (
          <Pressable
            onPress={onEdit}
            accessibilityRole="button"
            style={styles.compactButton}
            className="active:opacity-70"
          >
            <Ionicons name="create-outline" size={15} color={C.accent} />
            <Text style={styles.compactText}>{editLabel}</Text>
          </Pressable>
        ) : null}
        {canRenew ? (
          <Pressable
            onPress={handleRenew}
            disabled={renewPost.isPending}
            accessibilityRole="button"
            accessibilityHint="Moves your event back to the top of Recently posted"
            style={[styles.compactButton, renewPost.isPending ? styles.disabled : null]}
            className="active:opacity-70"
          >
            <Ionicons name="refresh-outline" size={15} color={C.accent} />
            <Text style={styles.compactText}>Renew post</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.footerGroup}>
      {canRenew ? (
        <Pressable
          onPress={handleRenew}
          disabled={renewPost.isPending}
          style={[styles.button, styles.renewButton, renewPost.isPending ? styles.disabled : null]}
          accessibilityRole="button"
          accessibilityHint="Moves your event back to the top of Recently posted"
        >
          {renewPost.isPending ? (
            <ActivityIndicator color={C.mist} />
          ) : (
            <>
              <Ionicons name="refresh-outline" size={17} color={C.mist} />
              <Text style={styles.buttonText}>Renew post</Text>
            </>
          )}
        </Pressable>
      ) : null}
      {editable ? (
        <Pressable onPress={onEdit} style={styles.button} accessibilityRole="button">
          <Ionicons name="create-outline" size={17} color={C.mist} />
          <Text style={styles.buttonText}>{editLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  footerGroup: {
    gap: 10,
  },
  button: {
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.hair,
    backgroundColor: C.surface1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  renewButton: {
    backgroundColor: '#2B396D',
    borderColor: '#5E70B8',
  },
  buttonText: {
    color: C.mist,
    fontFamily: 'Hanken Grotesk',
    fontSize: 14,
    fontWeight: '600',
  },
  disabled: {
    opacity: 0.5,
  },
  compactRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
    paddingHorizontal: 24,
    marginTop: -6,
    marginBottom: 14,
  },
  compactButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 32,
  },
  compactText: {
    color: C.accent,
    fontFamily: 'Hanken Grotesk',
    fontSize: 13,
    fontWeight: '600',
  },
});
