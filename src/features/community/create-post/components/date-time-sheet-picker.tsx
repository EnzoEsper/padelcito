import { useEffect, useState } from 'react';
import { Platform, View as RNView } from 'react-native';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { AppBottomSheet } from '@/components/app-bottom-sheet';
import { Pressable, Text } from '@/tw';

type DateTimeSheetPickerProps = {
  visible: boolean;
  mode: 'date' | 'time';
  title: string;
  /** Shown when the picker opens; the field may still be empty. */
  value: Date;
  minimumDate?: Date;
  onConfirm: (value: Date) => void;
  onClose: () => void;
};

/**
 * Android shows the system dialog; iOS shows a spinner in a sheet and commits on Done, so the
 * preselected value can be accepted without scrolling.
 */
export function DateTimeSheetPicker({
  visible,
  mode,
  title,
  value,
  minimumDate,
  onConfirm,
  onClose,
}: DateTimeSheetPickerProps) {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    if (visible) {
      setDraft(value);
    }
    // Re-seed only when the sheet opens, not while the user is spinning the wheels.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (!visible) {
    return null;
  }

  if (Platform.OS !== 'ios') {
    return (
      <DateTimePicker
        value={value}
        mode={mode}
        display="default"
        is24Hour
        minimumDate={minimumDate}
        onChange={(event: DateTimePickerEvent, date?: Date) => {
          onClose();
          if (event.type === 'set' && date !== undefined) {
            onConfirm(date);
          }
        }}
      />
    );
  }

  return (
    <AppBottomSheet visible onClose={onClose} title={title} scrollable={false}>
      <RNView style={{ paddingBottom: 12 }}>
        <DateTimePicker
          value={draft}
          mode={mode}
          display="spinner"
          is24Hour
          minimumDate={minimumDate}
          themeVariant="dark"
          onChange={(_event: DateTimePickerEvent, date?: Date) => {
            if (date !== undefined) setDraft(date);
          }}
        />
        <Pressable
          onPress={() => {
            onConfirm(draft);
            onClose();
          }}
          accessibilityRole="button"
          className="mt-2 h-12 rounded-xl bg-primary border border-primary-hi items-center justify-center"
        >
          <Text className="font-grotesk text-base font-bold text-neutral">Done</Text>
        </Pressable>
      </RNView>
    </AppBottomSheet>
  );
}
