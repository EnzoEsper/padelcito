import type { ReactNode } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, View, Text } from '@/tw';

type CollapsibleFormSectionProps = {
  title: string;
  /** Live summary of what the section holds; shown while collapsed. */
  summary: string;
  icon: keyof typeof Ionicons.glyphMap;
  /** True when the organizer already entered something here. */
  filled: boolean;
  hasError?: boolean;
  expanded: boolean;
  onToggle: () => void;
  children: ReactNode;
};

/**
 * Optional section row. It expands in place without a layout animation, which avoids the
 * background flash the animated version produced on Android.
 */
export function CollapsibleFormSection({
  title,
  summary,
  icon,
  filled,
  hasError = false,
  expanded,
  onToggle,
  children,
}: CollapsibleFormSectionProps) {
  const borderClass = hasError ? 'border-[#E8706F]' : 'border-neutral/10';

  return (
    <View className={`rounded-2xl bg-surface-1 border ${borderClass} overflow-hidden`}>
      <Pressable
        onPress={onToggle}
        className="px-4 py-3.5 flex-row items-center gap-3"
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${title}. ${summary}`}
      >
        <View
          className={`w-9 h-9 rounded-xl items-center justify-center ${
            filled ? 'bg-primary/45' : 'bg-surface-3'
          }`}
        >
          <Ionicons
            name={icon}
            size={18}
            color={filled ? '#E4E4E4' : 'rgba(228,228,228,0.55)'}
          />
        </View>
        <View className="flex-1">
          <Text className="font-grotesk text-[15px] font-semibold text-neutral">{title}</Text>
          {!expanded ? (
            <Text
              className={`font-grotesk text-[13px] mt-0.5 ${
                filled ? 'text-neutral/70' : 'text-neutral/45'
              }`}
              numberOfLines={1}
            >
              {summary}
            </Text>
          ) : null}
        </View>
        <Ionicons
          name={expanded ? 'chevron-up' : filled ? 'create-outline' : 'add'}
          size={18}
          color="rgba(228,228,228,0.45)"
        />
      </Pressable>
      {expanded ? (
        <View className="px-4 pb-4 pt-1 border-t border-neutral/10">
          <View className="pt-4">{children}</View>
        </View>
      ) : null}
    </View>
  );
}
