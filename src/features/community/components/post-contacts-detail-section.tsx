import type { ReactNode } from 'react';
import { Linking, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, View, Text } from '@/tw';
import { useAppAlert } from '@/components/app-alert-dialog';
import {
  getConfirmedPostContacts,
  organizerContactName,
  sortPostContacts,
  type CommunityPostContactRow,
} from '@/features/community/post-display';
import { formatArgentinaWhatsAppNational } from '@/lib/argentina-whatsapp-phone';
import {
  buildOrganizerVerificationUrl,
  buildPostWhatsAppUrl,
  type PostWhatsAppContext,
} from '@/features/community/post-whatsapp';
import { useRemovePostContact, useSetContactConfirmed } from '@/features/community/use-posts';
import { getErrorMessage } from '@/lib/error-message';
import type { PostDetail } from '@/features/community/use-posts';

const C = {
  mist: '#E4E4E4',
  dim: 'rgba(228,228,228,0.60)',
  faint: 'rgba(228,228,228,0.38)',
  hair: 'rgba(228,228,228,0.10)',
  surface1: '#141417',
  surface3: '#232429',
  success: '#5BE0A6',
  warning: '#E0B15B',
  danger: '#E8706F',
  blueHi: '#8FA0E8',
} as const;

function toWhatsAppContext(post: PostDetail): PostWhatsAppContext {
  return {
    title: post.title,
    venue_name: post.venue_name,
    type: post.type,
    event_start: post.event_start,
    event_end: post.event_end,
    event_start_has_time: post.event_start_has_time,
  };
}

function contactName(contact: CommunityPostContactRow, authorName: string | null): string {
  return organizerContactName(contact, authorName) ?? 'Organizer';
}

type ContactStatus = { text: string; tone: 'success' | 'warning' };

/** How a contact reads to the author and moderators; players never see unconfirmed rows. */
function contactStatus(contact: CommunityPostContactRow): ContactStatus {
  if (contact.confirmed_at === null) {
    return { text: 'Hidden from players · awaiting verification', tone: 'warning' };
  }
  if (contact.is_author_phone && contact.confirmed_by === null) {
    return { text: 'Verified by WhatsApp code · visible to players', tone: 'success' };
  }
  return { text: 'Confirmed by a moderator · visible to players', tone: 'success' };
}

type ContactRowProps = {
  contact: CommunityPostContactRow;
  authorName: string | null;
  showStatus: boolean;
  children?: ReactNode;
};

function ContactRow({
  contact,
  authorName,
  showStatus,
  children,
}: ContactRowProps) {
  const status = contactStatus(contact);
  return (
    <View style={styles.row}>
      <View style={styles.rowHead}>
        <View style={styles.avatar}>
          <Ionicons name="person-outline" size={18} color={C.dim} />
        </View>
        <View style={styles.rowMeta}>
          <View style={styles.rowTitleLine}>
            <Text style={styles.nameText} numberOfLines={1}>
              {contactName(contact, authorName)}
            </Text>
            {contact.position === 0 ? (
              <View style={styles.mainBadge}>
                <Text style={styles.mainBadgeText}>Main</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.phoneText}>{formatArgentinaWhatsAppNational(contact.phone)}</Text>
          {showStatus ? (
            <View style={styles.statusRow}>
              <Ionicons
                name={status.tone === 'success' ? 'checkmark-circle' : 'eye-off-outline'}
                size={13}
                color={status.tone === 'success' ? C.success : C.warning}
              />
              <Text
                style={[
                  styles.statusText,
                  { color: status.tone === 'success' ? C.success : C.warning },
                ]}
              >
                {status.text}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
      {children}
    </View>
  );
}

type PostContactsDetailSectionProps = {
  post: PostDetail;
  horizontalPadding?: number;
};

/**
 * Organizer numbers on an event page. Players see confirmed numbers with a WhatsApp button;
 * the author sees every number with its visibility; moderators can verify, confirm or remove
 * numbers at any time, including after the post is published.
 */
export function PostContactsDetailSection({
  post,
  horizontalPadding = 20,
}: PostContactsDetailSectionProps) {
  const appAlert = useAppAlert();
  const setConfirmed = useSetContactConfirmed();
  const removeContact = useRemovePostContact();

  const authorName = post.author?.display_name ?? null;
  const contacts = sortPostContacts(post.contacts);
  const confirmed = getConfirmedPostContacts(post.contacts);
  const canModerate = post.isModerator && post.status !== 'archived';
  const seesAllRows = post.isAuthor || post.isModerator;
  const visibleRows = seesAllRows ? contacts : confirmed;
  const canContact = post.status === 'approved' && !post.isAuthor;
  const isBusy = setConfirmed.isPending || removeContact.isPending;

  if (visibleRows.length === 0) {
    return null;
  }

  function openUrl(url: string): void {
    Linking.openURL(url).catch(() => {
      appAlert('Could not open WhatsApp', 'Check that WhatsApp is installed and try again.');
    });
  }

  function toggleConfirmed(contact: CommunityPostContactRow): void {
    setConfirmed
      .mutateAsync({
        contactId: contact.id,
        confirmed: contact.confirmed_at === null,
        postId: post.id,
      })
      .catch((error: unknown) => {
        appAlert('Could not update', getErrorMessage(error, 'Try again in a moment.'));
      });
  }

  function confirmRemove(contact: CommunityPostContactRow): void {
    appAlert(
      'Remove this number?',
      `${formatArgentinaWhatsAppNational(contact.phone)} will be deleted from the event. The organizer is not notified.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            removeContact
              .mutateAsync({ contactId: contact.id, postId: post.id })
              .catch((error: unknown) => {
                appAlert('Could not remove', getErrorMessage(error, 'Try again in a moment.'));
              });
          },
        },
      ],
    );
  }

  const hiddenCount = contacts.length - confirmed.length;

  return (
    <View style={[styles.section, { paddingHorizontal: horizontalPadding }]}>
      <Text style={styles.sectionLabel}>
        {visibleRows.length === 1 ? 'Organizer' : 'Organizers'}
      </Text>

      {post.isAuthor && !post.isModerator && hiddenCount > 0 ? (
        <Text style={styles.hint}>
          {hiddenCount === 1
            ? 'One number is waiting for a moderator to confirm it on WhatsApp. Until then players cannot see it.'
            : `${hiddenCount} numbers are waiting for a moderator to confirm them on WhatsApp. Until then players cannot see them.`}
        </Text>
      ) : null}

      {visibleRows.map((contact) => {
        const isConfirmed = contact.confirmed_at !== null;
        return (
          <ContactRow
            key={contact.id}
            contact={contact}
            authorName={authorName}
            showStatus={seesAllRows}
          >
            {canModerate ? (
              <View style={styles.actions}>
                {!isConfirmed ? (
                  <Pressable
                    onPress={() =>
                      openUrl(
                        buildOrganizerVerificationUrl(contact.phone, toWhatsAppContext(post), {
                          label: organizerContactName(contact, authorName),
                        }),
                      )
                    }
                    style={styles.actionButton}
                    accessibilityRole="button"
                  >
                    <Ionicons name="logo-whatsapp" size={15} color={C.mist} />
                    <Text style={styles.actionText}>Ask on WhatsApp</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => toggleConfirmed(contact)}
                  disabled={isBusy}
                  style={[
                    styles.actionButton,
                    !isConfirmed ? styles.actionButtonPrimary : null,
                    isBusy ? styles.disabled : null,
                  ]}
                  accessibilityRole="button"
                >
                  <Ionicons
                    name={isConfirmed ? 'arrow-undo-outline' : 'checkmark'}
                    size={15}
                    color={C.mist}
                  />
                  <Text style={styles.actionText}>
                    {isConfirmed ? 'Undo confirmation' : 'Mark as confirmed'}
                  </Text>
                </Pressable>
                {contacts.length > 1 ? (
                  <Pressable
                    onPress={() => confirmRemove(contact)}
                    disabled={isBusy}
                    style={[styles.iconButton, isBusy ? styles.disabled : null]}
                    accessibilityRole="button"
                    accessibilityLabel="Remove this number from the event"
                  >
                    <Ionicons name="trash-outline" size={16} color={C.danger} />
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {canContact && isConfirmed ? (
              <Pressable
                onPress={() =>
                  openUrl(buildPostWhatsAppUrl(contact.phone, toWhatsAppContext(post)))
                }
                style={styles.waButton}
                accessibilityRole="button"
                accessibilityLabel={`Message ${contactName(contact, authorName)} on WhatsApp`}
              >
                <Ionicons name="logo-whatsapp" size={17} color={C.mist} />
                <Text style={styles.waButtonText}>Message on WhatsApp</Text>
              </Pressable>
            ) : null}
          </ContactRow>
        );
      })}
    </View>
  );
}

type PostContactsPreviewProps = {
  contacts: CommunityPostContactRow[];
  authorName: string | null;
  horizontalPadding?: number;
};

/** Read-only organizer list for the create-post preview, with each number's visibility. */
export function PostContactsPreview({
  contacts,
  authorName,
  horizontalPadding = 20,
}: PostContactsPreviewProps) {
  const rows = sortPostContacts(contacts);
  if (rows.length === 0) return null;

  return (
    <View style={[styles.section, { paddingHorizontal: horizontalPadding }]}>
      <Text style={styles.sectionLabel}>{rows.length === 1 ? 'Organizer' : 'Organizers'}</Text>
      {rows.map((contact) => (
        <ContactRow
          key={contact.id}
          contact={contact}
          authorName={authorName}
          showStatus
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 10,
    paddingTop: 24,
  },
  sectionLabel: {
    fontFamily: 'Space Mono',
    fontSize: 10.5,
    letterSpacing: 1.3,
    textTransform: 'uppercase',
    color: C.faint,
  },
  hint: {
    fontFamily: 'Hanken Grotesk',
    fontSize: 13,
    color: C.dim,
    lineHeight: 18,
  },
  row: {
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.hair,
    backgroundColor: C.surface1,
  },
  rowHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: C.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowMeta: {
    flex: 1,
    gap: 2,
  },
  rowTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  nameText: {
    fontFamily: 'HankenGrotesk-Bold',
    fontSize: 15,
    color: C.mist,
    flexShrink: 1,
  },
  mainBadge: {
    borderRadius: 6,
    backgroundColor: 'rgba(94,112,184,0.22)',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  mainBadgeText: {
    fontFamily: 'Space Mono',
    fontSize: 9,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: C.blueHi,
  },
  phoneText: {
    fontFamily: 'Hanken Grotesk',
    fontSize: 14,
    color: C.dim,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
  },
  statusText: {
    fontFamily: 'Hanken Grotesk',
    fontSize: 12,
    flex: 1,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.hair,
    paddingHorizontal: 12,
  },
  actionButtonPrimary: {
    backgroundColor: 'rgba(91,224,166,0.12)',
    borderColor: 'rgba(91,224,166,0.30)',
  },
  actionText: {
    fontFamily: 'HankenGrotesk-Bold',
    fontSize: 13,
    color: C.mist,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.hair,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.5,
  },
  waButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#1B3D2E',
    borderWidth: 1,
    borderColor: 'rgba(91,224,166,0.25)',
  },
  waButtonText: {
    fontFamily: 'HankenGrotesk-Bold',
    fontSize: 14,
    color: C.mist,
  },
});
