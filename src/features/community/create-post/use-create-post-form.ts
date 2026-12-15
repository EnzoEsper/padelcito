import { useCallback, useMemo, useState } from 'react';
import type { Database } from '@/types/database';
import type { Coords } from '@/lib/location';
import type { CreatePostInput, PostSummary, RulesImageUpload } from '@/features/community/use-posts';
import {
  buildFormStateFromPost,
  type CreatePostEditContext,
} from '@/features/community/create-post/create-post-edit';
import {
  DEFAULT_SUBTYPE_BY_TYPE,
  scoringAllowedForType,
  type CommunityPostDivisionInput,
  type CommunityPostTag,
} from '@/features/community/post-display';
import {
  buildOrganizerContacts,
  createInitialOrganizerDraft,
  type OrganizerContactsDraft,
} from '@/features/community/create-post/create-post-organizers';
import {
  parseEntryFee,
  resolveEventSchedule,
  resolveRegistrationDeadline,
} from '@/features/community/create-post/create-post-form-utils';
import {
  MAX_TAGS,
  validateCreatePostForm,
  type CreatePostValidationErrors,
  type CreatePostValidationFailure,
  type CreatePostValidationField,
  type CreatePostValidationResult,
  type CreatePostValidationStep,
} from '@/features/community/create-post/create-post-validation';

type CommunityPostType = Database['public']['Enums']['community_post_type'];
type CommunityPostSubtype = Database['public']['Enums']['community_post_subtype'];
type CommunityPostScoringFormat = Database['public']['Enums']['community_post_scoring_format'];
type CommunityPostFeeUnit = Database['public']['Enums']['community_post_fee_unit'];

export type RulesImageDraft = {
  uri: string;
  base64: string;
  mimeType: string;
};

/** Optional sections of the details step that start collapsed. */
export type CreatePostPanel = 'categories' | 'price' | 'rules' | 'description' | 'tags';

/** Panel that holds each field, so a validation error can open it. */
const PANEL_BY_FIELD: Partial<Record<CreatePostValidationField, CreatePostPanel>> = {
  divisions: 'categories',
  entryFee: 'price',
  registrationDeadline: 'price',
  rulesNote: 'rules',
  description: 'description',
  tags: 'tags',
};

const MAX_RULES_IMAGES = 3;
const DEFAULT_TYPE: CommunityPostType = 'tournament';

function defaultTimePart(hour: number): Date {
  const date = new Date();
  date.setHours(hour, 0, 0, 0);
  return date;
}

export type CreatePostFormState = {
  type: CommunityPostType;
  subtype: CommunityPostSubtype | null;
  subtypeNote: string;
  tags: CommunityPostTag[];
  scoringFormat: CommunityPostScoringFormat | null;
  goldenPoint: boolean | null;
  guaranteedMatches: number | null;
  rulesNote: string;
  rulesImages: RulesImageDraft[];
  /** Edit mode: rules images already stored on the post (storage paths). */
  existingRulesImagePaths: string[];
  entryFeeText: string;
  feeUnit: CommunityPostFeeUnit;
  registrationDatePart: Date | null;
  divisions: CommunityPostDivisionInput[];
  contacts: OrganizerContactsDraft;
  title: string;
  description: string;
  imageUri: string | null;
  imageBase64: string | null;
  imageMimeType: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
  venueName: string;
  coords: Coords | null;
  formattedAddress: string | null;
  placeId: string | null;
  /** Null until the organizer picks a day. */
  datePart: Date | null;
  hasEventTime: boolean;
  timePart: Date;
  hasEventEnd: boolean;
  endDatePart: Date | null;
  endTimePart: Date;
  expandedPanels: Record<CreatePostPanel, boolean>;
  errors: CreatePostValidationErrors;
  contactRowErrors: Record<string, string>;
  /** True once the post was created; step screens stop redirecting on empty state. */
  submitted: boolean;
  /** Set when the flow edits an existing post instead of creating one. */
  editing: CreatePostEditContext | null;
  /** True after the organizer changed any field (edit mode uses it for the discard prompt). */
  touched: boolean;
};

function createInitialFormState(): CreatePostFormState {
  return {
    type: DEFAULT_TYPE,
    subtype: DEFAULT_SUBTYPE_BY_TYPE[DEFAULT_TYPE],
    subtypeNote: '',
    tags: [],
    scoringFormat: 'two_sets_super_tiebreak',
    goldenPoint: true,
    guaranteedMatches: null,
    rulesNote: '',
    rulesImages: [],
    existingRulesImagePaths: [],
    entryFeeText: '',
    feeUnit: 'per_pair',
    registrationDatePart: null,
    divisions: [],
    contacts: createInitialOrganizerDraft(),
    title: '',
    description: '',
    imageUri: null,
    imageBase64: null,
    imageMimeType: null,
    imageWidth: null,
    imageHeight: null,
    venueName: '',
    coords: null,
    formattedAddress: null,
    placeId: null,
    datePart: null,
    hasEventTime: false,
    timePart: defaultTimePart(9),
    hasEventEnd: false,
    endDatePart: null,
    endTimePart: defaultTimePart(18),
    expandedPanels: {
      categories: false,
      price: false,
      rules: false,
      description: false,
      tags: false,
    },
    errors: {},
    contactRowErrors: {},
    submitted: false,
    editing: null,
    touched: false,
  };
}

function withoutErrors(
  errors: CreatePostValidationErrors,
  fields: readonly CreatePostValidationField[],
): CreatePostValidationErrors {
  if (fields.every((field) => errors[field] === undefined)) return errors;
  const next = { ...errors };
  for (const field of fields) {
    delete next[field];
  }
  return next;
}

/** True when the organizer entered anything beyond the preselected type and format. */
export function isCreatePostFormDirty(state: CreatePostFormState): boolean {
  if (state.editing !== null) return state.touched;
  return (
    state.title.trim().length > 0 ||
    state.description.trim().length > 0 ||
    state.coords !== null ||
    state.imageUri !== null ||
    state.datePart !== null ||
    state.divisions.length > 0 ||
    state.contacts.extras.length > 0 ||
    state.entryFeeText.trim().length > 0 ||
    state.tags.length > 0 ||
    state.rulesNote.trim().length > 0 ||
    state.rulesImages.length > 0 ||
    state.subtypeNote.trim().length > 0
  );
}

type SubmitInput = Omit<CreatePostInput, 'imagePath'> & {
  imageUri: string | null;
  existingRulesImagePaths: string[];
};

export type CreatePostFormActions = {
  setType: (value: CommunityPostType) => void;
  setSubtype: (value: CommunityPostSubtype) => void;
  setSubtypeNote: (value: string) => void;
  toggleTag: (tag: CommunityPostTag) => void;
  setScoringFormat: (value: CommunityPostScoringFormat | null) => void;
  setGoldenPoint: (value: boolean | null) => void;
  setGuaranteedMatches: (value: number | null) => void;
  setRulesNote: (value: string) => void;
  addRulesImage: (image: RulesImageDraft) => void;
  removeRulesImage: (index: number) => void;
  removeExistingRulesImage: (index: number) => void;
  setEntryFeeText: (value: string) => void;
  setFeeUnit: (value: CommunityPostFeeUnit) => void;
  setRegistrationDatePart: (value: Date | null) => void;
  setDivisions: (value: CommunityPostDivisionInput[]) => void;
  setContacts: (value: OrganizerContactsDraft) => void;
  setTitle: (value: string) => void;
  setDescription: (value: string) => void;
  setImageUri: (value: string | null) => void;
  setImageBase64: (value: string | null) => void;
  setImageMimeType: (value: string | null) => void;
  setImageWidth: (value: number | null) => void;
  setImageHeight: (value: number | null) => void;
  setVenueName: (value: string) => void;
  setCoords: (value: Coords | null) => void;
  setFormattedAddress: (value: string | null) => void;
  setPlaceId: (value: string | null) => void;
  setDatePart: (value: Date | null) => void;
  setHasEventTime: (value: boolean) => void;
  setTimePart: (value: Date) => void;
  setHasEventEnd: (value: boolean) => void;
  setEndDatePart: (value: Date | null) => void;
  setEndTimePart: (value: Date) => void;
  togglePanel: (panel: CreatePostPanel) => void;
  markSubmitted: () => void;
  reset: () => void;
  /** Replaces the form with an existing post, switching the flow to edit mode. */
  loadPost: (
    post: PostSummary,
    session: { sessionKey: string; returnHref: string | null },
  ) => void;
  /** Pure check; does not touch the visible error state. */
  validate: (step?: CreatePostValidationStep) => CreatePostValidationResult;
  /** Validates, shows every error under its field and opens the panels that hold them. */
  validateAndShowErrors: (step?: CreatePostValidationStep) => CreatePostValidationResult;
  buildSubmitInput: () => { ok: true; input: SubmitInput } | CreatePostValidationFailure;
};

export type CreatePostForm = CreatePostFormState &
  CreatePostFormActions & { authorPhoneE164: string | null };

export function useCreatePostForm(
  authorPhoneE164: string | null,
  authorPhoneVerified: boolean,
): CreatePostForm {
  const [state, setState] = useState(createInitialFormState);

  /** Data edits mark the form as touched; panel toggles and validation do not. */
  const edit = useCallback((updater: (prev: CreatePostFormState) => CreatePostFormState) => {
    setState((prev) => {
      const next = updater(prev);
      return next === prev ? prev : { ...next, touched: true };
    });
  }, []);

  const setters = useMemo(() => {
    function field<K extends keyof CreatePostFormState>(
      key: K,
      clears: readonly CreatePostValidationField[] = [],
    ): (value: CreatePostFormState[K]) => void {
      return (value) => {
        edit((prev) => ({
          ...prev,
          [key]: value,
          errors: withoutErrors(prev.errors, clears),
        }));
      };
    }

    return {
      setSubtypeNote: field('subtypeNote', ['subtypeNote']),
      setScoringFormat: field('scoringFormat', ['rulesNote']),
      setGoldenPoint: field('goldenPoint'),
      setGuaranteedMatches: field('guaranteedMatches'),
      setRulesNote: field('rulesNote', ['rulesNote']),
      setEntryFeeText: field('entryFeeText', ['entryFee']),
      setFeeUnit: field('feeUnit'),
      setRegistrationDatePart: field('registrationDatePart', ['registrationDeadline']),
      setDivisions: field('divisions', ['divisions']),
      setTitle: field('title', ['title']),
      setDescription: field('description', ['description']),
      setImageUri: field('imageUri'),
      setImageBase64: field('imageBase64'),
      setImageMimeType: field('imageMimeType'),
      setImageWidth: field('imageWidth'),
      setImageHeight: field('imageHeight'),
      setVenueName: field('venueName'),
      setCoords: field('coords', ['location']),
      setFormattedAddress: field('formattedAddress'),
      setPlaceId: field('placeId'),
      setHasEventTime: field('hasEventTime', ['eventDate', 'eventEnd']),
      setTimePart: field('timePart', ['eventDate', 'eventEnd']),
      setHasEventEnd: field('hasEventEnd', ['eventEnd']),
      setEndDatePart: field('endDatePart', ['eventEnd']),
      setEndTimePart: field('endTimePart', ['eventEnd']),
    };
  }, [edit]);

  const setType = useCallback((value: CommunityPostType) => {
    edit((prev) => {
      if (prev.type === value) return prev;
      const allowsScoring = scoringAllowedForType(value);
      return {
        ...prev,
        type: value,
        subtype: DEFAULT_SUBTYPE_BY_TYPE[value],
        subtypeNote: '',
        scoringFormat: allowsScoring ? (prev.scoringFormat ?? 'two_sets_super_tiebreak') : null,
        goldenPoint: allowsScoring ? prev.goldenPoint : null,
        guaranteedMatches: allowsScoring ? prev.guaranteedMatches : null,
        errors: withoutErrors(prev.errors, ['subtype', 'subtypeNote', 'eventDate', 'divisions']),
      };
    });
  }, [edit]);

  const setSubtype = useCallback((value: CommunityPostSubtype) => {
    edit((prev) => ({
      ...prev,
      subtype: value,
      subtypeNote: value === 'other' ? prev.subtypeNote : '',
      errors: withoutErrors(prev.errors, ['subtype', 'subtypeNote']),
    }));
  }, [edit]);

  const toggleTag = useCallback((tag: CommunityPostTag) => {
    edit((prev) => {
      if (prev.tags.includes(tag)) {
        return { ...prev, tags: prev.tags.filter((item) => item !== tag) };
      }
      if (prev.tags.length >= MAX_TAGS) return prev;
      return { ...prev, tags: [...prev.tags, tag] };
    });
  }, [edit]);

  const addRulesImage = useCallback((image: RulesImageDraft) => {
    edit((prev) => {
      if (prev.rulesImages.length + prev.existingRulesImagePaths.length >= MAX_RULES_IMAGES) {
        return prev;
      }
      return { ...prev, rulesImages: [...prev.rulesImages, image] };
    });
  }, [edit]);

  const removeRulesImage = useCallback((index: number) => {
    edit((prev) => ({
      ...prev,
      rulesImages: prev.rulesImages.filter((_, i) => i !== index),
    }));
  }, [edit]);

  const removeExistingRulesImage = useCallback((index: number) => {
    edit((prev) => ({
      ...prev,
      existingRulesImagePaths: prev.existingRulesImagePaths.filter((_, i) => i !== index),
    }));
  }, [edit]);

  const setContacts = useCallback((value: OrganizerContactsDraft) => {
    edit((prev) => ({
      ...prev,
      contacts: value,
      contactRowErrors: {},
      errors: withoutErrors(prev.errors, ['contacts']),
    }));
  }, [edit]);

  const setDatePart = useCallback((value: Date | null) => {
    edit((prev) => ({
      ...prev,
      datePart: value,
      // Clearing the date also drops the parts that depend on it.
      hasEventTime: value === null ? false : prev.hasEventTime,
      hasEventEnd: value === null ? false : prev.hasEventEnd,
      endDatePart: value === null ? null : prev.endDatePart,
      errors: withoutErrors(prev.errors, ['eventDate', 'eventEnd', 'registrationDeadline']),
    }));
  }, [edit]);

  const loadPost = useCallback(
    (post: PostSummary, session: { sessionKey: string; returnHref: string | null }) => {
      setState({
        ...createInitialFormState(),
        ...buildFormStateFromPost(post, authorPhoneE164, session),
      });
    },
    [authorPhoneE164],
  );

  const togglePanel = useCallback((panel: CreatePostPanel) => {
    setState((prev) => ({
      ...prev,
      expandedPanels: { ...prev.expandedPanels, [panel]: !prev.expandedPanels[panel] },
    }));
  }, []);

  const markSubmitted = useCallback(() => {
    setState((prev) => ({ ...prev, submitted: true }));
  }, []);

  const reset = useCallback(() => {
    setState(createInitialFormState());
  }, []);

  const validate = useCallback(
    (step?: CreatePostValidationStep): CreatePostValidationResult =>
      validateCreatePostForm(
        { ...state, authorPhoneE164 },
        {
          step,
          keptRegistrationDate: state.editing?.originalRegistrationDate ?? null,
          confirmedContactRequired:
            state.editing?.status === 'approved' ? { authorVerified: authorPhoneVerified } : null,
        },
      ),
    [state, authorPhoneE164, authorPhoneVerified],
  );

  const validateAndShowErrors = useCallback(
    (step?: CreatePostValidationStep): CreatePostValidationResult => {
      const result = validate(step);
      setState((prev) => {
        if (result.ok) {
          return { ...prev, errors: {}, contactRowErrors: {} };
        }
        const expandedPanels = { ...prev.expandedPanels };
        for (const key of Object.keys(result.errors) as CreatePostValidationField[]) {
          const panel = PANEL_BY_FIELD[key];
          if (panel !== undefined) {
            expandedPanels[panel] = true;
          }
        }
        return {
          ...prev,
          errors: result.errors,
          contactRowErrors: result.contactRowErrors,
          expandedPanels,
        };
      });
      return result;
    },
    [validate],
  );

  const buildSubmitInput = useCallback(():
    | { ok: true; input: SubmitInput }
    | CreatePostValidationFailure => {
    const validation = validateAndShowErrors('publish');
    if (!validation.ok) {
      return validation;
    }

    const contactResult = buildOrganizerContacts(state.contacts, authorPhoneE164);
    if (state.subtype === null || state.coords === null || !contactResult.ok) {
      // Unreachable after a passing validation; kept so the types narrow without assertions.
      return {
        ok: false,
        field: 'subtype',
        message: 'Complete the required fields.',
        errors: {},
        contactRowErrors: {},
      };
    }

    const allowsScoring = scoringAllowedForType(state.type);
    const entryFee = parseEntryFee(state.entryFeeText);
    const schedule = resolveEventSchedule(state);
    const registrationDeadline = resolveRegistrationDeadline(state.registrationDatePart, schedule);
    const description = state.description.trim();
    const rulesNote = state.rulesNote.trim();

    const rulesImages: RulesImageUpload[] = state.rulesImages.map((image) => ({
      base64: image.base64,
      mimeType: image.mimeType,
    }));

    return {
      ok: true,
      input: {
        type: state.type,
        subtype: state.subtype,
        subtypeNote: state.subtype === 'other' ? state.subtypeNote.trim() : null,
        tags: state.tags,
        scoringFormat: allowsScoring ? state.scoringFormat : null,
        goldenPoint: allowsScoring ? state.goldenPoint : null,
        guaranteedMatches: allowsScoring ? state.guaranteedMatches : null,
        rulesNote: rulesNote.length > 0 ? rulesNote : null,
        rulesImages,
        entryFee,
        feeUnit: entryFee !== null ? state.feeUnit : null,
        registrationDeadline: registrationDeadline?.toISOString() ?? null,
        divisions: state.divisions,
        contacts: contactResult.contacts,
        title: state.title.trim(),
        description: description.length > 0 ? description : null,
        imageUri: state.imageUri,
        existingRulesImagePaths: state.existingRulesImagePaths,
        venueName: state.venueName.trim() || null,
        formattedAddress: state.formattedAddress,
        coords: state.coords,
        eventStart: schedule.eventStart?.toISOString() ?? null,
        eventEnd: schedule.eventEnd?.toISOString() ?? null,
        eventStartHasTime: schedule.hasTime,
      },
    };
  }, [state, authorPhoneE164, validateAndShowErrors]);

  return {
    ...state,
    ...setters,
    authorPhoneE164,
    setType,
    setSubtype,
    toggleTag,
    addRulesImage,
    removeRulesImage,
    removeExistingRulesImage,
    setContacts,
    setDatePart,
    togglePanel,
    markSubmitted,
    reset,
    loadPost,
    validate,
    validateAndShowErrors,
    buildSubmitInput,
  };
}
