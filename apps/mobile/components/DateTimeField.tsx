import { useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing, typography } from '../theme';

type PickerMode = 'date' | 'time';

export function formatDate(d: Date) {
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatTime(d: Date) {
  return d.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}

interface DateTimeFieldProps {
  mode: PickerMode;
  value: Date | null;
  onChange: (value: Date | null) => void;
  placeholder?: string;
  minimumDate?: Date;
  /** Show a clear button for optional fields */
  clearable?: boolean;
}

/**
 * Looks like a text field; tapping it opens the system date or time picker.
 * iOS shows the picker in a bottom sheet with a Done button, Android uses its
 * own dialog.
 */
export default function DateTimeField({
  mode,
  value,
  onChange,
  placeholder = mode === 'date' ? 'Select date' : 'Select time',
  minimumDate,
  clearable,
}: DateTimeFieldProps) {
  const [open, setOpen] = useState(false);
  // iOS: the wheel's value before the user taps Done
  const [draft, setDraft] = useState<Date>(value ?? defaultValue(mode));

  const show = () => {
    const start = value ?? defaultValue(mode);
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        mode,
        value: start,
        minimumDate,
        onChange: (event, picked) => {
          if (event.type === 'set' && picked) onChange(picked);
        },
      });
      return;
    }
    setDraft(start);
    setOpen(true);
  };

  const onIosChange = (_e: DateTimePickerEvent, picked?: Date) => {
    if (picked) setDraft(picked);
  };

  const text = value
    ? mode === 'date'
      ? formatDate(value)
      : formatTime(value)
    : placeholder;

  return (
    <>
      <TouchableOpacity
        style={styles.field}
        onPress={show}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={value ? text : placeholder}
      >
        <Ionicons
          name={mode === 'date' ? 'calendar-outline' : 'time-outline'}
          size={18}
          color={colors.textMuted}
          style={{ marginRight: 8 }}
        />
        <Text
          style={[styles.text, !value && { color: colors.textMuted }]}
          numberOfLines={1}
        >
          {text}
        </Text>
        {clearable && value && (
          <TouchableOpacity
            onPress={() => onChange(null)}
            hitSlop={8}
            accessibilityLabel="Clear"
          >
            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        )}
      </TouchableOpacity>

      {Platform.OS === 'ios' && (
        <Modal
          visible={open}
          transparent
          animationType="slide"
          onRequestClose={() => setOpen(false)}
        >
          <Pressable style={styles.backdrop} onPress={() => setOpen(false)} />
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <TouchableOpacity onPress={() => setOpen(false)} hitSlop={8}>
                <Text style={styles.cancel}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  onChange(draft);
                  setOpen(false);
                }}
                hitSlop={8}
              >
                <Text style={styles.done}>Done</Text>
              </TouchableOpacity>
            </View>
            <DateTimePicker
              mode={mode}
              value={draft}
              onChange={onIosChange}
              display={mode === 'date' ? 'inline' : 'spinner'}
              minimumDate={minimumDate}
              minuteInterval={mode === 'time' ? 5 : undefined}
              accentColor={colors.primary}
              themeVariant="light"
            />
          </View>
        </Modal>
      )}
    </>
  );
}

function defaultValue(mode: PickerMode) {
  const d = new Date();
  if (mode === 'time') {
    // Next full hour
    d.setHours(d.getHours() + 1, 0, 0, 0);
  }
  return d;
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: 14,
    marginBottom: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  text: {
    flex: 1,
    fontSize: 15,
    color: colors.text,
    paddingVertical: 10,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingBottom: spacing.xl,
    alignItems: 'center',
  },
  sheetHeader: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  cancel: {
    ...typography.body,
    color: colors.textSecondary,
  },
  done: {
    ...typography.label,
    color: colors.primary,
  },
});
