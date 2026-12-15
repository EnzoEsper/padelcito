/**
 * Edit mode for the create-post flow: turns a stored post into form state and builds the
 * snapshots used to warn the author before an edit sends a published post back to review.
 */
import { parseGeographyPoint } from '@/lib/location';
import { formatArgentinaWhatsAppLocalInput } from '@/lib/argentina-whatsapp-phone';
import { buildPostImageUrl } from '@/lib/post-storage';
import {
  normalizeCommunityPostDivision,
  sortPostContacts,
  type CommunityPostDivisionInput,
  type CommunityPostStatus,
} from '@/features/community/post-display';
import type { PostEditSnapshot } from '@/features/community/post-lifecycle';
import {
  AUTHOR_ORGANIZER_KEY,
  createOrganizerExtraDraft,
  type OrganizerContactsDraft,
} from '@/features/community/create-post/create-post-organizers';
import { startOfLocalDay } from '@/features/community/create-post/create-post-form-utils';
import type { PostSummary, UpdatePostInput } from '@/features/community/use-posts';
import type { CreatePostFormState } from '@/features/community/create-post/use-create-post-form';

export type CreatePostEditContext = {
  postId: string;
  /** Identifies one opening of the editor; see `isEditSessionLoaded`. */
  sessionKey: string;
  status: CommunityPostStatus;
  /** Raw `updated_at` from the server; sent back as `p_expected_updated_at`. */
  expectedUpdatedAt: string;
  /** Storage path of the flyer the post had when the editor opened. */
  originalImagePath: string | null;
  /** Registration day the post already had (may be in the past). */
  originalRegistrationDate: Date | null;
  original: PostEditSnapshot;
  /** Organizer numbers the event had when the editor opened (E.164). */
  originalContactPhones: string[];
  /** Where to land after saving (the screen that opened the editor). */
  returnHref: string | null;
};

/**
 * True when the form holds this post as loaded for this opening of the editor. The form outlives
 * the screens (its provider sits in a tab), so matching the post alone would reuse an earlier
 * session: its discarded edits and an `updated_at` that no longer matches the server.
 */
export function isEditSessionLoaded(
  editing: Pick<CreatePostEditContext, 'postId' | 'sessionKey'> | null,
  postId: string | null,
  sessionKey: string,
): boolean {
  return editing !== null && editing.postId === postId && editing.sessionKey === sessionKey;
}

function toDate(value: string | null): Date | null {
  if (value === null) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function divisionsFromPost(post: PostSummary): CommunityPostDivisionInput[] {
  return [...post.divisions]
    .sort((a, b) => a.position - b.position)
    .map((division) =>
      normalizeCommunityPostDivision({
        gender: division.gender,
        category_min: division.category_min,
        category_max: division.category_max,
        category_sum: division.category_sum,
        age_min: division.age_min,
        age_max: division.age_max,
        label: division.label,
      }),
    );
}

export function contactsDraftFromPost(
  post: PostSummary,
  authorPhoneE164: string | null,
): OrganizerContactsDraft {
  const ordered = sortPostContacts(post.contacts);
  const extras: OrganizerContactsDraft['extras'] = [];
  let includeAuthor = false;
  let mainKey: string = AUTHOR_ORGANIZER_KEY;

  ordered.forEach((contact, index) => {
    if (authorPhoneE164 !== null && contact.phone === authorPhoneE164) {
      includeAuthor = true;
      if (index === 0) mainKey = AUTHOR_ORGANIZER_KEY;
      return;
    }
    const extra = {
      ...createOrganizerExtraDraft(),
      phoneText: formatArgentinaWhatsAppLocalInput(contact.phone) || contact.phone,
      name: contact.label ?? '',
      saved: { phoneE164: contact.phone, confirmed: contact.confirmed_at !== null },
    };
    if (index === 0) mainKey = extra.key;
    extras.push(extra);
  });

  return { includeAuthor, extras, mainKey };
}

export function snapshotFromPost(post: PostSummary): PostEditSnapshot {
  return {
    type: post.type,
    subtype: post.subtype,
    subtypeNote: post.subtype_note,
    title: post.title,
    imagePath: post.image_path,
    hasNewImage: false,
    venueName: post.venue_name,
    formattedAddress: post.formatted_address,
    coords: parseGeographyPoint(post.location),
    eventStart: post.event_start,
    eventEnd: post.event_end,
    eventStartHasTime: post.event_start_has_time,
    entryFee: post.entry_fee,
    feeUnit: post.entry_fee !== null ? post.fee_unit : null,
    scoringFormat: post.scoring_format,
    rulesImagePaths: post.rules_image_paths,
    newRulesImageCount: 0,
    divisions: divisionsFromPost(post),
  };
}

export function snapshotFromUpdate(
  input: Omit<UpdatePostInput, 'postId' | 'expectedUpdatedAt' | 'contacts'>,
): PostEditSnapshot {
  return {
    type: input.type,
    subtype: input.subtype,
    subtypeNote: input.subtypeNote,
    title: input.title,
    imagePath: input.imagePath,
    hasNewImage: false,
    venueName: input.venueName,
    formattedAddress: input.formattedAddress,
    coords: input.coords,
    eventStart: input.eventStart,
    eventEnd: input.eventEnd,
    eventStartHasTime: input.eventStartHasTime,
    entryFee: input.entryFee,
    feeUnit: input.feeUnit,
    scoringFormat: input.scoringFormat,
    rulesImagePaths: input.existingRulesImagePaths,
    newRulesImageCount: input.rulesImages.length,
    divisions: input.divisions,
  };
}

/** Form fields prefilled from a stored post; the caller merges them into a fresh state. */
export function buildFormStateFromPost(
  post: PostSummary,
  authorPhoneE164: string | null,
  session: { sessionKey: string; returnHref: string | null },
): Partial<CreatePostFormState> & { editing: CreatePostEditContext } {
  const eventStart = toDate(post.event_start);
  const eventEnd = toDate(post.event_end);
  const registrationDeadline = toDate(post.registration_deadline);
  const hasTime = eventStart !== null && post.event_start_has_time;
  const coords = parseGeographyPoint(post.location);
  const divisions = divisionsFromPost(post);
  const description = post.description ?? '';
  const rulesNote = post.rules_note ?? '';

  return {
    type: post.type,
    subtype: post.subtype,
    subtypeNote: post.subtype_note ?? '',
    tags: post.tags,
    scoringFormat: post.scoring_format,
    goldenPoint: post.golden_point,
    guaranteedMatches: post.guaranteed_matches,
    rulesNote,
    rulesImages: [],
    existingRulesImagePaths: post.rules_image_paths,
    entryFeeText: post.entry_fee !== null ? String(post.entry_fee) : '',
    feeUnit: post.fee_unit ?? 'per_pair',
    registrationDatePart: registrationDeadline !== null ? startOfLocalDay(registrationDeadline) : null,
    divisions,
    contacts: contactsDraftFromPost(post, authorPhoneE164),
    title: post.title,
    description,
    imageUri: buildPostImageUrl(post.image_path),
    imageBase64: null,
    imageMimeType: null,
    imageWidth: null,
    imageHeight: null,
    venueName: post.venue_name ?? '',
    coords,
    formattedAddress: post.formatted_address,
    placeId: null,
    datePart: eventStart !== null ? startOfLocalDay(eventStart) : null,
    hasEventTime: hasTime,
    ...(hasTime && eventStart !== null ? { timePart: eventStart } : {}),
    hasEventEnd: eventEnd !== null,
    endDatePart: eventEnd !== null ? startOfLocalDay(eventEnd) : null,
    ...(hasTime && eventEnd !== null ? { endTimePart: eventEnd } : {}),
    expandedPanels: {
      categories: divisions.length > 0,
      price: post.entry_fee !== null || registrationDeadline !== null,
      rules: rulesNote.length > 0 || post.rules_image_paths.length > 0,
      description: description.length > 0,
      tags: post.tags.length > 0,
    },
    editing: {
      postId: post.id,
      sessionKey: session.sessionKey,
      status: post.status,
      expectedUpdatedAt: post.updated_at,
      originalImagePath: post.image_path,
      originalRegistrationDate:
        registrationDeadline !== null ? startOfLocalDay(registrationDeadline) : null,
      original: snapshotFromPost(post),
      originalContactPhones: post.contacts.map((contact) => contact.phone),
      returnHref: session.returnHref,
    },
  };
}
