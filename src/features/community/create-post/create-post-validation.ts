import {
  DATE_OPTIONAL_TYPES,
  DIVISION_REQUIRED_TYPES,
  isSubtypeAllowed,
  scoringAllowedForType,
  type CommunityPostDivisionInput,
  type CommunityPostScoringFormat,
  type CommunityPostSubtype,
  type CommunityPostType,
} from '@/features/community/post-display';
import {
  LAST_CONFIRMED_ORGANIZER_MESSAGE,
  buildOrganizerContacts,
  hasConfirmedOrganizer,
  type OrganizerContactsDraft,
} from '@/features/community/create-post/create-post-organizers';
import {
  endOfLocalDay,
  parseEntryFee,
  resolveEventSchedule,
  startOfLocalDay,
} from '@/features/community/create-post/create-post-form-utils';
import { findFirstDuplicateDivision } from '@/features/community/create-post/division-validation';
import type { Coords } from '@/lib/location';

/** One entry per input that can show an inline error, in on-screen order. */
export const CREATE_POST_VALIDATION_FIELDS = [
  'subtype',
  'subtypeNote',
  'title',
  'eventDate',
  'eventEnd',
  'location',
  'divisions',
  'contacts',
  'entryFee',
  'registrationDeadline',
  'rulesNote',
  'description',
  'tags',
] as const;

export type CreatePostValidationField = (typeof CREATE_POST_VALIDATION_FIELDS)[number];

export type CreatePostValidationErrors = Partial<Record<CreatePostValidationField, string>>;

export type CreatePostValidationStep = 'type' | 'publish';

export type CreatePostValidationInput = {
  type: CommunityPostType;
  subtype: CommunityPostSubtype | null;
  subtypeNote: string;
  title: string;
  description: string;
  coords: Coords | null;
  datePart: Date | null;
  hasEventTime: boolean;
  timePart: Date;
  hasEventEnd: boolean;
  endDatePart: Date | null;
  endTimePart: Date;
  divisions: CommunityPostDivisionInput[];
  scoringFormat: CommunityPostScoringFormat | null;
  rulesNote: string;
  entryFeeText: string;
  registrationDatePart: Date | null;
  contacts: OrganizerContactsDraft;
  authorPhoneE164: string | null;
  tags: readonly string[];
};

export type CreatePostValidationSuccess = { ok: true };

export type CreatePostValidationFailure = {
  ok: false;
  /** First invalid field in on-screen order. */
  field: CreatePostValidationField;
  message: string;
  errors: CreatePostValidationErrors;
  /** Per-organizer-row messages, keyed by the extra contact's draft key. */
  contactRowErrors: Record<string, string>;
};

export type CreatePostValidationResult =
  | CreatePostValidationSuccess
  | CreatePostValidationFailure;

export const TITLE_MIN_LENGTH = 3;
export const TITLE_MAX_LENGTH = 120;
export const SUBTYPE_NOTE_MAX_LENGTH = 60;
export const DESCRIPTION_MAX_LENGTH = 2000;
export const RULES_NOTE_MAX_LENGTH = 500;
export const MAX_DIVISIONS = 12;
export const MAX_TAGS = 12;

function validateTypeStep(
  input: CreatePostValidationInput,
  errors: CreatePostValidationErrors,
): void {
  if (input.subtype === null) {
    errors.subtype = 'Pick a format for this event.';
    return;
  }
  if (!isSubtypeAllowed(input.type, input.subtype)) {
    errors.subtype = 'Pick a format that matches the event type.';
    return;
  }

  const note = input.subtypeNote.trim();
  if (input.subtype === 'other') {
    if (note.length === 0) {
      errors.subtypeNote = 'Describe the format when using Other.';
    } else if (note.length > SUBTYPE_NOTE_MAX_LENGTH) {
      errors.subtypeNote = `Format description cannot exceed ${SUBTYPE_NOTE_MAX_LENGTH} characters.`;
    }
  }
}

function validateSchedule(
  input: CreatePostValidationInput,
  errors: CreatePostValidationErrors,
  now: Date,
): void {
  if (input.datePart === null) {
    if (!DATE_OPTIONAL_TYPES.includes(input.type)) {
      errors.eventDate = 'Pick the event date.';
    }
    return;
  }

  const schedule = resolveEventSchedule(input);
  if (schedule.eventStart === null) return;

  if (schedule.hasTime) {
    if (schedule.eventStart.getTime() <= now.getTime()) {
      errors.eventDate = 'Pick a start date and time in the future.';
    }
  } else if (endOfLocalDay(input.datePart).getTime() < now.getTime()) {
    errors.eventDate = 'Pick today or a future date.';
  }

  if (schedule.eventEnd === null) return;

  if (schedule.hasTime) {
    if (schedule.eventEnd.getTime() <= schedule.eventStart.getTime()) {
      errors.eventEnd = 'The event must end after it starts.';
    }
  } else if (
    input.endDatePart === null ||
    startOfLocalDay(input.endDatePart).getTime() <= startOfLocalDay(input.datePart).getTime()
  ) {
    errors.eventEnd = 'The end date must be after the start date.';
  }
}

function validateRegistrationDeadline(
  input: CreatePostValidationInput,
  errors: CreatePostValidationErrors,
  now: Date,
  keptRegistrationDate: Date | null,
): void {
  const deadline = input.registrationDatePart;
  if (deadline === null) return;

  // Editing an event whose registration already closed must not force a new deadline.
  const isKept =
    keptRegistrationDate !== null &&
    startOfLocalDay(keptRegistrationDate).getTime() === startOfLocalDay(deadline).getTime();

  if (!isKept && endOfLocalDay(deadline).getTime() < now.getTime()) {
    errors.registrationDeadline = 'The registration deadline is already in the past.';
    return;
  }

  if (
    input.datePart !== null &&
    startOfLocalDay(deadline).getTime() > startOfLocalDay(input.datePart).getTime()
  ) {
    errors.registrationDeadline = 'Registration must close on or before the event date.';
  }
}

export function validateCreatePostForm(
  input: CreatePostValidationInput,
  options?: {
    step?: CreatePostValidationStep;
    now?: Date;
    /** Edit mode: the deadline the post already had, accepted even if it has passed. */
    keptRegistrationDate?: Date | null;
    /** Editing a live event: one listed number must already be verified (server rule too). */
    confirmedContactRequired?: { authorVerified: boolean } | null;
  },
): CreatePostValidationResult {
  const step = options?.step ?? 'publish';
  const now = options?.now ?? new Date();
  const confirmedContactRequired = options?.confirmedContactRequired ?? null;
  const errors: CreatePostValidationErrors = {};
  let contactRowErrors: Record<string, string> = {};

  validateTypeStep(input, errors);

  if (step === 'publish') {
    const title = input.title.trim();
    if (title.length < TITLE_MIN_LENGTH) {
      errors.title =
        title.length === 0
          ? 'Add a title for the event.'
          : `The title needs at least ${TITLE_MIN_LENGTH} characters.`;
    } else if (title.length > TITLE_MAX_LENGTH) {
      errors.title = `The title cannot exceed ${TITLE_MAX_LENGTH} characters.`;
    }

    validateSchedule(input, errors, now);

    if (input.coords === null) {
      errors.location = 'Pick a location so players can find this event.';
    }

    if (DIVISION_REQUIRED_TYPES.includes(input.type) && input.divisions.length < 1) {
      errors.divisions = 'Add at least one category for this event type.';
    } else if (input.divisions.length > MAX_DIVISIONS) {
      errors.divisions = `At most ${MAX_DIVISIONS} categories are allowed.`;
    } else if (findFirstDuplicateDivision(input.divisions) !== null) {
      errors.divisions = 'Two categories are identical. Remove or change one of them.';
    }

    const contactResult = buildOrganizerContacts(input.contacts, input.authorPhoneE164);
    if (!contactResult.ok) {
      errors.contacts = contactResult.message;
      contactRowErrors = contactResult.rowErrors;
    } else if (
      confirmedContactRequired !== null &&
      !hasConfirmedOrganizer(input.contacts, {
        phoneE164: input.authorPhoneE164,
        verified: confirmedContactRequired.authorVerified,
      })
    ) {
      errors.contacts = LAST_CONFIRMED_ORGANIZER_MESSAGE;
    }

    if (input.entryFeeText.trim().length > 0 && parseEntryFee(input.entryFeeText) === null) {
      errors.entryFee = 'Enter a valid entry fee or leave it empty.';
    }

    validateRegistrationDeadline(input, errors, now, options?.keptRegistrationDate ?? null);

    const rulesNote = input.rulesNote.trim();
    if (scoringAllowedForType(input.type)) {
      if (input.scoringFormat === 'other' && rulesNote.length === 0) {
        errors.rulesNote = 'Describe the rules when using the Other scoring format.';
      }
    }
    if (errors.rulesNote === undefined && rulesNote.length > RULES_NOTE_MAX_LENGTH) {
      errors.rulesNote = `The rules note cannot exceed ${RULES_NOTE_MAX_LENGTH} characters.`;
    }

    if (input.description.trim().length > DESCRIPTION_MAX_LENGTH) {
      errors.description = `The description cannot exceed ${DESCRIPTION_MAX_LENGTH} characters.`;
    }

    if (input.tags.length > MAX_TAGS) {
      errors.tags = `At most ${MAX_TAGS} tags are allowed.`;
    }
  }

  const firstField = CREATE_POST_VALIDATION_FIELDS.find((field) => errors[field] !== undefined);
  if (firstField === undefined) {
    return { ok: true };
  }

  return {
    ok: false,
    field: firstField,
    message: errors[firstField] ?? 'Complete the required fields.',
    errors,
    contactRowErrors,
  };
}
