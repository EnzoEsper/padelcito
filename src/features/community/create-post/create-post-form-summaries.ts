import {
  FEE_UNIT_LABELS,
  POST_TAG_LABELS,
  POST_TYPE_LABELS,
  SCORING_FORMAT_LABELS,
  formatDivisions,
  formatPostTypeLine,
  formatRegistrationDeadline,
  type CommunityPostDivisionInput,
  type CommunityPostFeeUnit,
  type CommunityPostScoringFormat,
  type CommunityPostSubtype,
  type CommunityPostTag,
  type CommunityPostType,
} from '@/features/community/post-display';
import { parseEntryFee } from '@/features/community/create-post/create-post-form-utils';

/** One-line state of each optional section, shown on its collapsed row. */

export function summarizeCategoriesPanel(divisions: readonly CommunityPostDivisionInput[]): string {
  return formatDivisions(divisions, 2) ?? 'All levels welcome';
}

export function summarizePricePanel(input: {
  entryFeeText: string;
  feeUnit: CommunityPostFeeUnit;
  registrationDatePart: Date | null;
}): string {
  const parts: string[] = [];
  const fee = parseEntryFee(input.entryFeeText);
  if (fee === 0) {
    parts.push('Free entry');
  } else if (fee !== null) {
    parts.push(`$${fee.toLocaleString('es-AR')} ${FEE_UNIT_LABELS[input.feeUnit]}`);
  }
  if (input.registrationDatePart !== null) {
    const deadline = formatRegistrationDeadline(input.registrationDatePart.toISOString());
    if (deadline !== null) {
      parts.push(`Closes ${deadline}`);
    }
  }
  return parts.length > 0 ? parts.join(' · ') : 'Entry fee and registration deadline';
}

export function summarizeRulesPanel(input: {
  scoringFormat: CommunityPostScoringFormat | null;
  goldenPoint: boolean | null;
  guaranteedMatches: number | null;
  rulesNote: string;
  rulesImagesCount: number;
}): string {
  const parts: string[] = [];
  if (input.scoringFormat !== null) {
    parts.push(SCORING_FORMAT_LABELS[input.scoringFormat]);
  }
  if (input.goldenPoint === true) {
    parts.push('Golden point');
  }
  if (input.guaranteedMatches !== null) {
    parts.push(`${input.guaranteedMatches} guaranteed`);
  }
  if (input.rulesNote.trim().length > 0) {
    parts.push('Note');
  }
  if (input.rulesImagesCount > 0) {
    parts.push(input.rulesImagesCount === 1 ? '1 image' : `${input.rulesImagesCount} images`);
  }
  return parts.length > 0 ? parts.join(' · ') : 'Scoring, golden point, guaranteed matches';
}

export function summarizeDescriptionPanel(description: string): string {
  const trimmed = description.trim().replace(/\s+/g, ' ');
  return trimmed.length > 0 ? trimmed : 'Prizes, schedule, what to bring';
}

export function summarizeTagsPanel(tags: readonly CommunityPostTag[]): string {
  if (tags.length === 0) return 'Kit, food, prizes, services…';
  const shown = tags.slice(0, 3).map((tag) => POST_TAG_LABELS[tag]);
  const rest = tags.length - shown.length;
  return rest > 0 ? `${shown.join(' · ')} · +${rest}` : shown.join(' · ');
}

export function formatTypeSubtypeLine(
  type: CommunityPostType,
  subtype: CommunityPostSubtype | null,
  subtypeNote: string,
): string {
  if (subtype === null) {
    return POST_TYPE_LABELS[type];
  }
  const note = subtype === 'other' ? subtypeNote.trim() : '';
  return formatPostTypeLine(type, subtype, note.length > 0 ? note : null);
}
