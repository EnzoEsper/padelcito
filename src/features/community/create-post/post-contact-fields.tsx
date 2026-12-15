import { Switch } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, View, Text, TextInput } from '@/tw';
import { formatArgentinaWhatsAppNational } from '@/lib/argentina-whatsapp-phone';
import {
  AUTHOR_ORGANIZER_KEY,
  MAX_ORGANIZER_CONTACTS,
  ORGANIZER_NAME_MAX_LENGTH,
  canRemoveOrganizer,
  countOrganizerContacts,
  createOrganizerExtraDraft,
  removeOrganizer,
  resolveMainOrganizerKey,
  type OrganizerContactsDraft,
  type OrganizerExtraDraft,
} from '@/features/community/create-post/create-post-organizers';
import {
  FieldError,
  FieldLabel,
  FORM_PLACEHOLDER_COLOR,
  inputClassName,
} from '@/features/community/create-post/components/form-field';

const SWITCH_TRACK = { false: '#232429', true: '#5E70B8' } as const;

type PostContactFieldsProps = {
  contacts: OrganizerContactsDraft;
  /** The event creator's display name; null while the profile loads. */
  authorName: string | null;
  authorPhoneE164: string | null;
  authorPhoneVerified: boolean;
  onChange: (contacts: OrganizerContactsDraft) => void;
  error?: string | null;
  /** Messages for individual extra rows, keyed by the row's draft key. */
  rowErrors?: Record<string, string>;
  /**
   * Editing a stored event: the creator is a removable row and saved numbers are fixed.
   * Creating: the creator's number is an "Include my number" switch.
   */
  isEditing?: boolean;
  /** Live event: the last verified number cannot be removed. */
  keepOneConfirmed?: boolean;
};

type MainRadioProps = {
  selected: boolean;
  onPress: () => void;
  label: string;
};

function MainRadio({ selected, onPress, label }: MainRadioProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      hitSlop={8}
      className="flex-row items-center gap-1.5"
    >
      <View
        className={`w-[18px] h-[18px] rounded-full border items-center justify-center ${
          selected ? 'border-primary-hi' : 'border-neutral/30'
        }`}
      >
        {selected ? <View className="w-2 h-2 rounded-full bg-[#8FA0E8]" /> : null}
      </View>
      <Text
        className={`font-grotesk text-xs font-semibold ${
          selected ? 'text-neutral' : 'text-neutral/50'
        }`}
      >
        Main
      </Text>
    </Pressable>
  );
}

type RemoveButtonProps = {
  onPress: () => void;
  label: string;
};

function RemoveButton({ onPress, label }: RemoveButtonProps) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={14}>
      <Ionicons name="trash-outline" size={17} color="rgba(228,228,228,0.50)" />
    </Pressable>
  );
}

type AddRowProps = {
  onPress: () => void;
  label: string;
};

function AddRow({ onPress, label }: AddRowProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className="border-t border-neutral/10 px-4 h-12 flex-row items-center gap-1.5"
    >
      <Ionicons name="add" size={18} color="rgba(228,228,228,0.60)" />
      <Text className="font-grotesk text-sm font-semibold text-neutral/60">{label}</Text>
    </Pressable>
  );
}

/**
 * Organizer WhatsApp numbers. Creating, the author's number is an on/off switch: nothing is
 * locked yet and publish validation catches an empty list. Editing, the creator is listed like
 * everyone else under their own name and "Remove" only shows when it is possible, since a live
 * event must keep a verified number. With two or more numbers a "Main" radio picks the one
 * players see first.
 */
export function PostContactFields({
  contacts,
  authorName,
  authorPhoneE164,
  authorPhoneVerified,
  onChange,
  error = null,
  rowErrors = {},
  isEditing = false,
  keepOneConfirmed = false,
}: PostContactFieldsProps) {
  const hasAuthorPhone = authorPhoneE164 !== null;
  const authorIncluded = contacts.includeAuthor && hasAuthorPhone;
  const total = countOrganizerContacts(contacts, authorPhoneE164);
  const mainKey = resolveMainOrganizerKey(contacts, authorPhoneE164);
  const showMainSelector = total >= 2;
  const canAddMore = total < MAX_ORGANIZER_CONTACTS;
  const author = { phoneE164: authorPhoneE164, verified: authorPhoneVerified };

  function canRemove(key: string): boolean {
    return !isEditing || canRemoveOrganizer(contacts, author, key, keepOneConfirmed);
  }

  const hasFixedOrganizer =
    isEditing &&
    ((authorIncluded && !canRemove(AUTHOR_ORGANIZER_KEY)) ||
      contacts.extras.some((extra) => !canRemove(extra.key)));

  function updateExtra(key: string, patch: Partial<OrganizerExtraDraft>): void {
    onChange({
      ...contacts,
      extras: contacts.extras.map((extra) => (extra.key === key ? { ...extra, ...patch } : extra)),
    });
  }

  function remove(key: string): void {
    onChange(removeOrganizer(contacts, authorPhoneE164, key));
  }

  function addExtra(): void {
    if (!canAddMore) return;
    onChange({ ...contacts, extras: [...contacts.extras, createOrganizerExtraDraft()] });
  }

  function setMain(key: string): void {
    onChange({ ...contacts, mainKey: key });
  }

  return (
    <View>
      <FieldLabel required hint={`${total}/${MAX_ORGANIZER_CONTACTS}`}>
        Organizer WhatsApp
      </FieldLabel>

      <View
        className={inputClassName(error !== null && total === 0, 'overflow-hidden')}
        accessibilityRole={showMainSelector ? 'radiogroup' : undefined}
      >
        {!isEditing ? (
          <View className="px-4 py-3 flex-row items-center gap-3">
            <View className="flex-1 gap-0.5">
              <Text className="font-grotesk text-[15px] font-semibold text-neutral">
                Include my number
              </Text>
              {hasAuthorPhone ? (
                <View className="flex-row items-center gap-1.5 flex-wrap">
                  <Text className="font-grotesk text-[13px] text-neutral/55">
                    {formatArgentinaWhatsAppNational(authorPhoneE164)}
                  </Text>
                  {authorPhoneVerified ? (
                    <View className="flex-row items-center gap-1">
                      <Ionicons name="shield-checkmark" size={12} color="#5BE0A6" />
                      <Text className="font-grotesk text-xs text-success">Verified</Text>
                    </View>
                  ) : null}
                </View>
              ) : (
                <Text className="font-grotesk text-[13px] text-neutral/45">
                  Add a WhatsApp number to your profile first.
                </Text>
              )}
            </View>
            {authorIncluded && showMainSelector ? (
              <MainRadio
                selected={mainKey === AUTHOR_ORGANIZER_KEY}
                onPress={() => setMain(AUTHOR_ORGANIZER_KEY)}
                label="Make my number the main organizer"
              />
            ) : null}
            <Switch
              value={authorIncluded}
              disabled={!hasAuthorPhone}
              onValueChange={(value) =>
                value
                  ? onChange({ ...contacts, includeAuthor: true })
                  : remove(AUTHOR_ORGANIZER_KEY)
              }
              trackColor={SWITCH_TRACK}
              thumbColor="#E4E4E4"
              ios_backgroundColor={SWITCH_TRACK.false}
              accessibilityLabel="Include my WhatsApp number on the event"
            />
          </View>
        ) : authorIncluded ? (
          <View className="px-4 py-3 flex-row items-center gap-4">
            <View className="flex-1 gap-0.5">
              <View className="flex-row items-center gap-1.5">
                <Text
                  className="font-grotesk text-[15px] font-semibold text-neutral shrink"
                  numberOfLines={1}
                >
                  {authorName ?? 'You'}
                </Text>
                {authorName !== null ? (
                  <Text className="font-grotesk text-[13px] text-neutral/45">(you)</Text>
                ) : null}
              </View>
              <View className="flex-row items-center gap-1.5 flex-wrap">
                <Text className="font-grotesk text-[13px] text-neutral/55">
                  {formatArgentinaWhatsAppNational(authorPhoneE164)}
                </Text>
                {authorPhoneVerified ? (
                  <View className="flex-row items-center gap-1">
                    <Ionicons name="shield-checkmark" size={12} color="#5BE0A6" />
                    <Text className="font-grotesk text-xs text-success">Verified</Text>
                  </View>
                ) : null}
              </View>
            </View>
            {showMainSelector ? (
              <MainRadio
                selected={mainKey === AUTHOR_ORGANIZER_KEY}
                onPress={() => setMain(AUTHOR_ORGANIZER_KEY)}
                label="Make yourself the main organizer"
              />
            ) : null}
            {canRemove(AUTHOR_ORGANIZER_KEY) ? (
              <RemoveButton
                onPress={() => remove(AUTHOR_ORGANIZER_KEY)}
                label="Remove your number from the event"
              />
            ) : null}
          </View>
        ) : null}
        {isEditing && !hasAuthorPhone ? (
          <Text className="px-4 py-3 font-grotesk text-[13px] text-neutral/45">
            To list your own number, add WhatsApp to your profile first.
          </Text>
        ) : null}

        {contacts.extras.map((extra, index) => {
          const rowError = rowErrors[extra.key];
          const saved = extra.saved;
          return (
            <View key={extra.key} className="border-t border-neutral/10 px-4 py-3">
              <View className="flex-row items-center justify-between mb-2">
                <Text className="font-mono text-[10px] tracking-[0.1em] uppercase text-neutral/45">
                  Organizer {index + (authorIncluded ? 2 : 1)}
                </Text>
                <View className="flex-row items-center gap-4">
                  {showMainSelector ? (
                    <MainRadio
                      selected={mainKey === extra.key}
                      onPress={() => setMain(extra.key)}
                      label={`Make organizer ${index + (authorIncluded ? 2 : 1)} the main organizer`}
                    />
                  ) : null}
                  {canRemove(extra.key) ? (
                    <RemoveButton onPress={() => remove(extra.key)} label="Remove organizer" />
                  ) : null}
                </View>
              </View>
              <View className="flex-row gap-2">
                {saved !== undefined ? (
                  <View className="flex-[3] h-12 justify-center">
                    <Text className="font-grotesk text-[15px] text-neutral">
                      {formatArgentinaWhatsAppNational(saved.phoneE164) || saved.phoneE164}
                    </Text>
                    <View className="flex-row items-center gap-1">
                      <Ionicons
                        name={saved.confirmed ? 'shield-checkmark' : 'time-outline'}
                        size={12}
                        color={saved.confirmed ? '#5BE0A6' : 'rgba(228,228,228,0.55)'}
                      />
                      <Text
                        className={`font-grotesk text-xs ${
                          saved.confirmed ? 'text-success' : 'text-neutral/55'
                        }`}
                      >
                        {saved.confirmed ? 'Verified' : 'Pending verification'}
                      </Text>
                    </View>
                  </View>
                ) : (
                  <TextInput
                    value={extra.phoneText}
                    onChangeText={(value) => updateExtra(extra.key, { phoneText: value })}
                    placeholder="11 2345-6789"
                    placeholderTextColor={FORM_PLACEHOLDER_COLOR}
                    keyboardType="phone-pad"
                    accessibilityLabel="Organizer WhatsApp number"
                    className={`flex-[3] h-12 rounded-lg bg-surface-2 border px-3 font-grotesk text-[15px] text-neutral ${
                      rowError !== undefined ? 'border-[#E8706F]' : 'border-neutral/10'
                    }`}
                  />
                )}
                <TextInput
                  value={extra.name}
                  onChangeText={(value) => updateExtra(extra.key, { name: value })}
                  placeholder="Name"
                  placeholderTextColor={FORM_PLACEHOLDER_COLOR}
                  maxLength={ORGANIZER_NAME_MAX_LENGTH}
                  accessibilityLabel="Organizer name, optional"
                  className="flex-[2] h-12 rounded-lg bg-surface-2 border border-neutral/10 px-3 font-grotesk text-[15px] text-neutral"
                />
              </View>
              <FieldError message={rowError} />
            </View>
          );
        })}

        {isEditing && canAddMore && hasAuthorPhone && !authorIncluded ? (
          <AddRow
            onPress={() => onChange({ ...contacts, includeAuthor: true })}
            label="Add my number"
          />
        ) : null}
        {canAddMore ? <AddRow onPress={addExtra} label="Add another organizer" /> : null}
      </View>

      {/* Row-level problems are already shown on their row. */}
      <FieldError message={Object.keys(rowErrors).length === 0 ? error : null} />

      {contacts.extras.length > 0 ? (
        <Text className="font-grotesk text-xs leading-[17px] text-neutral/45 mt-2">
          {isEditing
            ? 'To change a number, remove it and add the new one. Players see new numbers once a moderator verifies them.'
            : 'Numbers other than yours are checked by a moderator on WhatsApp. Players only see them once confirmed.'}
        </Text>
      ) : null}
      {hasFixedOrganizer ? (
        <Text className="font-grotesk text-xs leading-[17px] text-neutral/45 mt-2">
          {keepOneConfirmed
            ? 'Your event needs one verified number. You can remove it once another one is verified.'
            : 'Your event needs at least one number. To remove this one, add another first.'}
        </Text>
      ) : null}
    </View>
  );
}
