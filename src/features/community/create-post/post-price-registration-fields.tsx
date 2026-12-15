import { useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, View, Text, TextInput } from '@/tw';
import { SegmentedControl } from '@/features/matches/create-match/components/segmented-control';
import { FEE_UNIT_LABELS, type CommunityPostFeeUnit } from '@/features/community/post-display';
import { DateTimeSheetPicker } from '@/features/community/create-post/components/date-time-sheet-picker';
import {
  FieldError,
  FieldLabel,
  FORM_PLACEHOLDER_COLOR,
  inputClassName,
} from '@/features/community/create-post/components/form-field';
import type { CreatePostForm } from '@/features/community/create-post/use-create-post-form';

const FEE_UNIT_OPTIONS: CommunityPostFeeUnit[] = ['per_player', 'per_pair', 'per_team'];
const ICON_COLOR = 'rgba(228,228,228,0.45)';

function formatDateLabel(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

type PostPriceRegistrationFieldsProps = {
  form: CreatePostForm;
};

export function PostPriceRegistrationFields({ form }: PostPriceRegistrationFieldsProps) {
  const [showDeadlinePicker, setShowDeadlinePicker] = useState(false);
  const isFree = form.entryFeeText.trim() === '0';
  const hasFee = form.entryFeeText.trim().length > 0 && !isFree;
  const today = new Date();

  return (
    <View className="gap-5">
      <View>
        <FieldLabel>Entry fee</FieldLabel>
        <View className="flex-row gap-2.5">
          <View
            className={inputClassName(
              form.errors.entryFee !== undefined,
              'flex-1 h-14 px-4 flex-row items-center gap-1.5',
            )}
          >
            <Text className="font-grotesk text-base text-neutral/45">$</Text>
            <TextInput
              value={isFree ? '' : form.entryFeeText}
              onChangeText={(text) => form.setEntryFeeText(text.replace(/\D/g, ''))}
              keyboardType="number-pad"
              placeholder={isFree ? 'Free' : '25000'}
              placeholderTextColor={isFree ? '#E4E4E4' : FORM_PLACEHOLDER_COLOR}
              accessibilityLabel="Entry fee in pesos"
              className="flex-1 h-full font-grotesk text-base text-neutral"
            />
          </View>
          <Pressable
            onPress={() => form.setEntryFeeText(isFree ? '' : '0')}
            accessibilityRole="switch"
            accessibilityState={{ checked: isFree }}
            className={`h-14 px-4 rounded-xl border justify-center ${
              isFree ? 'bg-primary border-primary-hi' : 'bg-surface-1 border-neutral/10'
            }`}
          >
            <Text
              className={`font-grotesk text-sm font-semibold ${isFree ? 'text-neutral' : 'text-neutral/60'}`}
            >
              Free
            </Text>
          </Pressable>
        </View>
        <FieldError message={form.errors.entryFee} />
        {hasFee ? (
          <View className="mt-2.5">
            <SegmentedControl
              options={FEE_UNIT_OPTIONS.map((unit) => ({
                value: unit,
                label: FEE_UNIT_LABELS[unit],
              }))}
              value={form.feeUnit}
              onChange={form.setFeeUnit}
            />
          </View>
        ) : null}
      </View>

      <View>
        <FieldLabel>Registration closes</FieldLabel>
        <View className="flex-row gap-2.5">
          <Pressable
            onPress={() => setShowDeadlinePicker(true)}
            accessibilityRole="button"
            accessibilityLabel="Registration deadline"
            className={inputClassName(
              form.errors.registrationDeadline !== undefined,
              'flex-1 h-14 px-4 flex-row items-center gap-2.5',
            )}
          >
            <Ionicons name="hourglass-outline" size={18} color={ICON_COLOR} />
            <Text
              className={`font-grotesk text-base flex-1 ${
                form.registrationDatePart !== null ? 'text-neutral' : 'text-neutral/40'
              }`}
            >
              {form.registrationDatePart !== null
                ? formatDateLabel(form.registrationDatePart)
                : 'No deadline'}
            </Text>
          </Pressable>
          {form.registrationDatePart !== null ? (
            <Pressable
              onPress={() => form.setRegistrationDatePart(null)}
              accessibilityRole="button"
              accessibilityLabel="Remove registration deadline"
              hitSlop={8}
              className="w-10 h-14 items-center justify-center"
            >
              <Ionicons name="close" size={18} color={ICON_COLOR} />
            </Pressable>
          ) : null}
        </View>
        <FieldError message={form.errors.registrationDeadline} />
      </View>

      <DateTimeSheetPicker
        visible={showDeadlinePicker}
        mode="date"
        title="Registration closes"
        value={form.registrationDatePart ?? today}
        minimumDate={today}
        onConfirm={form.setRegistrationDatePart}
        onClose={() => setShowDeadlinePicker(false)}
      />
    </View>
  );
}
