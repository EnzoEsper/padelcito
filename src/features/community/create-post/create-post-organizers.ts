import type { CommunityPostContactInput } from '@/features/community/post-display';
import { parseArgentinaWhatsAppToE164 } from '@/lib/argentina-whatsapp-phone';

export const AUTHOR_ORGANIZER_KEY = 'author';
export const MAX_ORGANIZER_CONTACTS = 3;
export const ORGANIZER_NAME_MAX_LENGTH = 40;

/** A number already stored on the event. It is fixed: to change it, remove it and add another. */
export type SavedOrganizerContact = {
  phoneE164: string;
  /** Confirmed by a moderator (or by the author's own WhatsApp verification). */
  confirmed: boolean;
};

export type OrganizerExtraDraft = {
  key: string;
  phoneText: string;
  name: string;
  /** Edit mode: set for numbers the event already had; absent for new rows. */
  saved?: SavedOrganizerContact;
};

export type OrganizerContactsDraft = {
  /** Publish the author's own profile number on the post. */
  includeAuthor: boolean;
  extras: OrganizerExtraDraft[];
  /** AUTHOR_ORGANIZER_KEY or an extra's key; players see this contact first. */
  mainKey: string;
};

export type OrganizerAuthorStatus = {
  phoneE164: string | null;
  verified: boolean;
};

export const LAST_CONFIRMED_ORGANIZER_MESSAGE =
  'Players need at least one verified number. Add your own, or wait until another one is verified.';

export type OrganizerContactsResult =
  | { ok: true; contacts: CommunityPostContactInput[] }
  | { ok: false; message: string; rowErrors: Record<string, string> };

export function createInitialOrganizerDraft(): OrganizerContactsDraft {
  return { includeAuthor: true, extras: [], mainKey: AUTHOR_ORGANIZER_KEY };
}

let extraKeyCounter = 0;

export function createOrganizerExtraDraft(): OrganizerExtraDraft {
  extraKeyCounter += 1;
  return { key: `extra-${extraKeyCounter}`, phoneText: '', name: '' };
}

function authorIsListed(draft: OrganizerContactsDraft, authorPhoneE164: string | null): boolean {
  return draft.includeAuthor && authorPhoneE164 !== null;
}

export function countOrganizerContacts(
  draft: OrganizerContactsDraft,
  authorPhoneE164: string | null,
): number {
  return draft.extras.length + (authorIsListed(draft, authorPhoneE164) ? 1 : 0);
}

/** The stored main key when it still points at a listed contact, else the first listed one. */
export function resolveMainOrganizerKey(
  draft: OrganizerContactsDraft,
  authorPhoneE164: string | null,
): string | null {
  const keys: string[] = [];
  if (authorIsListed(draft, authorPhoneE164)) keys.push(AUTHOR_ORGANIZER_KEY);
  for (const extra of draft.extras) keys.push(extra.key);
  if (keys.includes(draft.mainKey)) return draft.mainKey;
  return keys[0] ?? null;
}

/** Keys of the listed organizers whose number players can already see. */
function confirmedOrganizerKeys(
  draft: OrganizerContactsDraft,
  author: OrganizerAuthorStatus,
): string[] {
  const keys = draft.extras
    .filter((extra) => extra.saved?.confirmed === true)
    .map((extra) => extra.key);
  if (author.verified && authorIsListed(draft, author.phoneE164)) keys.push(AUTHOR_ORGANIZER_KEY);
  return keys;
}

export function hasConfirmedOrganizer(
  draft: OrganizerContactsDraft,
  author: OrganizerAuthorStatus,
): boolean {
  return confirmedOrganizerKeys(draft, author).length > 0;
}

/** True when removing this organizer would leave the event without a verified number. */
export function isLastConfirmedOrganizer(
  draft: OrganizerContactsDraft,
  author: OrganizerAuthorStatus,
  key: string,
): boolean {
  const keys = confirmedOrganizerKeys(draft, author);
  return keys.length === 1 && keys[0] === key;
}

function isBlankExtra(extra: OrganizerExtraDraft): boolean {
  return extra.saved === undefined && extra.phoneText.trim().length === 0;
}

/**
 * Whether the form offers "remove" for this organizer. Someone else with a number has to stay
 * listed and, on a live event, a verified number too. Rows still empty can always go.
 */
export function canRemoveOrganizer(
  draft: OrganizerContactsDraft,
  author: OrganizerAuthorStatus,
  key: string,
  keepOneConfirmed: boolean,
): boolean {
  if (draft.extras.some((extra) => extra.key === key && isBlankExtra(extra))) return true;
  if (keepOneConfirmed && isLastConfirmedOrganizer(draft, author, key)) return false;
  return (
    draft.extras.some((extra) => extra.key !== key && !isBlankExtra(extra)) ||
    (key !== AUTHOR_ORGANIZER_KEY && authorIsListed(draft, author.phoneE164))
  );
}

/** Drops an organizer; if they were the main one, the first one left takes over. */
export function removeOrganizer(
  draft: OrganizerContactsDraft,
  authorPhoneE164: string | null,
  key: string,
): OrganizerContactsDraft {
  const next: OrganizerContactsDraft =
    key === AUTHOR_ORGANIZER_KEY
      ? { ...draft, includeAuthor: false }
      : { ...draft, extras: draft.extras.filter((extra) => extra.key !== key) };
  return { ...next, mainKey: resolveMainOrganizerKey(next, authorPhoneE164) ?? AUTHOR_ORGANIZER_KEY };
}

export function buildOrganizerContacts(
  draft: OrganizerContactsDraft,
  authorPhoneE164: string | null,
): OrganizerContactsResult {
  const rowErrors: Record<string, string> = {};
  const seenPhones = new Set<string>();
  const rows: { key: string; contact: CommunityPostContactInput }[] = [];

  if (authorIsListed(draft, authorPhoneE164) && authorPhoneE164 !== null) {
    seenPhones.add(authorPhoneE164);
    rows.push({ key: AUTHOR_ORGANIZER_KEY, contact: { phone: authorPhoneE164, label: null } });
  }

  for (const extra of draft.extras) {
    const name = extra.name.trim();
    if (isBlankExtra(extra)) {
      rowErrors[extra.key] = 'Enter a WhatsApp number or remove this organizer.';
      continue;
    }
    // Saved numbers go back exactly as stored, so they keep their confirmation.
    const parsed =
      extra.saved !== undefined
        ? ({ ok: true, e164: extra.saved.phoneE164 } as const)
        : parseArgentinaWhatsAppToE164(extra.phoneText);
    if (!parsed.ok) {
      rowErrors[extra.key] = parsed.message;
      continue;
    }
    if (parsed.e164.length === 0) {
      rowErrors[extra.key] = 'Enter a WhatsApp number or remove this organizer.';
      continue;
    }
    if (seenPhones.has(parsed.e164)) {
      rowErrors[extra.key] = 'This number is already listed.';
      continue;
    }
    if (name.length > ORGANIZER_NAME_MAX_LENGTH) {
      rowErrors[extra.key] = `Name cannot exceed ${ORGANIZER_NAME_MAX_LENGTH} characters.`;
      continue;
    }
    seenPhones.add(parsed.e164);
    rows.push({
      key: extra.key,
      contact: { phone: parsed.e164, label: name.length > 0 ? name : null },
    });
  }

  const firstRowError = Object.values(rowErrors)[0];
  if (firstRowError !== undefined) {
    return { ok: false, message: firstRowError, rowErrors };
  }

  if (rows.length < 1) {
    return {
      ok: false,
      message: 'Add at least one organizer WhatsApp number.',
      rowErrors,
    };
  }
  if (rows.length > MAX_ORGANIZER_CONTACTS) {
    return {
      ok: false,
      message: `List at most ${MAX_ORGANIZER_CONTACTS} organizer numbers.`,
      rowErrors,
    };
  }

  const mainKey = resolveMainOrganizerKey(draft, authorPhoneE164);
  const ordered = [
    ...rows.filter((row) => row.key === mainKey),
    ...rows.filter((row) => row.key !== mainKey),
  ];

  return { ok: true, contacts: ordered.map((row) => row.contact) };
}
