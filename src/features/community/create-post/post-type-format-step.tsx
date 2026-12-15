import { Ionicons } from '@expo/vector-icons';
import { Pressable, View, Text, TextInput } from '@/tw';
import {
  POST_SUBTYPE_LABELS,
  POST_TYPE_DESCRIPTIONS,
  POST_TYPE_LABELS,
  SUBTYPES_BY_TYPE,
  SUBTYPE_DESCRIPTIONS_BY_TYPE,
  type CommunityPostType,
} from '@/features/community/post-display';
import {
  FieldError,
  FieldLabel,
  FORM_PLACEHOLDER_COLOR,
  inputClassName,
} from '@/features/community/create-post/components/form-field';
import { SUBTYPE_NOTE_MAX_LENGTH } from '@/features/community/create-post/create-post-validation';
import type { CreatePostForm } from '@/features/community/create-post/use-create-post-form';

export const POST_TYPE_ICONS: Record<CommunityPostType, keyof typeof Ionicons.glyphMap> = {
  tournament: 'trophy-outline',
  social: 'people-outline',
  league: 'ribbon-outline',
  training: 'school-outline',
  special_event: 'sparkles-outline',
};

const TYPE_ORDER: CommunityPostType[] = [
  'tournament',
  'social',
  'league',
  'training',
  'special_event',
];

type PostTypeFormatStepProps = {
  form: CreatePostForm;
};

/**
 * Type tiles plus the selected type's formats. Picking a type preselects its most common
 * format, so one tap is enough to continue; nothing expands or collapses.
 */
export function PostTypeFormatStep({ form }: PostTypeFormatStepProps) {
  const formats = SUBTYPES_BY_TYPE[form.type];

  return (
    <View className="gap-7">
      <View>
        <FieldLabel>Event type</FieldLabel>
        <View className="flex-row flex-wrap gap-2.5" accessibilityRole="radiogroup">
          {TYPE_ORDER.map((type) => {
            const selected = form.type === type;
            return (
              <Pressable
                key={type}
                onPress={() => form.setType(type)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={POST_TYPE_LABELS[type]}
                style={{ width: '48.4%' }}
                className={`rounded-2xl border px-3.5 py-3.5 gap-2.5 ${
                  selected ? 'bg-primary/35 border-primary-hi' : 'bg-surface-1 border-neutral/10'
                }`}
              >
                <View className="flex-row items-center justify-between">
                  <Ionicons
                    name={POST_TYPE_ICONS[type]}
                    size={22}
                    color={selected ? '#E4E4E4' : 'rgba(228,228,228,0.60)'}
                  />
                  {selected ? (
                    <Ionicons name="checkmark-circle" size={18} color="#8FA0E8" />
                  ) : null}
                </View>
                <Text
                  className={`font-grotesk text-[15px] font-bold ${
                    selected ? 'text-neutral' : 'text-neutral/80'
                  }`}
                >
                  {POST_TYPE_LABELS[type]}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text className="font-grotesk text-sm text-neutral/55 leading-5 mt-3">
          {POST_TYPE_DESCRIPTIONS[form.type]}.
        </Text>
      </View>

      <View>
        <FieldLabel>Format</FieldLabel>
        <View
          className="rounded-2xl border border-neutral/10 bg-surface-1 overflow-hidden"
          accessibilityRole="radiogroup"
        >
          {formats.map((subtype, index) => {
            const selected = form.subtype === subtype;
            const description = SUBTYPE_DESCRIPTIONS_BY_TYPE[form.type][subtype];
            return (
              <Pressable
                key={subtype}
                onPress={() => form.setSubtype(subtype)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                className={`px-4 py-3.5 flex-row items-start gap-3 ${
                  index > 0 ? 'border-t border-neutral/10' : ''
                } ${selected ? 'bg-primary/25' : ''}`}
              >
                <View
                  className={`w-5 h-5 rounded-full border mt-0.5 items-center justify-center ${
                    selected ? 'border-primary-hi' : 'border-neutral/30'
                  }`}
                >
                  {selected ? <View className="w-2.5 h-2.5 rounded-full bg-[#8FA0E8]" /> : null}
                </View>
                <View className="flex-1 gap-0.5">
                  <Text
                    className={`font-grotesk text-[15px] font-semibold ${
                      selected ? 'text-neutral' : 'text-neutral/80'
                    }`}
                  >
                    {POST_SUBTYPE_LABELS[subtype]}
                  </Text>
                  {description !== undefined ? (
                    <Text className="font-grotesk text-[13px] leading-[18px] text-neutral/50">
                      {description}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
        <FieldError message={form.errors.subtype} />

        {form.subtype === 'other' ? (
          <View className="mt-4">
            <FieldLabel
              required
              hint={`${form.subtypeNote.trim().length}/${SUBTYPE_NOTE_MAX_LENGTH}`}
            >
              Describe the format
            </FieldLabel>
            <TextInput
              value={form.subtypeNote}
              onChangeText={form.setSubtypeNote}
              placeholder="e.g. Round robin, then playoffs"
              placeholderTextColor={FORM_PLACEHOLDER_COLOR}
              maxLength={SUBTYPE_NOTE_MAX_LENGTH}
              className={inputClassName(
                form.errors.subtypeNote !== undefined,
                'h-14 px-4 font-grotesk text-base text-neutral',
              )}
            />
            <FieldError message={form.errors.subtypeNote} />
          </View>
        ) : null}
      </View>
    </View>
  );
}
