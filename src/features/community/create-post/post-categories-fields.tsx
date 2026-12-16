import { useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { AppBottomSheet } from '@/components/app-bottom-sheet';
import { Pressable, View, Text, TextInput } from '@/tw';
import { CategoryRangePicker } from '@/features/matches/create-match/components/category-range-picker';
import { SegmentedControl } from '@/features/matches/create-match/components/segmented-control';
import {
  DIVISION_GENDER_LABELS,
  formatDivision,
  normalizeCommunityPostDivision,
  type CommunityPostDivisionGender,
  type CommunityPostDivisionInput,
} from '@/features/community/post-display';
import {
  FieldError,
  FieldLabel,
  FORM_PLACEHOLDER_COLOR,
  FORM_WARNING_COLOR,
  inputClassName,
} from '@/features/community/create-post/components/form-field';
import {
  DIVISION_LABEL_MAX_LENGTH,
  DIVISION_SUM_MAX,
  DIVISION_SUM_MIN,
  findDivisionConflict,
  validateDivisionFields,
} from '@/features/community/create-post/division-validation';
import { MAX_DIVISIONS } from '@/features/community/create-post/create-post-validation';
import type { CreatePostForm } from '@/features/community/create-post/use-create-post-form';

const GENDER_OPTIONS: CommunityPostDivisionGender[] = ['male', 'female', 'mixed', 'open'];
const DEFAULT_CATEGORY = 7;
const DEFAULT_SUM = 12;

type BandMode = 'range' | 'sum';

function emptyDivision(): CommunityPostDivisionInput {
  return {
    gender: 'open',
    category_max: DEFAULT_CATEGORY,
    category_min: DEFAULT_CATEGORY,
    category_sum: null,
    age_min: null,
    age_max: null,
    label: null,
  };
}

function parseSmallInt(text: string): number | null {
  const parsed = Number.parseInt(text.replace(/\D/g, ''), 10);
  return Number.isFinite(parsed) ? parsed : null;
}

type DivisionEditorProps = {
  division: CommunityPostDivisionInput;
  onChange: (division: CommunityPostDivisionInput) => void;
};

function DivisionEditor({ division, onChange }: DivisionEditorProps) {
  const [mode, setMode] = useState<BandMode>(division.category_sum !== null ? 'sum' : 'range');
  // Remember each mode's value so toggling back and forth does not lose it.
  const [rangeMemory, setRangeMemory] = useState({
    max: division.category_max ?? DEFAULT_CATEGORY,
    min: division.category_min ?? DEFAULT_CATEGORY,
  });
  const [sumText, setSumText] = useState(
    division.category_sum !== null ? String(division.category_sum) : String(DEFAULT_SUM),
  );
  const [showExtras, setShowExtras] = useState(
    division.age_min !== null || division.age_max !== null || division.label !== null,
  );

  function switchMode(next: BandMode): void {
    setMode(next);
    if (next === 'sum') {
      onChange({
        ...division,
        category_sum: parseSmallInt(sumText),
        category_max: null,
        category_min: null,
      });
      return;
    }
    onChange({
      ...division,
      category_sum: null,
      category_max: rangeMemory.max,
      category_min: rangeMemory.min,
    });
  }

  return (
    <View className="gap-5">
      <View>
        <FieldLabel>Gender</FieldLabel>
        <SegmentedControl
          options={GENDER_OPTIONS.map((gender) => ({
            value: gender,
            label: DIVISION_GENDER_LABELS[gender],
          }))}
          value={division.gender}
          onChange={(gender) => onChange({ ...division, gender })}
        />
      </View>

      <View>
        <FieldLabel>Level</FieldLabel>
        <View className="mb-3">
          <SegmentedControl
            options={[
              { value: 'range' as const, label: 'Category' },
              { value: 'sum' as const, label: 'Sum of pair' },
            ]}
            value={mode}
            onChange={switchMode}
          />
        </View>

        {mode === 'sum' ? (
          <>
            <TextInput
              value={sumText}
              onChangeText={(text) => {
                const digits = text.replace(/\D/g, '').slice(0, 2);
                setSumText(digits);
                onChange({ ...division, category_sum: parseSmallInt(digits) });
              }}
              keyboardType="number-pad"
              placeholder={String(DEFAULT_SUM)}
              placeholderTextColor={FORM_PLACEHOLDER_COLOR}
              accessibilityLabel="Sum of both players' categories"
              className={inputClassName(false, 'h-14 px-4 font-grotesk text-base text-neutral')}
            />
            <Text className="font-grotesk text-xs text-neutral/45 mt-2 leading-[17px]">
              Both players&apos; categories added together, {DIVISION_SUM_MIN}–{DIVISION_SUM_MAX}{' '}
              (e.g. a 6th and a 7th make Sum 13).
            </Text>
          </>
        ) : (
          <CategoryRangePicker
            categoryMax={division.category_max ?? rangeMemory.max}
            categoryMin={division.category_min ?? rangeMemory.min}
            onChange={(categoryMax, categoryMin) => {
              const normalized = normalizeCommunityPostDivision({
                ...division,
                category_sum: null,
                category_max: categoryMax,
                category_min: categoryMin,
              });
              setRangeMemory({
                max: normalized.category_max ?? categoryMax,
                min: normalized.category_min ?? categoryMin,
              });
              onChange(normalized);
            }}
          />
        )}
      </View>

      {showExtras ? (
        <>
          <View>
            <FieldLabel hint="Optional">Age bracket</FieldLabel>
            <View className="flex-row gap-2.5">
              <TextInput
                value={division.age_min !== null ? String(division.age_min) : ''}
                onChangeText={(text) => onChange({ ...division, age_min: parseSmallInt(text) })}
                keyboardType="number-pad"
                maxLength={2}
                placeholder="From (e.g. 40)"
                placeholderTextColor={FORM_PLACEHOLDER_COLOR}
                accessibilityLabel="Minimum age"
                className={inputClassName(
                  false,
                  'flex-1 h-14 px-4 font-grotesk text-base text-neutral',
                )}
              />
              <TextInput
                value={division.age_max !== null ? String(division.age_max) : ''}
                onChangeText={(text) => onChange({ ...division, age_max: parseSmallInt(text) })}
                keyboardType="number-pad"
                maxLength={2}
                placeholder="Up to (e.g. 14)"
                placeholderTextColor={FORM_PLACEHOLDER_COLOR}
                accessibilityLabel="Maximum age"
                className={inputClassName(
                  false,
                  'flex-1 h-14 px-4 font-grotesk text-base text-neutral',
                )}
              />
            </View>
          </View>

          <View>
            <FieldLabel hint="Optional">Custom name</FieldLabel>
            <TextInput
              value={division.label ?? ''}
              onChangeText={(text) =>
                onChange({ ...division, label: text.trim().length > 0 ? text : null })
              }
              maxLength={DIVISION_LABEL_MAX_LENGTH}
              placeholder="e.g. Beginners"
              placeholderTextColor={FORM_PLACEHOLDER_COLOR}
              className={inputClassName(false, 'h-14 px-4 font-grotesk text-base text-neutral')}
            />
          </View>
        </>
      ) : (
        <Pressable
          onPress={() => setShowExtras(true)}
          accessibilityRole="button"
          className="flex-row items-center gap-1.5 self-start"
          hitSlop={8}
        >
          <Ionicons name="add" size={16} color="rgba(228,228,228,0.60)" />
          <Text className="font-grotesk text-sm font-semibold text-neutral/60">
            Age bracket or custom name
          </Text>
        </Pressable>
      )}
    </View>
  );
}

type PostCategoriesFieldsProps = {
  form: CreatePostForm;
  required: boolean;
};

export function PostCategoriesFields({ form, required }: PostCategoriesFieldsProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [draft, setDraft] = useState<CommunityPostDivisionInput>(emptyDivision);
  // Bumped per open so the editor re-seeds its local mode/memory state.
  const [editorSession, setEditorSession] = useState(0);

  const fieldError = sheetOpen ? validateDivisionFields(draft) : null;
  const conflict = sheetOpen
    ? findDivisionConflict(draft, form.divisions, editingIndex)
    : ({ kind: 'none' } as const);
  const conflictingLabel =
    conflict.kind !== 'none' ? formatDivision(form.divisions[conflict.index]) : null;
  const blocked = fieldError !== null || conflict.kind === 'duplicate';
  const atLimit = form.divisions.length >= MAX_DIVISIONS;

  function openEditor(index: number | null): void {
    const base = index !== null ? form.divisions[index] : undefined;
    // New rows start from the last category's gender, the common case when listing several.
    const last = form.divisions[form.divisions.length - 1];
    setEditingIndex(index);
    setDraft(base ?? { ...emptyDivision(), gender: last?.gender ?? 'open' });
    setEditorSession((value) => value + 1);
    setSheetOpen(true);
  }

  function saveDraft(): void {
    if (blocked) return;
    if (editingIndex === null && atLimit) return;
    const normalized = normalizeCommunityPostDivision({
      ...draft,
      label: draft.label !== null ? draft.label.trim() : null,
    });
    const next = [...form.divisions];
    if (editingIndex === null) {
      next.push(normalized);
    } else {
      next[editingIndex] = normalized;
    }
    form.setDivisions(next);
    setSheetOpen(false);
  }

  function removeDivision(index: number): void {
    form.setDivisions(form.divisions.filter((_, i) => i !== index));
  }

  const saveLabel =
    conflict.kind === 'overlap'
      ? editingIndex === null
        ? 'Add anyway'
        : 'Save anyway'
      : editingIndex === null
        ? 'Add category'
        : 'Save category';

  return (
    <View>
      <FieldLabel
        required={required}
        hint={required ? undefined : form.divisions.length === 0 ? 'All levels' : 'Optional'}
      >
        Categories
      </FieldLabel>

      {form.divisions.length > 0 ? (
        <View className="flex-row flex-wrap gap-2 mb-2.5">
          {form.divisions.map((division, index) => (
            <View
              key={`${index}-${formatDivision(division)}`}
              className="flex-row items-center rounded-xl bg-surface-2 border border-neutral/10 pl-3"
            >
              <Pressable
                onPress={() => openEditor(index)}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${formatDivision(division)}`}
                className="py-2.5 pr-1"
              >
                <Text className="font-grotesk text-sm font-semibold text-neutral">
                  {formatDivision(division)}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => removeDivision(index)}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${formatDivision(division)}`}
                hitSlop={6}
                className="px-2.5 py-2.5"
              >
                <Ionicons name="close" size={15} color="rgba(228,228,228,0.50)" />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}

      {!atLimit ? (
        <Pressable
          onPress={() => openEditor(null)}
          accessibilityRole="button"
          className={`h-12 rounded-xl border border-dashed flex-row items-center justify-center gap-1.5 ${
            form.errors.divisions !== undefined ? 'border-[#E8706F]' : 'border-neutral/20'
          }`}
        >
          <Ionicons name="add" size={18} color="rgba(228,228,228,0.60)" />
          <Text className="font-grotesk text-sm font-semibold text-neutral/60">
            {form.divisions.length === 0 ? 'Add category' : 'Add another'}
          </Text>
        </Pressable>
      ) : (
        <Text className="font-grotesk text-xs text-neutral/45">
          Maximum of {MAX_DIVISIONS} categories reached.
        </Text>
      )}
      <FieldError message={form.errors.divisions} />

      <AppBottomSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editingIndex === null ? 'New category' : 'Edit category'}
        showClose
        maxHeight="78%"
        keyboardAware
        footer={
          <View className="gap-2.5">
            {fieldError !== null ? <FieldError message={fieldError} /> : null}
            {fieldError === null && conflict.kind === 'duplicate' ? (
              <FieldError
                message={`${conflictingLabel ?? 'This category'} is already on the list. Change the gender, level or age bracket.`}
              />
            ) : null}
            {fieldError === null && conflict.kind === 'overlap' ? (
              <View className="flex-row items-start gap-1.5">
                <Ionicons
                  name="warning-outline"
                  size={14}
                  color={FORM_WARNING_COLOR}
                  style={{ marginTop: 2 }}
                />
                <Text className="font-grotesk text-[13px] leading-[18px] text-warning flex-1">
                  Overlaps with {conflictingLabel}. Players at the shared level could enter either
                  one. Keep it only if that is intended.
                </Text>
              </View>
            ) : null}
            <Pressable
              onPress={saveDraft}
              disabled={blocked}
              accessibilityRole="button"
              accessibilityState={{ disabled: blocked }}
              className={`h-12 rounded-xl items-center justify-center border ${
                conflict.kind === 'overlap' && !blocked
                  ? 'bg-surface-3 border-neutral/15'
                  : 'bg-primary border-primary-hi'
              }`}
              style={{ opacity: blocked ? 0.45 : 1 }}
            >
              <Text className="font-grotesk text-base font-bold text-neutral">{saveLabel}</Text>
            </Pressable>
          </View>
        }
      >
        <DivisionEditor key={editorSession} division={draft} onChange={setDraft} />
        {/* Keeps the last field clear of the pinned footer. */}
        <View className="h-36" />
      </AppBottomSheet>
    </View>
  );
}
