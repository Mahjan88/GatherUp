import React, { ReactNode } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  Pressable,
  TouchableOpacity,
  ScrollView,
  Dimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing, typography, GUTTER } from '../theme';
import { useKeyboardHeight } from '../lib/keyboard';

const { height } = Dimensions.get('window');
/** Room left above the sheet for the status bar when the keyboard is open */
const KEYBOARD_TOP_GAP = 60;

interface SlideUpModalProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  scrollable?: boolean;
  minHeight?: number;
  maxHeight?: number;
}

export default function SlideUpModal({
  visible,
  onClose,
  title,
  children,
  scrollable = true,
  minHeight = 0.6,
  maxHeight = 0.85,
}: SlideUpModalProps) {
  const keyboardHeight = useKeyboardHeight();
  // With the keyboard up, fit the sheet in the space above it
  const sizing = keyboardHeight
    ? {
        // A fixed height: the scrolling content collapses with only a max
        height: Math.min(
          height * maxHeight,
          height - keyboardHeight - KEYBOARD_TOP_GAP
        ),
      }
    : { minHeight: height * minHeight, maxHeight: height * maxHeight };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={true}
      onRequestClose={onClose}
    >
      {/* Lifts the sheet above the keyboard when a field inside is focused */}
      <View style={[styles.modalOverlay, { paddingBottom: keyboardHeight }]}>
        <Pressable style={styles.modalOverlayTouchable} onPress={onClose} />
        <View
          style={[
            styles.modalContainer,
            sizing,
          ]}
        >
          {/* Grabber */}
          <View style={styles.grabberRow}>
            <View style={styles.grabber} />
          </View>

          {/* Title row with close button */}
          <View style={styles.titleRow}>
            <Text style={styles.modalTitle} numberOfLines={1}>
              {title ?? ''}
            </Text>
            <TouchableOpacity
              style={styles.closeButton}
              onPress={onClose}
              hitSlop={8}
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Content */}
          {scrollable ? (
            <ScrollView
              showsVerticalScrollIndicator={false}
              bounces={true}
              style={styles.scrollView}
              contentContainerStyle={styles.scrollContent}
              keyboardShouldPersistTaps="handled"
            >
              {children}
            </ScrollView>
          ) : (
            <View style={styles.contentContainer}>{children}</View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
  },
  modalOverlayTouchable: {
    flex: 1,
  },
  modalContainer: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: GUTTER,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxxl,
  },
  grabberRow: {
    alignItems: 'center',
    paddingBottom: spacing.md,
  },
  grabber: {
    width: 40,
    height: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.border,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.lg,
    minHeight: 32,
  },
  modalTitle: {
    ...typography.h2,
    flex: 1,
    marginRight: spacing.md,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: spacing.xl,
  },
  contentContainer: {
    flex: 1,
  },
});
