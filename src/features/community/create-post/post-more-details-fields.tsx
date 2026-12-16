import { Pressable, View, Text, TextInput } from '@/tw';
import { POST_TAG_LABELS, TAG_GROUPS } from '@/features/community/post-display';
import {
  FieldError,
  FORM_PLACEHOLDER_COLOR,
  inputClassName,
} from '@/features/community/create-post/components/form-field';
import {
  DESCRIPTION_MAX_LENGTH,
  MAX_TAGS,
} from '@/features/community/create-post/create-post-validation';
import type { CreatePostForm } from '@/features/community/create-post/use-create-post-form';

type FieldsProps = {
  form: CreatePostForm;
};

export function PostDescriptionField({ form }: FieldsProps) {
  const length = form.description.trim().length;
  // Only surface the counter when the organizer is close to the limit.
  const showCounter = length > DESCRIPTION_MAX_LENGTH * 0.8;

  return (
    <View>
      <TextInput
        value={form.description}
        onChangeText={form.setDescription}
        placeholder="Prizes, schedule, what to bring. Skip it if the flyer says it all."
        placeholderTextColor={FORM_PLACEHOLDER_COLOR}
        multiline
        textAlignVertical="top"
        accessibilityLabel="Description"
        className={inputClassName(
          form.errors.description !== undefined,
          'min-h-[108px] px-4 py-3 font-grotesk text-base text-neutral',
        )}
      />
      <FieldError message={form.errors.description} />
      {showCounter && form.errors.description === undefined ? (
        <Text className="font-mono text-[10px] text-neutral/38 mt-2 text-right">
          {length}/{DESCRIPTION_MAX_LENGTH}
        </Text>
      ) : null}
    </View>
  );
}

export function PostTagsField({ form }: FieldsProps) {
  const atLimit = form.tags.length >= MAX_TAGS;

  return (
    <View className="gap-4">
      {TAG_GROUPS.map((group) => (
        <View key={group.id}>
          <Text className="font-mono text-[10px] uppercase tracking-widest text-neutral/45 mb-2">
            {group.label}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {group.tags.map((tag) => {
              const active = form.tags.includes(tag);
              const disabled = atLimit && !active;
              return (
                <Pressable
                  key={tag}
                  onPress={() => form.toggleTag(tag)}
                  disabled={disabled}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: active, disabled }}
                  className={`px-3 py-2 rounded-full border ${
                    active ? 'bg-primary border-primary-hi' : 'bg-surface-1 border-neutral/10'
                  }`}
                  style={{ opacity: disabled ? 0.4 : 1 }}
                >
                  <Text
                    className={`font-grotesk text-[13px] font-semibold ${
                      active ? 'text-neutral' : 'text-neutral/60'
                    }`}
                  >
                    {POST_TAG_LABELS[tag]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
      {atLimit ? (
        <Text className="font-grotesk text-xs text-neutral/45">
          Maximum of {MAX_TAGS} selected.
        </Text>
      ) : null}
      <FieldError message={form.errors.tags} />
    </View>
  );
}
