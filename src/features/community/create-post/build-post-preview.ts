import type { PostSummary } from '@/features/community/use-posts';
import type { CreatePostFormState } from '@/features/community/create-post/use-create-post-form';
import { buildOrganizerContacts } from '@/features/community/create-post/create-post-organizers';
import {
  parseEntryFee,
  resolveEventSchedule,
  resolveRegistrationDeadline,
} from '@/features/community/create-post/create-post-form-utils';
import type { CommunityPostContactRow } from '@/features/community/post-display';
import type { Database } from '@/types/database';

type PublicProfileRow = Database['public']['Views']['public_profiles']['Row'];

const PREVIEW_ID = 'preview';

type PreviewAuthorContact = {
  phoneE164: string | null;
  /** The author's own number is confirmed on submit when it is OTP-verified. */
  verified: boolean;
};

function buildPreviewContacts(
  form: CreatePostFormState,
  authorContact: PreviewAuthorContact,
  nowIso: string,
): CommunityPostContactRow[] {
  const result = buildOrganizerContacts(form.contacts, authorContact.phoneE164);
  if (!result.ok) return [];

  const savedConfirmedPhones = new Set(
    form.contacts.extras.flatMap((extra) =>
      extra.saved?.confirmed === true ? [extra.saved.phoneE164] : [],
    ),
  );

  return result.contacts.map((contact, index) => {
    const isAuthorPhone = contact.phone === authorContact.phoneE164;
    return {
      id: `${PREVIEW_ID}-contact-${index}`,
      post_id: PREVIEW_ID,
      position: index,
      phone: contact.phone,
      label: contact.label,
      is_author_phone: isAuthorPhone,
      confirmed_at:
        (isAuthorPhone && authorContact.verified) || savedConfirmedPhones.has(contact.phone)
          ? nowIso
          : null,
      confirmed_by: null,
      created_at: nowIso,
    };
  });
}

/** Shapes the in-progress form as a stored post so the real card and page can render it. */
export function buildPreviewPostSummary(
  form: CreatePostFormState,
  author: PublicProfileRow | null,
  authorContact: PreviewAuthorContact,
): PostSummary {
  const nowIso = new Date().toISOString();
  const schedule = resolveEventSchedule(form);
  const registrationDeadline = resolveRegistrationDeadline(form.registrationDatePart, schedule);
  const entryFee = parseEntryFee(form.entryFeeText);
  const subtypeNote =
    form.subtype === 'other' && form.subtypeNote.trim().length > 0
      ? form.subtypeNote.trim()
      : null;

  const divisions = form.divisions.map((division, index) => ({
    id: `${PREVIEW_ID}-division-${index}`,
    post_id: PREVIEW_ID,
    position: index,
    gender: division.gender,
    category_min: division.category_min,
    category_max: division.category_max,
    category_sum: division.category_sum,
    age_min: division.age_min,
    age_max: division.age_max,
    label: division.label,
  }));

  return {
    id: PREVIEW_ID,
    author_id: author?.id ?? '',
    bump_count: 0,
    bumped_at: null,
    edited_at: null,
    feed_ranked_at: null,
    review_reason: 'new',
    review_requests_in_window: 0,
    review_requests_window_start: null,
    contact_phone: null,
    contact_verified_at: null,
    created_at: nowIso,
    description: form.description.trim().length > 0 ? form.description.trim() : null,
    details: {},
    entry_fee: entryFee,
    event_end: schedule.eventEnd?.toISOString() ?? null,
    event_start: schedule.eventStart?.toISOString() ?? null,
    event_start_has_time: schedule.hasTime,
    fee_unit: entryFee !== null ? form.feeUnit : null,
    formatted_address: form.formattedAddress,
    golden_point: form.goldenPoint,
    guaranteed_matches: form.guaranteedMatches,
    image_path: null,
    location: null,
    published_at: null,
    registration_deadline: registrationDeadline?.toISOString() ?? null,
    rejection_reason: null,
    report_count: 0,
    reviewed_at: null,
    reviewed_by: null,
    rules_image_paths: [],
    rules_note: form.rulesNote.trim().length > 0 ? form.rulesNote.trim() : null,
    scoring_format: form.scoringFormat,
    sport_id: '',
    status: 'pending_review',
    subtype: form.subtype,
    subtype_note: subtypeNote,
    tags: form.tags,
    title: form.title.trim().length > 0 ? form.title.trim() : 'Untitled event',
    type: form.type,
    updated_at: nowIso,
    venue_name: form.venueName.trim().length > 0 ? form.venueName.trim() : null,
    author,
    sport: null,
    divisions,
    contacts: buildPreviewContacts(form, authorContact, nowIso),
  };
}
