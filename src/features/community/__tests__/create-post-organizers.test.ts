import {
  AUTHOR_ORGANIZER_KEY,
  buildOrganizerContacts,
  canRemoveOrganizer,
  countOrganizerContacts,
  createInitialOrganizerDraft,
  hasConfirmedOrganizer,
  isLastConfirmedOrganizer,
  removeOrganizer,
  resolveMainOrganizerKey,
  type OrganizerContactsDraft,
} from '@/features/community/create-post/create-post-organizers';

const AUTHOR_PHONE = '+5491123456789';

function draft(patch: Partial<OrganizerContactsDraft> = {}): OrganizerContactsDraft {
  return { ...createInitialOrganizerDraft(), ...patch };
}

describe('buildOrganizerContacts', () => {
  it('lists only the author by default', () => {
    expect(buildOrganizerContacts(draft(), AUTHOR_PHONE)).toEqual({
      ok: true,
      contacts: [{ phone: AUTHOR_PHONE, label: null }],
    });
  });

  it('puts the selected main organizer first', () => {
    const result = buildOrganizerContacts(
      draft({
        mainKey: 'extra-a',
        extras: [{ key: 'extra-a', phoneText: '11 5555-0001', name: ' Juan ' }],
      }),
      AUTHOR_PHONE,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.contacts).toHaveLength(2);
      expect(result.contacts[0].label).toBe('Juan');
      expect(result.contacts[1].phone).toBe(AUTHOR_PHONE);
    }
  });

  it('works with extras only', () => {
    const result = buildOrganizerContacts(
      draft({
        includeAuthor: false,
        extras: [{ key: 'extra-a', phoneText: '11 5555-0001', name: '' }],
      }),
      AUTHOR_PHONE,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.contacts).toHaveLength(1);
      expect(result.contacts[0].label).toBeNull();
    }
  });

  it('fails when nobody is listed', () => {
    const result = buildOrganizerContacts(draft({ includeAuthor: false }), AUTHOR_PHONE);
    expect(result.ok).toBe(false);
  });

  it('ignores the author switch when the profile has no number', () => {
    expect(buildOrganizerContacts(draft(), null).ok).toBe(false);
    expect(countOrganizerContacts(draft(), null)).toBe(0);
  });

  it('reports an empty or invalid extra on its row', () => {
    const result = buildOrganizerContacts(
      draft({
        extras: [
          { key: 'extra-a', phoneText: '', name: '' },
          { key: 'extra-b', phoneText: '123', name: '' },
        ],
      }),
      AUTHOR_PHONE,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.rowErrors).sort()).toEqual(['extra-a', 'extra-b']);
    }
  });

  it('rejects a number listed twice, including the author number', () => {
    const result = buildOrganizerContacts(
      draft({ extras: [{ key: 'extra-a', phoneText: '11 2345-6789', name: '' }] }),
      AUTHOR_PHONE,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.rowErrors['extra-a']).toMatch(/already listed/);
    }
  });
});

describe('saved numbers (edit mode)', () => {
  const saved = (key: string, phoneE164: string, confirmed: boolean) => ({
    key,
    phoneText: 'ignored',
    name: '',
    saved: { phoneE164, confirmed },
  });

  it('sends the stored number unchanged, without parsing it again', () => {
    const result = buildOrganizerContacts(
      draft({ includeAuthor: false, extras: [saved('a', '+59899123456', true)] }),
      AUTHOR_PHONE,
    );
    expect(result).toEqual({ ok: true, contacts: [{ phone: '+59899123456', label: null }] });
  });

  it('rejects a new row that repeats a saved number', () => {
    const result = buildOrganizerContacts(
      draft({
        extras: [
          saved('a', '+5491155550001', true),
          { key: 'b', phoneText: '11 5555-0001', name: '' },
        ],
      }),
      AUTHOR_PHONE,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.rowErrors.b).toMatch(/already listed/);
  });

  it('locks only the last confirmed number', () => {
    const author = { phoneE164: AUTHOR_PHONE, verified: true };
    const extras = [saved('a', '+5491155550001', true), saved('b', '+5491155550002', false)];

    const withAuthor = draft({ extras });
    expect(isLastConfirmedOrganizer(withAuthor, author, 'a')).toBe(false);
    expect(isLastConfirmedOrganizer(withAuthor, author, AUTHOR_ORGANIZER_KEY)).toBe(false);

    const withoutAuthor = draft({ includeAuthor: false, extras });
    expect(isLastConfirmedOrganizer(withoutAuthor, author, 'a')).toBe(true);
    expect(isLastConfirmedOrganizer(withoutAuthor, author, 'b')).toBe(false);
  });

  it('does not count new, pending or unverified author numbers as confirmed', () => {
    const value = draft({
      extras: [
        saved('a', '+5491155550001', false),
        { key: 'b', phoneText: '11 5555-0002', name: '' },
      ],
    });
    expect(hasConfirmedOrganizer(value, { phoneE164: AUTHOR_PHONE, verified: false })).toBe(false);
    expect(hasConfirmedOrganizer(value, { phoneE164: AUTHOR_PHONE, verified: true })).toBe(true);
  });
});

describe('resolveMainOrganizerKey', () => {
  it('falls back to the first listed contact when the main one was removed', () => {
    const value = draft({
      includeAuthor: false,
      mainKey: AUTHOR_ORGANIZER_KEY,
      extras: [{ key: 'extra-a', phoneText: '11 5555-0001', name: '' }],
    });
    expect(resolveMainOrganizerKey(value, AUTHOR_PHONE)).toBe('extra-a');
  });

  it('returns null when nobody is listed', () => {
    expect(resolveMainOrganizerKey(draft({ includeAuthor: false }), AUTHOR_PHONE)).toBeNull();
  });
});

describe('removing organizers', () => {
  const author = { phoneE164: AUTHOR_PHONE, verified: true };
  const extra = { key: 'a', phoneText: '11 5555-0001', name: '' };

  it('keeps the only number, and does not count empty rows as a replacement', () => {
    expect(canRemoveOrganizer(draft(), author, AUTHOR_ORGANIZER_KEY, false)).toBe(false);
    const withBlank = draft({ extras: [{ ...extra, phoneText: '' }] });
    expect(canRemoveOrganizer(withBlank, author, AUTHOR_ORGANIZER_KEY, false)).toBe(false);
    expect(canRemoveOrganizer(withBlank, author, 'a', false)).toBe(true);
  });

  it('lets the author leave once someone else is listed, unless a verified number must stay', () => {
    const value = draft({ extras: [extra] });
    expect(canRemoveOrganizer(value, author, AUTHOR_ORGANIZER_KEY, false)).toBe(true);
    expect(canRemoveOrganizer(value, author, AUTHOR_ORGANIZER_KEY, true)).toBe(false);
    expect(canRemoveOrganizer(value, author, 'a', true)).toBe(true);
  });

  it('hands over the main role and does not take it back when the author returns', () => {
    const removed = removeOrganizer(draft({ extras: [extra] }), AUTHOR_PHONE, AUTHOR_ORGANIZER_KEY);
    expect(removed).toMatchObject({ includeAuthor: false, mainKey: 'a' });
    expect(resolveMainOrganizerKey({ ...removed, includeAuthor: true }, AUTHOR_PHONE)).toBe('a');
  });
});
