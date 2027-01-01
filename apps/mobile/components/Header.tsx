import { ReactNode } from 'react';
import { View, Text, Image, StyleSheet, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ScreenHeader, IconButton, IconName } from './ui';
import { colors, radius, GUTTER } from '../theme';
import { useAuth } from '../contexts/AuthContext';
import { profilePlace } from '../lib/location';

interface HeaderProps {
  /** Large left-aligned title. Omit to show the brand bar (logo + location). */
  title?: string;
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
  /** Force the brand bar even when a title is given. */
  showLogo?: boolean;
  showNotificationBell?: boolean;
  unreadNotificationCount?: number;
  /** Current city shown in the brand bar location pill. */
  location?: string;
  /** Single icon action on the right (e.g. search, settings). */
  rightIcon?: IconName;
  onRightPress?: () => void;
  /** Arbitrary right-side content. */
  rightElement?: ReactNode;
  /** Content rendered under the title row (search bar, chips…). */
  children?: ReactNode;
  /** @deprecated Menu moved to Profile → settings. Kept for API compat. */
  showHamburger?: boolean;
}

/** Width ÷ height of assets/logo-pin.png. */
const LOGO_RATIO = 334 / 288;

/** Pin logo + "GatherUp" wordmark. */
export function BrandMark({
  size = 26,
  light,
  stacked,
}: {
  size?: number;
  light?: boolean;
  /** Icon above the wordmark (splash / welcome). */
  stacked?: boolean;
}) {
  const logoHeight = size * (stacked ? 1.2 : 1.15);
  return (
    <View style={stacked ? styles.brandStacked : styles.brand}>
      <Image
        source={require('../assets/logo-pin.png')}
        style={{ width: logoHeight * LOGO_RATIO, height: logoHeight }}
        resizeMode="contain"
      />
      <Text
        style={[
          styles.wordmark,
          { fontSize: size * 0.78 },
          stacked && { marginTop: size * 0.1, letterSpacing: -1 },
          light && { color: colors.textOnImage },
        ]}
      >
        GatherUp
      </Text>
    </View>
  );
}

export default function Header({
  title,
  subtitle,
  showBack = false,
  onBack,
  showLogo,
  showNotificationBell = true,
  unreadNotificationCount = 0,
  location,
  rightIcon,
  onRightPress,
  rightElement,
  children,
}: HeaderProps) {
  const router = useRouter();
  const { profile } = useAuth();
  const place =
    location ??
    (profilePlace(profile?.city, profile?.state) || 'Set your city');

  const bell = showNotificationBell ? (
    <IconButton
      name="notifications-outline"
      badge={unreadNotificationCount > 0 ? unreadNotificationCount : false}
      onPress={() => router.push('/notifications')}
      accessibilityLabel="Notifications"
    />
  ) : null;

  const right = (
    <>
      {rightElement}
      {rightIcon && <IconButton name={rightIcon} onPress={onRightPress} />}
      {!showBack && bell}
    </>
  );

  const brandBar = showLogo || (!title && !showBack);

  if (brandBar) {
    return (
      <View style={styles.brandHeader}>
        <View style={styles.brandRow}>
          <BrandMark />
          <TouchableOpacity style={styles.locationPill} activeOpacity={0.8}>
            <Ionicons
              name="location-outline"
              size={13}
              color={colors.primary}
            />
            <Text style={styles.locationText} numberOfLines={1}>
              {place}
            </Text>
          </TouchableOpacity>
          <View style={{ flex: 1 }} />
          {right}
        </View>
        {children}
      </View>
    );
  }

  return (
    <ScreenHeader
      title={title}
      subtitle={subtitle}
      showBack={showBack}
      onBack={onBack}
      right={right}
    >
      {children}
    </ScreenHeader>
  );
}

const styles = StyleSheet.create({
  brandHeader: {
    paddingTop: 60,
    paddingBottom: 12,
    backgroundColor: colors.background,
    gap: 12,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: GUTTER,
    gap: 10,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  brandStacked: { alignItems: 'center' },
  wordmark: {
    fontWeight: '800',
    color: colors.text,
    letterSpacing: -0.5,
  },
  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    height: 26,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    maxWidth: 140,
  },
  locationText: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
  },
});
