import { useCallback, useRef } from 'react';
import { ScrollView, View as RNView, type LayoutChangeEvent } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, View, Text, TextInput } from '@/tw';
import { CreatePostScreenShell } from '@/features/community/create-post/components/create-post-screen-shell';
import { CreatePostStepHeader } from '@/features/community/create-post/components/create-post-step-header';
import { CollapsibleFormSection } from '@/features/community/create-post/components/collapsible-form-section';
import {
  FieldError,
  FieldLabel,
  FORM_PLACEHOLDER_COLOR,
  inputClassName,
} from '@/features/community/create-post/components/form-field';
import { useCreatePostFormContext } from '@/features/community/create-post/create-post-form-context';
import { PostFlyerField } from '@/features/community/create-post/post-flyer-field';
import { PostScheduleFields } from '@/features/community/create-post/post-schedule-fields';
import { PostCategoriesFields } from '@/features/community/create-post/post-categories-fields';
import { PostPriceRegistrationFields } from '@/features/community/create-post/post-price-registration-fields';
import { PostEventRulesFields } from '@/features/community/create-post/post-event-rules-fields';
import {
  PostDescriptionField,
  PostTagsField,
} from '@/features/community/create-post/post-more-details-fields';
import { PostContactFields } from '@/features/community/create-post/post-contact-fields';
import { POST_TYPE_ICONS } from '@/features/community/create-post/post-type-format-step';
import {
  formatTypeSubtypeLine,
  summarizeCategoriesPanel,
  summarizeDescriptionPanel,
  summarizePricePanel,
  summarizeRulesPanel,
  summarizeTagsPanel,
} from '@/features/community/create-post/create-post-form-summaries';
import {
  TITLE_MAX_LENGTH,
  type CreatePostValidationField,
} from '@/features/community/create-post/create-post-validation';
import { useProfileContactGate } from '@/features/community/use-posts';
import {
  DIVISION_REQUIRED_TYPES,
  buildPostDetailRoute,
  scoringAllowedForType,
  type CommunityPostType,
} from '@/features/community/post-display';
import { useProfile } from '@/features/profile/use-profile';
import { LocationField } from '@/features/location/location-field';
import { useCreatePostExitGuard } from '@/features/community/create-post/use-create-post-discard-guard';
import { isCreatePostFormDirty } from '@/features/community/create-post/use-create-post-form';

const TITLE_PLACEHOLDERS: Record<CommunityPostType, string> = {
  tournament: 'Summer Open · Club Norte',
  social: 'Friday Americano · Palermo',
  league: 'Winter League · Caballito',
  training: 'Bandeja clinic · Coach Martín',
  special_event: 'Padel Fest · Sunset session',
};

/** Where each field's error lives on screen, so Review can scroll to the first problem. */
type FieldAnchor =
  | 'title'
  | 'date'
  | 'location'
  | 'categories'
  | 'contacts'
  | 'price'
  | 'rules'
  | 'description'
  | 'tags';

const ANCHOR_BY_FIELD: Record<CreatePostValidationField, FieldAnchor | null> = {
  subtype: null,
  subtypeNote: null,
  title: 'title',
  eventDate: 'date',
  eventEnd: 'date',
  location: 'location',
  divisions: 'categories',
  contacts: 'contacts',
  entryFee: 'price',
  registrationDeadline: 'price',
  rulesNote: 'rules',
  description: 'description',
  tags: 'tags',
};

export default function CreatePostDetailsScreen() {
  const router = useRouter();
  const form = useCreatePostFormContext();
  const contactGate = useProfileContactGate();
  const { data: profile } = useProfile();
  const scrollRef = useRef<ScrollView>(null);
  const insets = useSafeAreaInsets();
  // Layout offsets are relative to each parent, so the chain down to a field is summed:
  // scroll padding -> fields block -> (optional block -> optional list) -> field.
  const anchorOffsets = useRef<Partial<Record<FieldAnchor, number>>>({});
  const optionalAnchors = useRef(new Set<FieldAnchor>());
  const fieldsOffset = useRef(0);
  const optionalOffset = useRef(0);
  const optionalListOffset = useRef(0);
  const scrollPaddingTop = insets.top + 16;
  const isEditing = form.editing !== null;
  // Editing starts here (the type step is skipped), so leaving this screen exits the editor.
  const editing = form.editing;
  const resetForm = form.reset;
  const leaveEditor = useCallback(() => {
    if (editing === null) return;
    router.replace((editing.returnHref ?? buildPostDetailRoute(editing.postId)) as Href);
    // The form outlives this screen, so drop the edits here.
    resetForm();
  }, [editing, resetForm, router]);
  const requestExit = useCreatePostExitGuard(
    isEditing && isCreatePostFormDirty(form),
    isEditing ? leaveEditor : router.back,
    isEditing ? 'edit' : 'create',
  );

  const registerAnchor = useCallback(
    (anchor: FieldAnchor, insideOptional = false) =>
      (event: LayoutChangeEvent) => {
        anchorOffsets.current[anchor] = event.nativeEvent.layout.y;
        if (insideOptional) {
          optionalAnchors.current.add(anchor);
        } else {
          optionalAnchors.current.delete(anchor);
        }
      },
    [],
  );

  function resolveAnchorScrollY(anchor: FieldAnchor): number | null {
    const own = anchorOffsets.current[anchor];
    if (own === undefined) return null;
    const nested = optionalAnchors.current.has(anchor)
      ? optionalOffset.current + optionalListOffset.current
      : 0;
    return scrollPaddingTop + fieldsOffset.current + nested + own;
  }

  function scrollToField(field: CreatePostValidationField): void {
    const anchor = ANCHOR_BY_FIELD[field];
    if (anchor === null) {
      // Type/format problems are fixed on the previous step (not reachable when editing).
      if (!isEditing) router.back();
      return;
    }
    // Panels opened by validation need a frame to lay out before their offset is known.
    requestAnimationFrame(() => {
      const offset = resolveAnchorScrollY(anchor);
      if (offset !== null) {
        scrollRef.current?.scrollTo({ y: Math.max(0, offset - 16), animated: true });
      }
    });
  }

  function handleReview(): void {
    const result = form.validateAndShowErrors('publish');
    if (!result.ok) {
      scrollToField(result.field);
      return;
    }
    router.push('/(app)/create-post/review');
  }

  const categoriesRequired = DIVISION_REQUIRED_TYPES.includes(form.type);
  const allowsScoring = scoringAllowedForType(form.type);
  const typeLine = formatTypeSubtypeLine(form.type, form.subtype, form.subtypeNote);
  const errorCount = Object.keys(form.errors).length;
  const feeFilled =
    form.entryFeeText.trim().length > 0 || form.registrationDatePart !== null;
  const rulesFilled =
    form.rulesNote.trim().length > 0 ||
    form.rulesImages.length > 0 ||
    form.existingRulesImagePaths.length > 0 ||
    form.guaranteedMatches !== null;

  return (
    <CreatePostScreenShell
      scrollRef={scrollRef}
      onBack={requestExit}
      footer={
        <View className="gap-2">
          {errorCount > 0 ? (
            <Text
              className="font-grotesk text-[13px] text-[#E8706F] text-center"
              accessibilityLiveRegion="polite"
            >
              {errorCount === 1
                ? '1 field needs your attention'
                : `${errorCount} fields need your attention`}
            </Text>
          ) : null}
          <Pressable
            onPress={handleReview}
            accessibilityRole="button"
            className="h-14 rounded-2xl bg-primary border border-primary-hi items-center justify-center active:opacity-80"
          >
            <Text className="font-grotesk text-base font-bold text-neutral">Preview event</Text>
          </Pressable>
        </View>
      }
    >
      {isEditing ? (
        <CreatePostStepHeader
          step={1}
          totalSteps={2}
          title="Edit your event"
          subtitle="Update the details of this event. To publish a different kind of event, create a new one."
        />
      ) : (
        <CreatePostStepHeader
          step={2}
          title="Event details"
          subtitle="Only the first few fields are required. Add more whenever it helps players."
        />
      )}

      {form.editing?.status === 'approved' ? (
        <View className="flex-row items-start gap-2.5 rounded-xl bg-surface-1 border border-[#E0B15B]/30 px-3.5 py-3 mb-5">
          <Ionicons
            name="information-circle-outline"
            size={16}
            color="#E0B15B"
            style={{ marginTop: 1 }}
          />
          <Text className="font-grotesk text-[13px] leading-[18px] text-neutral/70 flex-1">
            Your event is live. Most changes appear right away. If one needs a moderator&apos;s
            review, we&apos;ll let you know before you save.
          </Text>
        </View>
      ) : null}

      {isEditing ? (
        // Type and format define the event; they stay fixed while editing.
        <View
          accessibilityLabel={`${typeLine}. Event type cannot be changed`}
          className="flex-row items-center gap-2.5 rounded-xl bg-surface-1 border border-neutral/10 px-3.5 py-3 mb-7"
        >
          <Ionicons name={POST_TYPE_ICONS[form.type]} size={18} color="rgba(228,228,228,0.70)" />
          <Text className="font-grotesk text-sm font-semibold text-neutral flex-1" numberOfLines={1}>
            {typeLine}
          </Text>
          <Ionicons name="lock-closed-outline" size={14} color="rgba(228,228,228,0.38)" />
        </View>
      ) : (
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel={`${typeLine}. Change event type`}
          className="flex-row items-center gap-2.5 rounded-xl bg-surface-1 border border-neutral/10 px-3.5 py-3 mb-7"
        >
          <Ionicons name={POST_TYPE_ICONS[form.type]} size={18} color="rgba(228,228,228,0.70)" />
          <Text className="font-grotesk text-sm font-semibold text-neutral flex-1" numberOfLines={1}>
            {typeLine}
          </Text>
          <Text className="font-grotesk text-sm font-semibold text-[#8FA0E8]">Change</Text>
        </Pressable>
      )}

      <View
        className="gap-7"
        onLayout={(event) => {
          fieldsOffset.current = event.nativeEvent.layout.y;
        }}
      >
        <RNView onLayout={registerAnchor('title')}>
          <FieldLabel required>Title</FieldLabel>
          <TextInput
            value={form.title}
            onChangeText={form.setTitle}
            placeholder={TITLE_PLACEHOLDERS[form.type]}
            placeholderTextColor={FORM_PLACEHOLDER_COLOR}
            maxLength={TITLE_MAX_LENGTH}
            returnKeyType="done"
            className={inputClassName(
              form.errors.title !== undefined,
              'h-14 px-4 font-grotesk text-base text-neutral',
            )}
          />
          <FieldError message={form.errors.title} />
        </RNView>

        <RNView onLayout={registerAnchor('date')}>
          <PostScheduleFields form={form} />
        </RNView>

        <RNView onLayout={registerAnchor('location')}>
          <LocationField
            venueName={form.venueName}
            onVenueNameChange={form.setVenueName}
            coords={form.coords}
            formattedAddress={form.formattedAddress}
            placeId={form.placeId}
            onCoordsChange={form.setCoords}
            onFormattedAddressChange={form.setFormattedAddress}
            onPlaceIdChange={form.setPlaceId}
            error={form.errors.location ?? null}
          />
        </RNView>

        {categoriesRequired ? (
          <RNView onLayout={registerAnchor('categories')}>
            <PostCategoriesFields form={form} required />
          </RNView>
        ) : null}

        <RNView onLayout={registerAnchor('contacts')}>
          <PostContactFields
            contacts={form.contacts}
            authorName={profile?.display_name ?? null}
            authorPhoneE164={form.authorPhoneE164}
            authorPhoneVerified={contactGate.data?.whatsappVerified === true}
            onChange={form.setContacts}
            error={form.errors.contacts ?? null}
            rowErrors={form.contactRowErrors}
            isEditing={isEditing}
            keepOneConfirmed={editing?.status === 'approved'}
          />
        </RNView>

        <RNView
          onLayout={(event) => {
            optionalOffset.current = event.nativeEvent.layout.y;
          }}
        >
          <View className="flex-row items-baseline justify-between mb-3">
            <Text className="font-grotesk text-lg font-extrabold text-neutral">More details</Text>
            <Text className="font-mono text-[10px] tracking-[0.08em] uppercase text-neutral/38">
              All optional
            </Text>
          </View>

          <View className="mb-3">
            <PostFlyerField form={form} />
          </View>

          <View
            className="gap-2.5"
            onLayout={(event) => {
              optionalListOffset.current = event.nativeEvent.layout.y;
            }}
          >
            {!categoriesRequired ? (
              <RNView onLayout={registerAnchor('categories', true)}>
                <CollapsibleFormSection
                  title="Categories"
                  summary={summarizeCategoriesPanel(form.divisions)}
                  icon="podium-outline"
                  filled={form.divisions.length > 0}
                  hasError={form.errors.divisions !== undefined}
                  expanded={form.expandedPanels.categories}
                  onToggle={() => form.togglePanel('categories')}
                >
                  <PostCategoriesFields form={form} required={false} />
                </CollapsibleFormSection>
              </RNView>
            ) : null}

            <RNView onLayout={registerAnchor('price', true)}>
              <CollapsibleFormSection
                title="Price & registration"
                summary={summarizePricePanel(form)}
                icon="cash-outline"
                filled={feeFilled}
                hasError={
                  form.errors.entryFee !== undefined ||
                  form.errors.registrationDeadline !== undefined
                }
                expanded={form.expandedPanels.price}
                onToggle={() => form.togglePanel('price')}
              >
                <PostPriceRegistrationFields form={form} />
              </CollapsibleFormSection>
            </RNView>

            {allowsScoring ? (
              <RNView onLayout={registerAnchor('rules', true)}>
                <CollapsibleFormSection
                  title="Match rules"
                  summary={summarizeRulesPanel({
                    scoringFormat: form.scoringFormat,
                    goldenPoint: form.goldenPoint,
                    guaranteedMatches: form.guaranteedMatches,
                    rulesNote: form.rulesNote,
                    rulesImagesCount: form.rulesImages.length,
                  })}
                  icon="tennisball-outline"
                  filled={rulesFilled}
                  hasError={form.errors.rulesNote !== undefined}
                  expanded={form.expandedPanels.rules}
                  onToggle={() => form.togglePanel('rules')}
                >
                  <PostEventRulesFields form={form} />
                </CollapsibleFormSection>
              </RNView>
            ) : null}

            <RNView onLayout={registerAnchor('description', true)}>
              <CollapsibleFormSection
                title="Description"
                summary={summarizeDescriptionPanel(form.description)}
                icon="document-text-outline"
                filled={form.description.trim().length > 0}
                hasError={form.errors.description !== undefined}
                expanded={form.expandedPanels.description}
                onToggle={() => form.togglePanel('description')}
              >
                <PostDescriptionField form={form} />
              </CollapsibleFormSection>
            </RNView>

            <RNView onLayout={registerAnchor('tags', true)}>
              <CollapsibleFormSection
                title="What's included"
                summary={summarizeTagsPanel(form.tags)}
                icon="gift-outline"
                filled={form.tags.length > 0}
                hasError={form.errors.tags !== undefined}
                expanded={form.expandedPanels.tags}
                onToggle={() => form.togglePanel('tags')}
              >
                <PostTagsField form={form} />
              </CollapsibleFormSection>
            </RNView>
          </View>
        </RNView>
      </View>
    </CreatePostScreenShell>
  );
}
