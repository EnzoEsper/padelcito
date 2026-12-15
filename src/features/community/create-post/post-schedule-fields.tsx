import { useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, View, Text } from '@/tw';
import { DATE_OPTIONAL_TYPES } from '@/features/community/post-display';
import { DateTimeSheetPicker } from '@/features/community/create-post/components/date-time-sheet-picker';
import {
  FieldError,
  FieldLabel,
  inputClassName,
} from '@/features/community/create-post/components/form-field';
import type { CreatePostForm } from '@/features/community/create-post/use-create-post-form';

type ActivePicker = 'date' | 'time' | 'endDate' | 'endTime' | null;

const ICON_COLOR = 'rgba(228,228,228,0.45)';

function formatDateLabel(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

function formatTimeLabel(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

type ValueButtonProps = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  placeholder?: boolean;
  hasError?: boolean;
  onPress: () => void;
  accessibilityLabel: string;
};

function ValueButton({
  icon,
  label,
  placeholder = false,
  hasError = false,
  onPress,
  accessibilityLabel,
}: ValueButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      className={inputClassName(hasError, 'flex-1 h-14 px-4 flex-row items-center gap-2.5')}
    >
      <Ionicons name={icon} size={18} color={ICON_COLOR} />
      <Text
        className={`font-grotesk text-base flex-1 ${placeholder ? 'text-neutral/40' : 'text-neutral'}`}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

type AddChipProps = {
  label: string;
  onPress: () => void;
};

function AddChip({ label, onPress }: AddChipProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      hitSlop={6}
      className="flex-row items-center gap-1 rounded-full border border-neutral/15 px-3 py-1.5"
    >
      <Ionicons name="add" size={14} color="rgba(228,228,228,0.60)" />
      <Text className="font-grotesk text-[13px] font-semibold text-neutral/60">{label}</Text>
    </Pressable>
  );
}

function RemoveButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      className="w-10 h-14 items-center justify-center"
    >
      <Ionicons name="close" size={18} color={ICON_COLOR} />
    </Pressable>
  );
}

type PostScheduleFieldsProps = {
  form: CreatePostForm;
};

/**
 * Only the date is asked up front. Start time and end are opt-in chips so a quick post needs a
 * single tap here, while multi-day or timed events can still be described fully.
 */
export function PostScheduleFields({ form }: PostScheduleFieldsProps) {
  const [activePicker, setActivePicker] = useState<ActivePicker>(null);

  const dateOptional = DATE_OPTIONAL_TYPES.includes(form.type);
  const hasDate = form.datePart !== null;
  const today = new Date();
  const dateError = form.errors.eventDate;
  const endError = form.errors.eventEnd;
  const endDate = form.endDatePart ?? form.datePart;

  function addEnd(): void {
    form.setEndDatePart(form.datePart);
    form.setHasEventEnd(true);
    // A date-only end must be a later day, so ask for it straight away.
    if (!form.hasEventTime) {
      setActivePicker('endDate');
    }
  }

  return (
    <View>
      <FieldLabel required={!dateOptional} hint={dateOptional ? 'Optional' : undefined}>
        Date
      </FieldLabel>

      <View className="flex-row gap-2.5">
        <ValueButton
          icon="calendar-outline"
          label={form.datePart !== null ? formatDateLabel(form.datePart) : 'Select date'}
          placeholder={!hasDate}
          hasError={dateError !== undefined}
          onPress={() => setActivePicker('date')}
          accessibilityLabel="Event date"
        />
        {form.hasEventTime ? (
          <>
            <ValueButton
              icon="time-outline"
              label={formatTimeLabel(form.timePart)}
              hasError={dateError !== undefined}
              onPress={() => setActivePicker('time')}
              accessibilityLabel="Start time"
            />
            <RemoveButton label="Remove start time" onPress={() => form.setHasEventTime(false)} />
          </>
        ) : dateOptional && hasDate ? (
          <RemoveButton label="Clear date" onPress={() => form.setDatePart(null)} />
        ) : null}
      </View>
      <FieldError message={dateError} />

      {form.hasEventEnd && endDate !== null ? (
        <View className="mt-2.5">
          <View className="flex-row gap-2.5">
            <ValueButton
              icon="flag-outline"
              label={`Ends ${formatDateLabel(endDate)}`}
              hasError={endError !== undefined}
              onPress={() => setActivePicker('endDate')}
              accessibilityLabel="End date"
            />
            {form.hasEventTime ? (
              <ValueButton
                icon="time-outline"
                label={formatTimeLabel(form.endTimePart)}
                hasError={endError !== undefined}
                onPress={() => setActivePicker('endTime')}
                accessibilityLabel="End time"
              />
            ) : null}
            <RemoveButton label="Remove end" onPress={() => form.setHasEventEnd(false)} />
          </View>
          <FieldError message={endError} />
        </View>
      ) : null}

      {hasDate && (!form.hasEventTime || !form.hasEventEnd) ? (
        <View className="flex-row flex-wrap gap-2 mt-3">
          {!form.hasEventTime ? (
            <AddChip
              label="Start time"
              onPress={() => {
                form.setHasEventTime(true);
                setActivePicker('time');
              }}
            />
          ) : null}
          {!form.hasEventEnd ? <AddChip label="End" onPress={addEnd} /> : null}
        </View>
      ) : null}

      <DateTimeSheetPicker
        visible={activePicker === 'date'}
        mode="date"
        title="Event date"
        value={form.datePart ?? today}
        minimumDate={today}
        onConfirm={form.setDatePart}
        onClose={() => setActivePicker(null)}
      />
      <DateTimeSheetPicker
        visible={activePicker === 'time'}
        mode="time"
        title="Start time"
        value={form.timePart}
        onConfirm={form.setTimePart}
        onClose={() => setActivePicker(null)}
      />
      <DateTimeSheetPicker
        visible={activePicker === 'endDate'}
        mode="date"
        title="End date"
        value={endDate ?? today}
        minimumDate={form.datePart ?? today}
        onConfirm={form.setEndDatePart}
        onClose={() => setActivePicker(null)}
      />
      <DateTimeSheetPicker
        visible={activePicker === 'endTime'}
        mode="time"
        title="End time"
        value={form.endTimePart}
        onConfirm={form.setEndTimePart}
        onClose={() => setActivePicker(null)}
      />
    </View>
  );
}
