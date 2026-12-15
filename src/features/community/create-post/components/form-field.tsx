import type { ReactNode } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { View, Text } from '@/tw';

export const FORM_ERROR_COLOR = '#E8706F';
export const FORM_WARNING_COLOR = '#E0B15B';
export const FORM_PLACEHOLDER_COLOR = 'rgba(228,228,228,0.28)';

/** Shared input shell; swap the border when the field has an error. */
export function inputClassName(hasError: boolean, extra = ''): string {
  const border = hasError ? 'border-[#E8706F]' : 'border-neutral/10';
  return `rounded-xl bg-surface-1 border ${border} ${extra}`.trim();
}

type FieldErrorProps = {
  message: string | null | undefined;
};

/** Inline validation message; renders nothing when the field is valid. */
export function FieldError({ message }: FieldErrorProps) {
  if (message === null || message === undefined || message.length === 0) {
    return null;
  }
  return (
    <View className="flex-row items-start gap-1.5 mt-2" accessibilityLiveRegion="polite">
      <Ionicons name="alert-circle" size={14} color={FORM_ERROR_COLOR} style={{ marginTop: 2 }} />
      <Text className="font-grotesk text-[13px] leading-[18px] text-[#E8706F] flex-1">
        {message}
      </Text>
    </View>
  );
}

type FieldLabelProps = {
  children: string;
  /** Shown muted on the right, e.g. "Optional" or a character count. */
  hint?: string;
  required?: boolean;
};

export function FieldLabel({ children, hint, required = false }: FieldLabelProps) {
  return (
    <View className="flex-row items-center justify-between mb-2">
      <Text className="font-mono text-[11px] tracking-[0.13em] uppercase text-neutral/60">
        {children}
        {required ? <Text className="text-neutral/38"> *</Text> : null}
      </Text>
      {hint !== undefined ? (
        <Text className="font-mono text-[10px] tracking-[0.08em] uppercase text-neutral/38">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

type FormFieldProps = {
  label: string;
  hint?: string;
  required?: boolean;
  error?: string | null;
  /** Muted guidance under the control; hidden while an error is showing. */
  helper?: string;
  children: ReactNode;
};

export function FormField({
  label,
  hint,
  required = false,
  error = null,
  helper,
  children,
}: FormFieldProps) {
  const hasError = error !== null && error.length > 0;
  return (
    <View>
      <FieldLabel hint={hint} required={required}>
        {label}
      </FieldLabel>
      {children}
      <FieldError message={error} />
      {!hasError && helper !== undefined ? (
        <Text className="font-grotesk text-xs leading-[17px] text-neutral/45 mt-2">{helper}</Text>
      ) : null}
    </View>
  );
}
