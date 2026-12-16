import { View, Text } from '@/tw';
import { CREATE_POST_BACK_TEXT_INSET } from '@/features/community/create-post/create-post-layout';

const DEFAULT_TOTAL_STEPS = 3;

type CreatePostStepHeaderProps = {
  /** 1-based position in the flow. */
  step: 1 | 2 | 3;
  /** 3 when creating; 2 when editing (the type step is skipped). */
  totalSteps?: 2 | 3;
  title: string;
  subtitle?: string;
};

export function CreatePostStepHeader({
  step,
  totalSteps = DEFAULT_TOTAL_STEPS,
  title,
  subtitle,
}: CreatePostStepHeaderProps) {
  const TOTAL_STEPS = totalSteps;
  return (
    <View className="mb-6">
      <View
        style={{ height: 44, paddingLeft: CREATE_POST_BACK_TEXT_INSET }}
        className="mb-3 flex-row items-center gap-3"
        accessibilityRole="progressbar"
        accessibilityLabel={`Step ${step} of ${TOTAL_STEPS}`}
        accessibilityValue={{ min: 1, max: TOTAL_STEPS, now: step }}
      >
        <View className="flex-1 flex-row gap-1.5">
          {Array.from({ length: TOTAL_STEPS }, (_, index) => (
            <View
              key={index}
              className={`flex-1 h-1 rounded-full ${index < step ? 'bg-primary-hi' : 'bg-neutral/10'}`}
            />
          ))}
        </View>
        <Text className="font-mono text-[10.5px] tracking-[1.5px] uppercase text-neutral/38">
          {step}/{TOTAL_STEPS}
        </Text>
      </View>
      <Text
        className="font-grotesk font-extrabold text-[28px] text-neutral"
        style={{ letterSpacing: -0.8 }}
      >
        {title}
      </Text>
      {subtitle !== undefined && subtitle.length > 0 ? (
        <Text className="font-grotesk text-sm text-neutral/60 mt-1.5 leading-5">{subtitle}</Text>
      ) : null}
    </View>
  );
}
