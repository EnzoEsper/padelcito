import {
  validateCreatePostForm,
  type CreatePostValidationInput,
} from '@/features/community/create-post/create-post-validation';
import { createInitialOrganizerDraft } from '@/features/community/create-post/create-post-organizers';

const NOW = new Date(2026, 10, 12, 10, 0, 0);
const AUTHOR_PHONE = '+5491123456789';

function day(offset: number, hour = 0): Date {
  return new Date(2026, 10, 12 + offset, hour, 0, 0);
}

const baseInput: CreatePostValidationInput = {
  type: 'tournament',
  subtype: 'traditional',
  subtypeNote: '',
  title: 'Summer Open',
  description: '',
  coords: { lat: -34.6, lng: -58.4 },
  datePart: day(3),
  hasEventTime: false,
  timePart: day(0, 9),
  hasEventEnd: false,
  endDatePart: null,
  endTimePart: day(0, 18),
  divisions: [
    {
      gender: 'open',
      category_max: 7,
      category_min: 7,
      category_sum: null,
      age_min: null,
      age_max: null,
      label: null,
    },
  ],
  scoringFormat: 'two_sets_super_tiebreak',
  rulesNote: '',
  entryFeeText: '',
  registrationDatePart: null,
  contacts: createInitialOrganizerDraft(),
  authorPhoneE164: AUTHOR_PHONE,
  tags: [],
};

function validate(patch: Partial<CreatePostValidationInput> = {}) {
  return validateCreatePostForm({ ...baseInput, ...patch }, { now: NOW });
}

describe('validateCreatePostForm', () => {
  it('accepts a minimal date-only tournament', () => {
    expect(validate()).toEqual({ ok: true });
  });

  it('requires a verified organizer number only when editing a live event', () => {
    const input = {
      ...baseInput,
      contacts: {
        ...createInitialOrganizerDraft(),
        includeAuthor: false,
        extras: [{ key: 'a', phoneText: '11 5555-0001', name: '' }],
      },
    };
    expect(validateCreatePostForm(input, { now: NOW }).ok).toBe(true);
    const live = validateCreatePostForm(input, {
      now: NOW,
      confirmedContactRequired: { authorVerified: true },
    });
    expect(live.ok).toBe(false);
    if (!live.ok) expect(live.field).toBe('contacts');
  });

  it('requires a format on the type step', () => {
    const result = validateCreatePostForm({ ...baseInput, subtype: null }, { step: 'type' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.field).toBe('subtype');
    }
  });

  it('only checks type fields on the type step', () => {
    const result = validateCreatePostForm(
      { ...baseInput, title: '', coords: null, datePart: null },
      { step: 'type', now: NOW },
    );
    expect(result.ok).toBe(true);
  });

  it('requires a note for the Other format', () => {
    const result = validate({ subtype: 'other', subtypeNote: '' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.subtypeNote).toBeDefined();
    }
  });

  it('reports every invalid field at once, first in screen order', () => {
    const result = validate({ title: '', datePart: null, coords: null, divisions: [] });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.errors).sort()).toEqual(
        ['divisions', 'eventDate', 'location', 'title'].sort(),
      );
      expect(result.field).toBe('title');
      expect(result.message).toBe(result.errors.title);
    }
  });

  it('requires categories for tournaments but not for socials', () => {
    const tournament = validate({ divisions: [] });
    expect(tournament.ok).toBe(false);
    if (!tournament.ok) {
      expect(tournament.field).toBe('divisions');
    }
    expect(validate({ type: 'social', subtype: 'americano', divisions: [] }).ok).toBe(true);
  });

  it('rejects identical categories', () => {
    const result = validate({ divisions: [baseInput.divisions[0], baseInput.divisions[0]] });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.divisions).toBeDefined();
    }
  });

  it('allows training without a date and requires one elsewhere', () => {
    expect(
      validate({
        type: 'training',
        subtype: 'clinic',
        datePart: null,
        divisions: [],
        scoringFormat: null,
      }).ok,
    ).toBe(true);

    const social = validate({ type: 'social', subtype: 'americano', datePart: null });
    expect(social.ok).toBe(false);
    if (!social.ok) {
      expect(social.field).toBe('eventDate');
    }
  });

  it('accepts a date-only event later today but not a timed one in the past', () => {
    expect(validate({ datePart: day(0) }).ok).toBe(true);

    const past = validate({ datePart: day(0), hasEventTime: true, timePart: day(0, 9) });
    expect(past.ok).toBe(false);
    if (!past.ok) {
      expect(past.field).toBe('eventDate');
    }
  });

  it('rejects a past date', () => {
    const result = validate({ datePart: day(-1) });
    expect(result.ok).toBe(false);
  });

  it('requires a later day for the end of a date-only event', () => {
    const sameDay = validate({ hasEventEnd: true, endDatePart: day(3) });
    expect(sameDay.ok).toBe(false);
    if (!sameDay.ok) {
      expect(sameDay.field).toBe('eventEnd');
    }
    expect(validate({ hasEventEnd: true, endDatePart: day(4) }).ok).toBe(true);
  });

  it('requires a timed event to end after it starts', () => {
    const timed = { hasEventTime: true, timePart: day(0, 18), hasEventEnd: true };
    expect(validate({ ...timed, endDatePart: day(3), endTimePart: day(0, 17) }).ok).toBe(false);
    expect(validate({ ...timed, endDatePart: day(3), endTimePart: day(0, 21) }).ok).toBe(true);
  });

  it('keeps the registration deadline on or before the event day', () => {
    expect(validate({ registrationDatePart: day(3) }).ok).toBe(true);

    const late = validate({ registrationDatePart: day(4) });
    expect(late.ok).toBe(false);
    if (!late.ok) {
      expect(late.field).toBe('registrationDeadline');
    }

    expect(validate({ registrationDatePart: day(-1) }).ok).toBe(false);
  });

  it('accepts an unchanged past deadline when editing, but not a new past one', () => {
    const kept = validateCreatePostForm(
      { ...baseInput, registrationDatePart: day(-1, 15) },
      { now: NOW, keptRegistrationDate: day(-1) },
    );
    expect(kept.ok).toBe(true);

    const moved = validateCreatePostForm(
      { ...baseInput, registrationDatePart: day(-2) },
      { now: NOW, keptRegistrationDate: day(-1) },
    );
    expect(moved.ok).toBe(false);
  });

  it('needs at least one organizer number', () => {
    const result = validate({
      contacts: { ...createInitialOrganizerDraft(), includeAuthor: false },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.field).toBe('contacts');
    }
  });

  it('surfaces organizer problems on their row', () => {
    const result = validate({
      contacts: {
        includeAuthor: true,
        mainKey: 'author',
        extras: [{ key: 'extra-a', phoneText: '123', name: '' }],
      },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.contactRowErrors['extra-a']).toBeDefined();
    }
  });

  it('requires a rules note for the Other scoring format', () => {
    const result = validate({ scoringFormat: 'other', rulesNote: '' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.field).toBe('rulesNote');
    }
  });
});
