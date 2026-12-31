import { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import SlideUpModal from './SlideUpModal';
import { Avatar, Button, Ionicons, SearchBar, TextField } from './ui';
import { colors, radius, spacing, typography } from '../theme';
import { Person, PhoneInvite } from '../types/event';
import { formatPhone, normalizePhone } from '../lib/phone';

export type { Person };

interface PeopleSelectorProps {
  label: string;
  selectedPeople: Person[];
  onAdd: () => void;
  onRemove: (id: string) => void;
  addButtonText: string;
  modalVisible: boolean;
  onModalClose: () => void;
  modalTitle: string;
  availablePeople: Person[];
  onTogglePerson: (person: Person) => void;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  showSearch?: boolean;
  /**
   * Pass these to offer "Invite by Phone Number" in the popup, for people who
   * aren't on GatherUp yet. onAddPhone gets a normalized number (+12065550123).
   */
  phoneInvites?: PhoneInvite[];
  onAddPhone?: (phone: string) => void;
  onRemovePhone?: (id: string) => void;
}

function CheckCircle({ checked }: { checked: boolean }) {
  return (
    <View style={[styles.checkbox, checked && styles.checkboxActive]}>
      {checked && (
        <Ionicons name="checkmark" size={15} color={colors.primaryOn} />
      )}
    </View>
  );
}

export default function PeopleSelector({
  label,
  selectedPeople,
  onAdd,
  onRemove,
  addButtonText,
  modalVisible,
  onModalClose,
  modalTitle,
  availablePeople,
  onTogglePerson,
  searchQuery = '',
  onSearchChange,
  showSearch = true,
  phoneInvites = [],
  onAddPhone,
  onRemovePhone,
}: PeopleSelectorProps) {
  const [phoneInput, setPhoneInput] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);

  const addPhone = () => {
    // Ignore the keyboard's Done key on an empty field
    if (!onAddPhone || !phoneInput.trim()) return;
    const phone = normalizePhone(phoneInput);
    if (!phone) {
      setPhoneError('Enter a valid phone number, e.g. (206) 555-0123');
      return;
    }
    if (phoneInvites.some((p) => p.phone === phone)) {
      setPhoneError('That number is already invited');
      return;
    }
    onAddPhone(phone);
    setPhoneInput('');
    setPhoneError(null);
  };

  const closeModal = () => {
    setPhoneInput('');
    setPhoneError(null);
    onModalClose();
  };

  const phoneChip = (invite: PhoneInvite) => (
    <View key={invite.id} style={[styles.chip, styles.phoneChip]}>
      <Ionicons name="call-outline" size={14} color={colors.text} />
      <Text style={styles.chipName}>{formatPhone(invite.phone)}</Text>
      {onRemovePhone && (
        <TouchableOpacity
          onPress={() => onRemovePhone(invite.id)}
          hitSlop={8}
          accessibilityLabel={`Remove ${formatPhone(invite.phone)}`}
        >
          <Ionicons name="close-circle" size={16} color={colors.textMuted} />
        </TouchableOpacity>
      )}
    </View>
  );

  const filteredPeople = availablePeople.filter((p) =>
    p.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>

      {/* Selected People Chips */}
      {(selectedPeople.length > 0 || phoneInvites.length > 0) && (
        <View style={styles.chipsContainer}>
          {selectedPeople.map((person) => (
            <View key={person.id} style={styles.chip}>
              <Avatar uri={person.avatar} name={person.name} size={24} />
              <Text style={styles.chipName}>{person.name}</Text>
              <TouchableOpacity
                onPress={() => onRemove(person.id)}
                hitSlop={8}
                accessibilityLabel={`Remove ${person.name}`}
              >
                <Ionicons
                  name="close-circle"
                  size={16}
                  color={colors.textMuted}
                />
              </TouchableOpacity>
            </View>
          ))}
          {phoneInvites.map(phoneChip)}
        </View>
      )}

      {/* Add Button */}
      <TouchableOpacity
        style={styles.addButton}
        onPress={onAdd}
        activeOpacity={0.8}
      >
        <Ionicons name="person-add-outline" size={18} color={colors.primary} />
        <Text style={styles.addButtonText}>{addButtonText}</Text>
      </TouchableOpacity>

      {/* Selection Modal */}
      <SlideUpModal
        visible={modalVisible}
        onClose={closeModal}
        title={modalTitle}
      >
        {onAddPhone && (
          <View style={styles.phoneSection}>
            <Text style={styles.phoneTitle}>Invite by Phone Number</Text>
            <View style={styles.phoneRow}>
              <TextField
                icon="call-outline"
                placeholder="(206) 555-0123"
                value={phoneInput}
                onChangeText={(text) => {
                  setPhoneInput(text);
                  setPhoneError(null);
                }}
                keyboardType="phone-pad"
                textContentType="telephoneNumber"
                autoComplete="tel"
                returnKeyType="done"
                onSubmitEditing={addPhone}
                error={phoneError ?? undefined}
                containerStyle={styles.phoneField}
              />
              <Button
                label="Add"
                variant="soft"
                onPress={addPhone}
                disabled={!phoneInput.trim()}
                style={styles.phoneAdd}
              />
            </View>
            {phoneInvites.length > 0 && (
              <View style={styles.chipsContainer}>
                {phoneInvites.map(phoneChip)}
              </View>
            )}
            <Text style={styles.phoneHint}>
              People who aren't on GatherUp yet will get a text with the
              invite.
            </Text>
          </View>
        )}

        {showSearch && onSearchChange && (
          <SearchBar
            placeholder="Search people"
            value={searchQuery}
            onChangeText={onSearchChange}
            style={styles.search}
          />
        )}

        <View>
          {filteredPeople.length > 0 ? (
            filteredPeople.map((person) => {
              const checked = selectedPeople.some((p) => p.id === person.id);
              return (
                <TouchableOpacity
                  key={person.id}
                  style={styles.personItem}
                  onPress={() => onTogglePerson(person)}
                  activeOpacity={0.7}
                >
                  <Avatar uri={person.avatar} name={person.name} size={44} />
                  <Text style={styles.personName} numberOfLines={1}>
                    {person.name}
                  </Text>
                  <CheckCircle checked={checked} />
                </TouchableOpacity>
              );
            })
          ) : (
            <Text style={styles.emptyText}>No people found</Text>
          )}
        </View>

        <Button
          label="Done"
          onPress={closeModal}
          fullWidth
          style={styles.doneButton}
        />
      </SlideUpModal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: spacing.xl,
  },
  label: {
    ...typography.label,
    marginBottom: spacing.sm,
  },
  chipsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.pill,
    paddingVertical: spacing.xs,
    paddingLeft: spacing.xs,
    paddingRight: spacing.sm,
    gap: spacing.sm,
  },
  chipName: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderStyle: 'dashed',
    backgroundColor: colors.primarySoft,
  },
  addButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primaryDark,
  },
  phoneChip: {
    paddingLeft: spacing.sm,
  },
  phoneSection: {
    paddingBottom: spacing.md,
    marginBottom: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  phoneTitle: {
    ...typography.label,
    marginBottom: spacing.sm,
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  phoneField: {
    flex: 1,
    marginBottom: spacing.sm,
  },
  phoneAdd: {
    minHeight: 48,
    height: 48,
  },
  phoneHint: {
    ...typography.caption,
    color: colors.textMuted,
  },
  search: {
    marginBottom: spacing.sm,
  },
  personItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  personName: {
    ...typography.body,
    flex: 1,
    fontWeight: '600',
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  emptyText: {
    ...typography.bodySecondary,
    textAlign: 'center',
    paddingVertical: spacing.xl,
  },
  doneButton: {
    marginTop: spacing.lg,
  },
});
