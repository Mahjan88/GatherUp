import { ReactNode, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  ImageBackground,
  Linking,
  Alert,
  Keyboard,
  TextInput,
} from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@gatherup/api-client';
import { api } from '../../lib/api';
import { geocodePlace } from '../../lib/location';
import type {
  ImportedTicketmasterEvent,
  TicketmasterEvent,
} from '@gatherup/types';
import PeopleSelector from '../../components/PeopleSelector';
import DateTimeField from '../../components/DateTimeField';
import { useKeyboardHeight } from '../../lib/keyboard';
import TicketmasterSearch, {
  formatWhen,
  ShowImage,
} from '../../components/TicketmasterSearch';
import {
  Button,
  Chip,
  IconName,
  Ionicons,
  ScreenHeader,
  StepDots,
  TextField,
} from '../../components/ui';
import { colors, radius, spacing, typography, GUTTER } from '../../theme';
import {
  Person,
  AgendaItem,
  EventPrivacy,
  GuestListVisibility,
  RsvpOption,
  ChatPermission,
  MediaPermission,
  PhoneInvite,
  Reminder,
  ReminderUnit,
  FeedbackVisibility,
  EventCategory,
  TicketType,
} from '../../types/event';

type FormPage = 1 | 2 | 3;
type CreateMode = 'manual' | 'ticketmaster';

const CREATE_MODES: {
  value: CreateMode;
  title: string;
  hint: string;
  icon: IconName;
}[] = [
  {
    value: 'manual',
    title: 'Create manually',
    hint: 'Start from a blank form',
    icon: 'create-outline',
  },
  {
    value: 'ticketmaster',
    title: 'Import from Ticketmaster',
    hint: 'Meet up at a concert, game or show',
    icon: 'ticket-outline',
  },
];

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Only real GatherUp user ids (the contact lists may hold placeholders) */
const userIds = (people: Person[]) =>
  people.map((p) => p.id).filter((id) => UUID_RE.test(id));

const isHttpUrl = (value: string) => /^https?:\/\/\S+$/i.test(value.trim());

/** A picked date with the picked time of day (or midnight) */
function combineDateTime(date: Date | null, time: Date | null) {
  if (!date) return null;
  const d = new Date(date);
  d.setHours(time?.getHours() ?? 0, time?.getMinutes() ?? 0, 0, 0);
  return d;
}

const VISIBILITY: Record<EventPrivacy, 'public' | 'private' | 'invite_only'> =
  {
    public: 'public',
    private: 'private',
    'invite-only': 'invite_only',
  };

const REMINDER_UNITS: { value: ReminderUnit; label: string }[] = [
  { value: 'days', label: 'Days' },
  { value: 'hours', label: 'Hours' },
];

function today() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Ionicons names stored on AgendaItem.icon */
const AGENDA_ICONS: IconName[] = [
  'cafe-outline',
  'chatbubbles-outline',
  'laptop-outline',
  'mic-outline',
  'pizza-outline',
  'game-controller-outline',
  'musical-notes-outline',
  'camera-outline',
  'sparkles-outline',
  'alarm-outline',
];

const EVENT_CATEGORIES: { value: EventCategory; label: string }[] = [
  { value: 'networking', label: 'Networking' },
  { value: 'party', label: 'Party' },
  { value: 'workshop', label: 'Workshop' },
  { value: 'conference', label: 'Conference' },
  { value: 'social', label: 'Social' },
  { value: 'sports', label: 'Sports' },
  { value: 'other', label: 'Other' },
];

const STEPS: { page: FormPage; label: string }[] = [
  { page: 1, label: 'Basics' },
  { page: 2, label: 'Guests & Privacy' },
  { page: 3, label: 'Advanced' },
];

// TODO: Replace with real API data
const AVAILABLE_CONTACTS: Person[] = [];

/* ------------------------------------------------------------------ */
/* Local form helpers                                                  */
/* ------------------------------------------------------------------ */

function FieldLabel({
  children,
  required,
  optional,
}: {
  children: ReactNode;
  required?: boolean;
  optional?: boolean;
}) {
  return (
    <Text style={styles.inputLabel}>
      {children}
      {required && <Text style={styles.requiredAsterisk}> *</Text>}
      {optional && <Text style={styles.optionalText}> (optional)</Text>}
    </Text>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.sectionHeader}>{children}</Text>;
}

function ToggleRow({
  label,
  hint,
  value,
  onValueChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
}) {
  return (
    <View style={styles.inlineToggle}>
      <View style={styles.toggleInfo}>
        <Text style={styles.toggleLabel}>{label}</Text>
        {!!hint && <Text style={styles.toggleHint}>{hint}</Text>}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: colors.border, true: colors.primary }}
        thumbColor={colors.surface}
        ios_backgroundColor={colors.border}
      />
    </View>
  );
}

function RadioGroup<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; hint?: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.radioGroup}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <TouchableOpacity
            key={o.value}
            style={[styles.radioOption, active && styles.radioOptionActive]}
            onPress={() => onChange(o.value)}
            activeOpacity={0.8}
          >
            <View
              style={[styles.radioCircle, active && styles.radioCircleActive]}
            >
              {active && <View style={styles.radioCircleInner} />}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.radioText}>{o.label}</Text>
              {o.hint && <Text style={styles.radioHint}>{o.hint}</Text>}
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function OptionCards<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; title: string; hint: string; icon: IconName }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.privacyOptions}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <TouchableOpacity
            key={o.value}
            style={[styles.privacyOption, active && styles.privacyOptionActive]}
            onPress={() => onChange(o.value)}
            activeOpacity={0.8}
          >
            <View
              style={[
                styles.privacyIcon,
                active && { backgroundColor: colors.primary },
              ]}
            >
              <Ionicons
                name={o.icon}
                size={18}
                color={active ? colors.primaryOn : colors.textSecondary}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.privacyOptionTitle,
                  active && styles.privacyOptionTitleActive,
                ]}
              >
                {o.title}
              </Text>
              <Text style={styles.privacyOptionHint}>{o.hint}</Text>
            </View>
            {active && (
              <Ionicons
                name="checkmark-circle"
                size={20}
                color={colors.primary}
              />
            )}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function CheckRow({
  label,
  checked,
  onPress,
}: {
  label: string;
  checked: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={styles.checkboxOption}
      onPress={onPress}
      activeOpacity={0.8}
    >
      <View style={[styles.checkbox, checked && styles.checkboxActive]}>
        {checked && (
          <Ionicons name="checkmark" size={14} color={colors.primaryOn} />
        )}
      </View>
      <Text style={styles.checkboxText}>{label}</Text>
    </TouchableOpacity>
  );
}

/* ------------------------------------------------------------------ */

/** Height of the Done bar shown above the keyboard */
const DONE_BAR_HEIGHT = 48;
/** Space kept between the focused field and the Done bar */
const FOCUS_GAP = 16;

export default function CreateEventScreen() {
  const router = useRouter();

  // Keyboard (iOS): the form shrinks to the space above the keyboard and a
  // Done bar replaces the bottom button. The focused field is scrolled up so
  // it isn't hidden; number pads have no Done key of their own.
  const keyboardHeight = useKeyboardHeight();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const scrollY = useRef(0);
  useEffect(() => {
    if (!keyboardHeight) return;
    const input = TextInput.State.currentlyFocusedInput();
    if (!input) return;
    // Wait for the shrunken scroll view to lay out, then compare the field
    // with the scroll view's bottom edge (both measured the same way, so the
    // sheet's offset from the top of the screen doesn't matter)
    const timer = setTimeout(() => {
      const scroll = scrollRef.current;
      if (!scroll) return;
      scroll.measureInWindow((_sx, sy, _sw, sh) => {
        input.measureInWindow((_x, y, _w, h) => {
          const overlap = y + h - (sy + sh - FOCUS_GAP);
          if (overlap > 0) {
            scroll.scrollTo({ y: scrollY.current + overlap, animated: true });
          }
        });
      });
    }, 50);
    return () => clearTimeout(timer);
  }, [keyboardHeight]);

  const [currentPage, setCurrentPage] = useState<FormPage>(1);
  // Start screen picks manual vs. Ticketmaster before the 3-step form
  const [started, setStarted] = useState(false);
  const [mode, setMode] = useState<CreateMode>('manual');
  const [source, setSource] = useState<TicketmasterEvent | null>(null);
  const [externalEventId, setExternalEventId] = useState<string | null>(null);

  // A. Event Basics
  const [title, setTitle] = useState('');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [coverImage, setCoverImage] = useState<string | null>(null);
  const [galleryForAttendeesOnly, setGalleryForAttendeesOnly] = useState(true);

  // B. When & Where
  const [startDate, setStartDate] = useState<Date | null>(null);
  const [startTime, setStartTime] = useState<Date | null>(null);
  const [endDate, setEndDate] = useState<Date | null>(null);
  const [endTime, setEndTime] = useState<Date | null>(null);
  // Dates and times are picked in the device's timezone
  const [timezone, setTimezone] = useState(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  );
  const [location, setLocation] = useState('');
  const [address, setAddress] = useState('');
  const [cityRegion, setCityRegion] = useState('');
  const [showAddressToInvitees, setShowAddressToInvitees] = useState(true);
  const [isOnline, setIsOnline] = useState(false);
  const [virtualLink, setVirtualLink] = useState('');

  // Organizer & Series
  const [organizerType, setOrganizerType] = useState<'user' | 'community'>(
    'user'
  );
  const [communityId, setCommunityId] = useState('');
  const [seriesId, setSeriesId] = useState('');

  // C. Guests & Privacy
  const [eventPrivacy, setEventPrivacy] = useState<EventPrivacy>('public');
  const [coHosts, setCoHosts] = useState<Person[]>([]);
  const [showCoHostModal, setShowCoHostModal] = useState(false);
  const [coHostSearch, setCoHostSearch] = useState('');
  const [invitedPeople, setInvitedPeople] = useState<Person[]>([]);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteSearch, setInviteSearch] = useState('');
  const [allowInviteOthers, setAllowInviteOthers] = useState(false);
  const [guestListVisibility, setGuestListVisibility] =
    useState<GuestListVisibility>('attendees');
  const [rsvpRequired, setRsvpRequired] = useState(true);
  const [capacityLimit, setCapacityLimit] = useState('');
  const [rsvpOption, setRsvpOption] = useState<RsvpOption>('three-way');
  const [rsvpDeadline, setRsvpDeadline] = useState<Date | null>(null);
  const [phoneInvites, setPhoneInvites] = useState<PhoneInvite[]>([]);

  // F. Chat & Sharing
  const [chatEnabled, setChatEnabled] = useState(true);
  const [mediaEnabled, setMediaEnabled] = useState(true);
  const [whoCanChat, setWhoCanChat] = useState<ChatPermission>('invitees');
  const [whoCanShareMedia, setWhoCanShareMedia] =
    useState<MediaPermission>('invitees');

  // H. Notifications & Reminders
  const [reminders, setReminders] = useState<Reminder[]>([
    { id: 'default-day', amount: 1, unit: 'days' },
    { id: 'default-hour', amount: 1, unit: 'hours' },
  ]);

  // I. Advanced Settings
  const [category, setCategory] = useState<EventCategory>('social');
  const [hasAgenda, setHasAgenda] = useState(false);
  const [agendaItems, setAgendaItems] = useState<AgendaItem[]>([]);
  const [showAddAgenda, setShowAddAgenda] = useState(false);
  const [newAgendaTime, setNewAgendaTime] = useState('');
  const [newAgendaTitle, setNewAgendaTitle] = useState('');
  const [selectedIcon, setSelectedIcon] = useState<string>(AGENDA_ICONS[0]);
  const [whatToBring, setWhatToBring] = useState('');
  const [dressCode, setDressCode] = useState('');
  const [accessibilityNotes, setAccessibilityNotes] = useState('');
  const [ageRestriction, setAgeRestriction] = useState('');
  const [ticketType, setTicketType] = useState<TicketType>('free');
  const [ticketPrice, setTicketPrice] = useState('');
  const [cancellationPolicy, setCancellationPolicy] = useState('');

  // J. Reviews & Feedback
  const [feedbackEnabled, setFeedbackEnabled] = useState(true);
  const [feedbackVisibility, setFeedbackVisibility] =
    useState<FeedbackVisibility>('attendees_only');

  const toggleCoHost = (person: Person) => {
    if (coHosts.some((c) => c.id === person.id)) {
      setCoHosts(coHosts.filter((c) => c.id !== person.id));
    } else {
      setCoHosts([...coHosts, person]);
    }
  };

  const removeCoHost = (id: string) => {
    setCoHosts(coHosts.filter((c) => c.id !== id));
  };

  const toggleInvitedPerson = (person: Person) => {
    if (invitedPeople.some((p) => p.id === person.id)) {
      setInvitedPeople(invitedPeople.filter((p) => p.id !== person.id));
    } else {
      setInvitedPeople([...invitedPeople, person]);
    }
  };

  const removeInvitedPerson = (id: string) => {
    setInvitedPeople(invitedPeople.filter((p) => p.id !== id));
  };

  const addPhoneInvite = (phone: string) => {
    setPhoneInvites([...phoneInvites, { id: phone, phone }]);
  };

  const removePhoneInvite = (id: string) => {
    setPhoneInvites(phoneInvites.filter((p) => p.id !== id));
  };

  const updateReminder = (id: string, changes: Partial<Reminder>) => {
    setReminders(
      reminders.map((r) => (r.id === id ? { ...r, ...changes } : r))
    );
  };

  const addReminder = () => {
    setReminders([
      ...reminders,
      { id: Date.now().toString(), amount: 2, unit: 'hours' },
    ]);
  };

  const removeReminder = (id: string) => {
    setReminders(reminders.filter((r) => r.id !== id));
  };

  const addAgendaItem = () => {
    if (!newAgendaTime || !newAgendaTitle) return;
    const newItem: AgendaItem = {
      id: Date.now().toString(),
      time: newAgendaTime,
      title: newAgendaTitle,
      icon: selectedIcon,
    };
    setAgendaItems([...agendaItems, newItem]);
    setNewAgendaTime('');
    setNewAgendaTitle('');
    setSelectedIcon(AGENDA_ICONS[0]);
    setShowAddAgenda(false);
  };

  const removeAgendaItem = (id: string) => {
    setAgendaItems(agendaItems.filter((item) => item.id !== id));
  };

  const applyTicketmasterEvent = ({
    externalEventId,
    event: e,
  }: ImportedTicketmasterEvent) => {
    setSource(e);
    setExternalEventId(externalEventId);
    setTitle(e.name);
    setDescription(
      e.info ?? `Who's coming to ${e.name}? Let's meet up and go together.`
    );
    setCategory(e.category);
    setCoverImage(e.imageUrl);
    if (e.localDate) {
      const [y, m, d] = e.localDate.split('-').map(Number);
      setStartDate(new Date(y, m - 1, d));
    } else {
      setStartDate(null);
    }
    if (e.localTime) {
      const [h, min] = e.localTime.split(':').map(Number);
      const t = new Date();
      t.setHours(h, min, 0, 0);
      setStartTime(t);
    } else {
      setStartTime(null);
    }
    setEndDate(null);
    setEndTime(null);
    if (e.timezone) setTimezone(e.timezone);
    setIsOnline(false);
    setLocation(e.venueName ?? '');
    setAddress(e.address ?? '');
    setCityRegion(e.cityRegion ?? '');
    setStarted(true);
  };

  // Back to the search, which keeps what the user typed. Clears the show's
  // details so "Create manually" doesn't open with them filled in.
  const clearTicketmasterEvent = () => {
    setSource(null);
    setExternalEventId(null);
    setTitle('');
    setDescription('');
    setCategory('social');
    setCoverImage(null);
    setStartDate(null);
    setStartTime(null);
    setLocation('');
    setAddress('');
    setCityRegion('');
    setStarted(false);
  };

  const queryClient = useQueryClient();
  const createMutation = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      // Ticketmaster shows come with coordinates; look up typed addresses so
      // the event can appear under "Near You"
      const place = [payload.address, payload.cityRegion]
        .filter(Boolean)
        .join(', ');
      if (payload.latitude == null && place) {
        const match = await geocodePlace(place);
        if (match) {
          payload = { ...payload, latitude: match.lat, longitude: match.lng };
        }
      }
      return api.events.create(payload);
    },
    onSuccess: ({ data }) => {
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['hosted-events'] });
      queryClient.invalidateQueries({ queryKey: ['joined-events'] });
      router.replace(`/event/${data.id}`);
    },
    onError: (error) => {
      const message =
        error instanceof ApiError && error.statusCode === 401
          ? 'Your session has expired. Sign in again to create events.'
          : error.message || 'Something went wrong. Try again.';
      Alert.alert("Couldn't create the event", message);
    },
  });

  /**
   * The form as the API expects it (see createEventWithGuestsSchema in
   * services/api), or the problems to fix first.
   */
  const buildPayload = ():
    | { payload: Record<string, unknown> }
    | { problems: string[] } => {
    const problems: string[] = [];
    const show = source;

    const start = show?.startTime
      ? new Date(show.startTime)
      : combineDateTime(startDate, startTime);
    const end = show ? null : combineDateTime(endDate, endTime ?? startTime);

    if (!show) {
      if (!title.trim()) problems.push('Add an event title');
      if (!description.trim()) problems.push('Add a description');
      if (!startDate) problems.push('Pick a start date');
      if (!startTime) problems.push('Pick a start time');
      if (start && start.getTime() < Date.now()) {
        problems.push('The start time has already passed');
      }
      if (start && end && end <= start) {
        problems.push('The end has to be after the start');
      }
      if (isOnline && !isHttpUrl(virtualLink)) {
        problems.push('Add the online link, starting with https://');
      }
      if (ticketType === 'paid' && !(Number(ticketPrice) >= 0)) {
        problems.push('Enter a ticket price');
      }
    }
    if (!start) problems.push('Pick a start date');
    if (capacityLimit.trim() && !(parseInt(capacityLimit, 10) > 0)) {
      problems.push('Capacity has to be a whole number above 0');
    }
    if (reminders.some((r) => r.amount < 1)) {
      problems.push('Each reminder needs a number of days or hours');
    }
    if (problems.length || !start) {
      return { problems: [...new Set(problems)] };
    }

    const rsvpBy = rsvpRequired ? combineDateTime(rsvpDeadline, null) : null;
    if (rsvpBy) rsvpBy.setHours(23, 59, 0, 0);

    return {
      payload: {
        title: title.trim(),
        tagline: tagline.trim() || null,
        description: description.trim() || null,
        externalEventId: show ? externalEventId : null,
        organizerType,
        communityId: UUID_RE.test(communityId) ? communityId : null,
        seriesId: UUID_RE.test(seriesId) ? seriesId : null,
        startTime: start.toISOString(),
        endTime: end ? end.toISOString() : null,
        timezone: show?.timezone || timezone.trim() || 'UTC',
        location: isOnline ? null : location.trim() || null,
        address: isOnline ? null : address.trim() || null,
        cityRegion: isOnline ? null : cityRegion.trim() || null,
        latitude: show?.latitude ?? null,
        longitude: show?.longitude ?? null,
        isOnline,
        virtualLink: isOnline ? virtualLink.trim() : null,
        visibility: VISIBILITY[eventPrivacy],
        status: 'published',
        category,
        coverImageUrl: coverImage && isHttpUrl(coverImage) ? coverImage : null,
        capacityLimit: capacityLimit.trim()
          ? parseInt(capacityLimit, 10)
          : null,
        coHostIds: userIds(coHosts),
        invitedUserIds: userIds(invitedPeople),
        phoneInvites: phoneInvites.map((p) => p.phone),
        settings: {
          galleryForAttendeesOnly,
          showAddressToInvitees,
          allowInviteOthers,
          guestListVisibility,
          rsvpRequired,
          rsvpOption,
          rsvpDeadline: rsvpBy ? rsvpBy.toISOString() : null,
          chatEnabled,
          whoCanChat,
          mediaEnabled,
          whoCanShareMedia,
          reminders: reminders.map(({ amount, unit }) => ({ amount, unit })),
          hasAgenda,
          agendaItems: hasAgenda ? agendaItems : [],
          whatToBring: whatToBring.trim() || null,
          dressCode: dressCode.trim() || null,
          accessibilityNotes: accessibilityNotes.trim() || null,
          ageRestriction: ageRestriction.trim() || null,
          ticketType,
          ticketPrice:
            ticketType === 'paid' && ticketPrice.trim()
              ? Number(ticketPrice)
              : null,
          cancellationPolicy: cancellationPolicy.trim() || null,
          feedbackEnabled,
          feedbackVisibility,
        },
      },
    };
  };

  const submit = () => {
    if (createMutation.isPending) return;
    const result = buildPayload();
    if ('problems' in result) {
      Alert.alert('Almost there', result.problems.join('\n'));
      return;
    }
    createMutation.mutate(result.payload);
  };

  const handleNext = () => {
    if (currentPage < 3) {
      setCurrentPage((currentPage + 1) as FormPage);
    } else {
      submit();
    }
  };

  const renderStepper = () => (
    <View style={styles.stepper}>
      <StepDots total={STEPS.length} current={currentPage - 1} />
      <View style={styles.stepLabels}>
        {STEPS.map((step) => (
          <TouchableOpacity
            key={step.page}
            onPress={() => setCurrentPage(step.page)}
            hitSlop={6}
          >
            <Text
              style={[
                styles.stepLabel,
                currentPage === step.page && styles.stepLabelActive,
              ]}
            >
              {step.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );

  const renderModePicker = () => (
    <>
      <SectionTitle>How do you want to start?</SectionTitle>
      <OptionCards options={CREATE_MODES} value={mode} onChange={setMode} />
    </>
  );

  // The show's details come from Ticketmaster and can't be edited here
  const renderShowSummary = (e: TicketmasterEvent) => (
    <View style={styles.showCard}>
      <ShowImage uri={e.imageUrl} style={styles.showImage} />
      <View style={styles.showBody}>
        <View style={styles.showSourceRow}>
          <Ionicons
            name="ticket-outline"
            size={14}
            color={colors.primaryDark}
          />
          <Text style={styles.showSourceText}>From Ticketmaster</Text>
        </View>
        <Text style={styles.showTitle}>{e.name}</Text>
        <View style={styles.showMetaRow}>
          <Ionicons
            name="calendar-outline"
            size={16}
            color={colors.textSecondary}
          />
          <Text style={styles.showMeta}>{formatWhen(e)}</Text>
        </View>
        {(e.venueName || e.cityRegion) && (
          <View style={styles.showMetaRow}>
            <Ionicons
              name="location-outline"
              size={16}
              color={colors.textSecondary}
            />
            <Text style={styles.showMeta}>
              {[e.venueName, e.address, e.cityRegion]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
        )}
        {!!description && (
          <Text style={styles.showDescription} numberOfLines={4}>
            {description}
          </Text>
        )}
        <View style={styles.showActions}>
          <TouchableOpacity onPress={() => Linking.openURL(e.url)} hitSlop={6}>
            <Text style={styles.showLink}>View tickets</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={clearTicketmasterEvent} hitSlop={6}>
            <Text style={styles.showLink}>Choose another show</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );

  const renderPage1 = () => (
    <>
      <SectionTitle>Event Basics</SectionTitle>

      {/* TODO: Hook up image picker to set coverImage */}
      <TouchableOpacity activeOpacity={0.9} style={styles.coverPhotoBox}>
        {coverImage ? (
          <ImageBackground
            source={{ uri: coverImage }}
            style={styles.coverPhotoInner}
            imageStyle={{ borderRadius: radius.lg }}
          >
            <View style={styles.coverPill}>
              <Ionicons
                name="camera-outline"
                size={16}
                color={colors.textOnImage}
              />
              <Text style={styles.coverPillText}>Change Cover Photo</Text>
            </View>
          </ImageBackground>
        ) : (
          <View style={styles.coverPhotoInner}>
            <Ionicons name="image-outline" size={36} color={colors.textMuted} />
            <View style={[styles.coverPill, { marginTop: spacing.md }]}>
              <Ionicons
                name="camera-outline"
                size={16}
                color={colors.textOnImage}
              />
              <Text style={styles.coverPillText}>Add Cover Photo</Text>
            </View>
          </View>
        )}
      </TouchableOpacity>

      <FieldLabel required>Event Title</FieldLabel>
      <TextField
        placeholder="Give your event a name"
        value={title}
        onChangeText={setTitle}
      />

      <FieldLabel>Tagline</FieldLabel>
      <TextField
        placeholder="A short catchy subtitle"
        value={tagline}
        onChangeText={setTagline}
      />

      <FieldLabel required>Description</FieldLabel>
      <TextField
        placeholder="Tell people about your event"
        value={description}
        onChangeText={setDescription}
        multiline
        numberOfLines={4}
      />

      <SectionTitle>When & Where</SectionTitle>

      <View style={styles.dateTimeRow}>
        <View style={styles.dateTimeField}>
          <FieldLabel required>Start Date</FieldLabel>
          <DateTimeField
            mode="date"
            value={startDate}
            onChange={setStartDate}
            minimumDate={today()}
          />
        </View>
        <View style={styles.dateTimeField}>
          <FieldLabel required>Start Time</FieldLabel>
          <DateTimeField
            mode="time"
            value={startTime}
            onChange={setStartTime}
          />
        </View>
      </View>

      <View style={styles.dateTimeRow}>
        <View style={styles.dateTimeField}>
          <FieldLabel>End Date</FieldLabel>
          <DateTimeField
            mode="date"
            value={endDate}
            onChange={setEndDate}
            minimumDate={startDate ?? today()}
            clearable
          />
        </View>
        <View style={styles.dateTimeField}>
          <FieldLabel>End Time</FieldLabel>
          <DateTimeField
            mode="time"
            value={endTime}
            onChange={setEndTime}
            clearable
          />
        </View>
      </View>

      <FieldLabel>Timezone</FieldLabel>
      <TextField
        icon="globe-outline"
        placeholder="e.g., America/New_York"
        value={timezone}
        onChangeText={setTimezone}
      />

      <ToggleRow
        label="Online Event"
        hint="This event takes place virtually"
        value={isOnline}
        onValueChange={setIsOnline}
      />

      {isOnline && (
        <>
          <FieldLabel>Meeting Link</FieldLabel>
          <TextField
            icon="videocam-outline"
            placeholder="https://zoom.us/j/..."
            value={virtualLink}
            onChangeText={setVirtualLink}
            autoCapitalize="none"
          />
        </>
      )}

      {!isOnline && (
        <>
          <FieldLabel>Venue Name</FieldLabel>
          <TextField
            icon="business-outline"
            placeholder="e.g., Rooftop Lounge, Main Hall"
            value={location}
            onChangeText={setLocation}
          />

          <FieldLabel>Address</FieldLabel>
          <TextField
            icon="location-outline"
            placeholder="Where's your event?"
            value={address}
            onChangeText={setAddress}
          />

          <FieldLabel>City / Region</FieldLabel>
          <TextField
            icon="map-outline"
            placeholder="San Francisco, CA"
            value={cityRegion}
            onChangeText={setCityRegion}
          />
        </>
      )}

      <View style={styles.inputGroup}>
        <FieldLabel>Category</FieldLabel>
        <View style={styles.categoryPills}>
          {EVENT_CATEGORIES.map((cat) => (
            <Chip
              key={cat.value}
              label={cat.label}
              selected={category === cat.value}
              onPress={() => setCategory(cat.value)}
            />
          ))}
        </View>
      </View>

      <ToggleRow
        label="Add Agenda"
        hint="Create a schedule for your event"
        value={hasAgenda}
        onValueChange={setHasAgenda}
      />

      {hasAgenda && (
        <View style={[styles.agendaSection, styles.indentedSection]}>
          {agendaItems.map((item, index) => (
            <View key={item.id} style={styles.agendaItem}>
              <View style={styles.agendaTimeline}>
                <View style={styles.agendaDot} />
                {index < agendaItems.length - 1 && (
                  <View style={styles.agendaLine} />
                )}
              </View>
              <View style={styles.agendaIconBox}>
                <Ionicons
                  name={item.icon as IconName}
                  size={18}
                  color={colors.primary}
                />
              </View>
              <View style={styles.agendaContent}>
                <Text style={styles.agendaTime}>{item.time}</Text>
                <Text style={styles.agendaTitle}>{item.title}</Text>
              </View>
              <TouchableOpacity
                style={styles.removeButton}
                onPress={() => removeAgendaItem(item.id)}
                hitSlop={8}
              >
                <Ionicons name="close" size={16} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
          ))}

          {showAddAgenda ? (
            <View style={styles.addAgendaForm}>
              <View style={styles.agendaFormRow}>
                <TextField
                  containerStyle={[styles.timeInput, styles.noMargin]}
                  placeholder="10:00 AM"
                  value={newAgendaTime}
                  onChangeText={setNewAgendaTime}
                />
                <TextField
                  containerStyle={[styles.titleInput, styles.noMargin]}
                  placeholder="Activity title"
                  value={newAgendaTitle}
                  onChangeText={setNewAgendaTitle}
                />
              </View>
              <View style={styles.iconPicker}>
                {AGENDA_ICONS.map((icon) => {
                  const active = selectedIcon === icon;
                  return (
                    <TouchableOpacity
                      key={icon}
                      style={[
                        styles.iconOption,
                        active && styles.iconOptionActive,
                      ]}
                      onPress={() => setSelectedIcon(icon)}
                    >
                      <Ionicons
                        name={icon}
                        size={18}
                        color={active ? colors.primaryOn : colors.textSecondary}
                      />
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={styles.agendaFormButtons}>
                <Button
                  label="Cancel"
                  variant="ghost"
                  size="md"
                  style={{ flex: 1 }}
                  onPress={() => {
                    setShowAddAgenda(false);
                    setNewAgendaTime('');
                    setNewAgendaTitle('');
                  }}
                />
                <Button
                  label="Add Item"
                  size="md"
                  style={{ flex: 1 }}
                  onPress={addAgendaItem}
                />
              </View>
            </View>
          ) : (
            <TouchableOpacity
              style={styles.addAgendaItemButton}
              onPress={() => setShowAddAgenda(true)}
            >
              <Ionicons name="add" size={18} color={colors.primary} />
              <Text style={styles.addAgendaItemText}>Add Agenda Item</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </>
  );

  // Sections shared by the manual form and the Ticketmaster flow
  const renderInvites = () => (
    <>
      <PeopleSelector
        label="Invite People"
        selectedPeople={invitedPeople}
        onAdd={() => setShowInviteModal(true)}
        onRemove={removeInvitedPerson}
        addButtonText="Add People"
        modalVisible={showInviteModal}
        onModalClose={() => {
          setShowInviteModal(false);
          setInviteSearch('');
        }}
        modalTitle="Invite People"
        availablePeople={AVAILABLE_CONTACTS}
        onTogglePerson={toggleInvitedPerson}
        searchQuery={inviteSearch}
        onSearchChange={setInviteSearch}
        phoneInvites={phoneInvites}
        onAddPhone={addPhoneInvite}
        onRemovePhone={removePhoneInvite}
      />
    </>
  );

  const renderAllowInviteOthers = () => (
    <ToggleRow
      label="Allow invitees to invite others"
      value={allowInviteOthers}
      onValueChange={setAllowInviteOthers}
    />
  );

  const renderRsvp = () => (
    <>
      <ToggleRow
        label="RSVP Required"
        value={rsvpRequired}
        onValueChange={setRsvpRequired}
      />

      {rsvpRequired && (
        <View style={styles.indentedSection}>
          <View style={styles.inputGroup}>
            <FieldLabel>RSVP Options</FieldLabel>
            <RadioGroup
              value={rsvpOption}
              onChange={setRsvpOption}
              options={[
                { value: 'three-way', label: 'Going / Maybe / Not Going' },
                { value: 'two-way', label: 'Going / Not Going' },
              ]}
            />
          </View>

          <FieldLabel>RSVP Deadline</FieldLabel>
          <DateTimeField
            mode="date"
            value={rsvpDeadline}
            onChange={setRsvpDeadline}
            placeholder="No deadline"
            minimumDate={today()}
            clearable
          />
        </View>
      )}
    </>
  );

  const renderChatAndMedia = () => (
    <>
      <SectionTitle>Chat & Media</SectionTitle>

      <ToggleRow
        label="Event Chat Enabled"
        value={chatEnabled}
        onValueChange={setChatEnabled}
      />

      {chatEnabled && (
        <View style={styles.indentedSection}>
          <View style={styles.inputGroup}>
            <FieldLabel>Who can chat</FieldLabel>
            <RadioGroup
              value={whoCanChat}
              onChange={setWhoCanChat}
              options={[
                {
                  value: 'hosts',
                  label: 'Only Hosts',
                  hint: 'Invitees can read but not post',
                },
                {
                  value: 'invitees',
                  label: 'Invitees',
                  hint: 'Hosts and people invited to this event',
                },
              ]}
            />
          </View>
        </View>
      )}

      <ToggleRow
        label="Photos & Videos Enabled"
        value={mediaEnabled}
        onValueChange={setMediaEnabled}
      />

      {mediaEnabled && (
        <View style={styles.indentedSection}>
          <View style={styles.inputGroup}>
            <FieldLabel>Who can share photos & videos</FieldLabel>
            <RadioGroup
              value={whoCanShareMedia}
              onChange={setWhoCanShareMedia}
              options={[
                {
                  value: 'hosts',
                  label: 'Only Hosts',
                  hint: 'Invitees can view but not add',
                },
                {
                  value: 'invitees',
                  label: 'Invitees',
                  hint: 'Hosts and people invited to this event',
                },
              ]}
            />
          </View>
        </View>
      )}
    </>
  );

  const renderReminders = () => (
    <>
      <SectionTitle>Notifications & Reminders</SectionTitle>

      <View style={styles.inputGroup}>
        <FieldLabel>Reminders</FieldLabel>
        {reminders.length === 0 && (
          <Text style={styles.reminderEmpty}>No reminders</Text>
        )}
        {reminders.map((r) => (
          <View key={r.id} style={styles.reminderRow}>
            <TextField
              value={r.amount ? String(r.amount) : ''}
              onChangeText={(text) => {
                const n = parseInt(text.replace(/[^0-9]/g, ''), 10);
                updateReminder(r.id, { amount: Number.isNaN(n) ? 0 : n });
              }}
              keyboardType="number-pad"
              maxLength={3}
              placeholder="1"
              containerStyle={styles.reminderAmount}
              accessibilityLabel="Reminder amount"
            />
            <View style={styles.reminderUnits}>
              {REMINDER_UNITS.map((u) => (
                <Chip
                  key={u.value}
                  label={u.label}
                  selected={r.unit === u.value}
                  onPress={() => updateReminder(r.id, { unit: u.value })}
                />
              ))}
            </View>
            <Text style={styles.reminderBefore}>before</Text>
            <TouchableOpacity
              onPress={() => removeReminder(r.id)}
              hitSlop={8}
              accessibilityLabel="Remove reminder"
            >
              <Ionicons
                name="trash-outline"
                size={18}
                color={colors.textMuted}
              />
            </TouchableOpacity>
          </View>
        ))}
        <Button
          label="Add reminder"
          variant="ghost"
          icon="add"
          onPress={addReminder}
          disabled={reminders.length >= 5}
        />
      </View>
    </>
  );

  // Ticketmaster: the show is fixed, so only the meetup settings are asked
  const renderTicketmasterSettings = (e: TicketmasterEvent) => (
    <>
      {renderShowSummary(e)}

      <SectionTitle>Invite Friends</SectionTitle>
      {renderInvites()}
      {renderAllowInviteOthers()}

      <SectionTitle>RSVP</SectionTitle>
      {renderRsvp()}

      {renderChatAndMedia()}

      {renderReminders()}
    </>
  );

  const renderPage2 = () => (
    <>
      <SectionTitle>Hosting As</SectionTitle>

      <View style={styles.inputGroup}>
        <OptionCards
          value={organizerType}
          onChange={setOrganizerType}
          options={[
            {
              value: 'user',
              title: 'Myself',
              hint: 'Host as your personal profile',
              icon: 'person-outline',
            },
            {
              value: 'community',
              title: 'A Community',
              hint: 'Host on behalf of a community',
              icon: 'people-outline',
            },
          ]}
        />
      </View>

      {organizerType === 'community' && (
        <>
          <FieldLabel>Select Community</FieldLabel>
          <TextField
            icon="people-outline"
            placeholder="Choose a community..."
            value={communityId}
            onChangeText={setCommunityId}
          />
          {/* TODO: Replace with a proper picker from user's communities */}
        </>
      )}

      <FieldLabel optional>Part of a Series</FieldLabel>
      <TextField
        icon="repeat-outline"
        placeholder="Standalone event"
        value={seriesId}
        onChangeText={setSeriesId}
      />
      {/* TODO: Replace with a proper picker from user's series */}

      <SectionTitle>Guests & Privacy</SectionTitle>

      <PeopleSelector
        label="Co-Hosts"
        selectedPeople={coHosts}
        onAdd={() => setShowCoHostModal(true)}
        onRemove={removeCoHost}
        addButtonText="Add Co-Host"
        modalVisible={showCoHostModal}
        onModalClose={() => {
          setShowCoHostModal(false);
          setCoHostSearch('');
        }}
        modalTitle="Add Co-Hosts"
        availablePeople={AVAILABLE_CONTACTS}
        onTogglePerson={toggleCoHost}
        searchQuery={coHostSearch}
        onSearchChange={setCoHostSearch}
      />

      {renderInvites()}

      <View style={styles.inputGroup}>
        <FieldLabel required>Event Privacy</FieldLabel>
        <OptionCards
          value={eventPrivacy}
          onChange={setEventPrivacy}
          options={[
            {
              value: 'public',
              title: 'Public',
              hint: 'Discoverable by anyone',
              icon: 'globe-outline',
            },
            {
              value: 'private',
              title: 'Private (Link)',
              hint: 'Only people with the link',
              icon: 'link-outline',
            },
            {
              value: 'invite-only',
              title: 'Invite Only',
              hint: 'Only invited guests',
              icon: 'lock-closed-outline',
            },
          ]}
        />
      </View>

      {renderAllowInviteOthers()}

      <View style={styles.inputGroup}>
        <FieldLabel>Guest List Visibility</FieldLabel>
        <RadioGroup
          value={guestListVisibility}
          onChange={setGuestListVisibility}
          options={[
            { value: 'everyone', label: 'Everyone' },
            { value: 'attendees', label: 'Attendees only' },
            { value: 'hidden', label: 'Hidden' },
          ]}
        />
      </View>

      {renderRsvp()}

      {renderChatAndMedia()}
    </>
  );

  const renderPage3 = () => (
    <>
      <SectionTitle>Advanced Settings</SectionTitle>

      <View style={styles.inputGroup}>
        <FieldLabel>Cost / Tickets</FieldLabel>
        <RadioGroup
          value={ticketType}
          onChange={setTicketType}
          options={[
            { value: 'free', label: 'Free' },
            { value: 'paid', label: 'Paid' },
          ]}
        />
        {ticketType === 'paid' && (
          <View style={[styles.indentedSection, { marginTop: spacing.sm }]}>
            <TextField
              containerStyle={styles.noMargin}
              icon="cash-outline"
              placeholder="Enter ticket price..."
              value={ticketPrice}
              onChangeText={setTicketPrice}
              keyboardType="numeric"
            />
          </View>
        )}
      </View>

      <FieldLabel>Capacity Limit</FieldLabel>
      <TextField
        icon="people-outline"
        placeholder="Leave empty for unlimited"
        value={capacityLimit}
        onChangeText={setCapacityLimit}
        keyboardType="numeric"
      />

      <FieldLabel>Age Restriction</FieldLabel>
      <TextField
        placeholder="e.g., 18+, 21+, All ages..."
        value={ageRestriction}
        onChangeText={setAgeRestriction}
      />

      <FieldLabel>What to Bring</FieldLabel>
      <TextField
        placeholder="Items guests should bring..."
        value={whatToBring}
        onChangeText={setWhatToBring}
      />

      <FieldLabel>Dress Code</FieldLabel>
      <TextField
        placeholder="e.g., Casual, Formal, Costume..."
        value={dressCode}
        onChangeText={setDressCode}
      />

      <FieldLabel>Accessibility Notes</FieldLabel>
      <TextField
        placeholder="Wheelchair access, parking info..."
        value={accessibilityNotes}
        onChangeText={setAccessibilityNotes}
      />

      <FieldLabel>Cancellation Policy</FieldLabel>
      <TextField
        placeholder="Describe your cancellation and refund policy..."
        value={cancellationPolicy}
        onChangeText={setCancellationPolicy}
        multiline
        numberOfLines={3}
      />

      {renderReminders()}

      <SectionTitle>Reviews & Feedback</SectionTitle>

      <ToggleRow
        label="Feedback Enabled"
        value={feedbackEnabled}
        onValueChange={setFeedbackEnabled}
      />

      {feedbackEnabled && (
        <View style={[styles.inputGroup, styles.indentedSection]}>
          <FieldLabel>Feedback Visibility</FieldLabel>
          <RadioGroup
            value={feedbackVisibility}
            onChange={setFeedbackVisibility}
            options={[
              { value: 'public', label: 'Public' },
              { value: 'attendees_only', label: 'Attendees Only' },
              { value: 'host_only', label: 'Host Only' },
            ]}
          />
        </View>
      )}
    </>
  );

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Create Event"
        leftLabel={started && (source || currentPage === 1) ? 'Back' : 'Cancel'}
        onLeftPress={() =>
          source
            ? clearTicketmasterEvent()
            : started && currentPage === 1
              ? setStarted(false)
              : router.back()
        }
      >
        {started && !source && renderStepper()}
      </ScreenHeader>

      <ScrollView
        ref={scrollRef}
        style={[
          styles.content,
          keyboardHeight > 0 && {
            marginBottom: keyboardHeight + DONE_BAR_HEIGHT,
          },
        ]}
        contentContainerStyle={styles.contentInner}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onScroll={(e) => {
          scrollY.current = e.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={16}
      >
        {!started && renderModePicker()}
        {/* Hidden rather than unmounted while a show is open, so going
            back keeps the search and its results */}
        {mode === 'ticketmaster' && (
          <View
            style={[{ marginTop: spacing.lg }, started && { display: 'none' }]}
          >
            <TicketmasterSearch onSelect={applyTicketmasterEvent} />
          </View>
        )}
        {started && source && renderTicketmasterSettings(source)}
        {started && !source && currentPage === 1 && renderPage1()}
        {started && !source && currentPage === 2 && renderPage2()}
        {started && !source && currentPage === 3 && renderPage3()}
        <View style={styles.bottomPadding} />
      </ScrollView>

      {keyboardHeight > 0 && (
        <View style={[styles.doneBar, { bottom: keyboardHeight }]}>
          <TouchableOpacity
            onPress={Keyboard.dismiss}
            hitSlop={8}
            accessibilityRole="button"
          >
            <Text style={styles.doneBarText}>Done</Text>
          </TouchableOpacity>
        </View>
      )}
      {!keyboardHeight && !started && mode === 'manual' && (
        <View style={styles.bottomBar}>
          <Button
            label="Continue"
            onPress={() => {
              setCurrentPage(1);
              setStarted(true);
            }}
            fullWidth
          />
        </View>
      )}
      {!keyboardHeight && started && (
        <View style={styles.bottomBar}>
          <Button
            label={source || currentPage === 3 ? 'Create Event' : 'Next'}
            onPress={source ? submit : handleNext}
            loading={createMutation.isPending}
            fullWidth
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  stepper: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  stepLabels: {
    flexDirection: 'row',
    gap: spacing.lg,
  },
  stepLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textMuted,
  },
  stepLabelActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  content: {
    flex: 1,
  },
  contentInner: {
    paddingHorizontal: GUTTER,
    paddingTop: spacing.sm,
  },
  sectionHeader: {
    ...typography.h2,
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  inputGroup: {
    marginBottom: spacing.lg,
  },
  indentedSection: {
    marginLeft: spacing.xs,
    paddingLeft: spacing.md,
    borderLeftWidth: 2,
    borderLeftColor: colors.primarySoft,
  },
  inputLabel: {
    ...typography.label,
    fontWeight: '700',
    marginBottom: spacing.sm,
  },
  requiredAsterisk: {
    color: colors.danger,
  },
  optionalText: {
    color: colors.textMuted,
    fontWeight: '400',
  },
  noMargin: {
    marginBottom: 0,
  },
  showCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
    marginTop: spacing.lg,
  },
  showImage: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: colors.surfaceAlt,
  },
  showBody: {
    padding: spacing.lg,
    gap: spacing.sm,
  },
  showSourceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  showSourceText: {
    ...typography.caption,
    color: colors.primaryDark,
  },
  showTitle: {
    ...typography.h2,
  },
  showMetaRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  showMeta: {
    ...typography.bodySecondary,
    flex: 1,
  },
  showDescription: {
    ...typography.bodySecondary,
    marginTop: spacing.xs,
  },
  showActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
  },
  showLink: {
    ...typography.label,
    color: colors.primaryDark,
  },
  coverPhotoBox: {
    height: 180,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceAlt,
    marginBottom: spacing.xl,
    overflow: 'hidden',
  },
  coverPhotoInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.overlay,
  },
  coverPillText: {
    color: colors.textOnImage,
    fontSize: 13,
    fontWeight: '600',
  },
  inlineToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: spacing.md,
    marginBottom: spacing.sm,
  },
  toggleLabel: {
    ...typography.label,
  },
  toggleInfo: {
    flex: 1,
  },
  toggleHint: {
    ...typography.caption,
    marginTop: 2,
  },
  dateTimeRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  dateTimeField: {
    flex: 1,
  },
  privacyOptions: {
    gap: spacing.sm,
  },
  privacyOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  privacyOptionActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  privacyIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  privacyOptionTitle: {
    ...typography.label,
  },
  privacyOptionTitleActive: {
    color: colors.primaryDark,
  },
  privacyOptionHint: {
    ...typography.caption,
    marginTop: 2,
  },
  radioGroup: {
    gap: spacing.sm,
  },
  radioOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  radioOptionActive: {
    borderColor: colors.primary,
  },
  radioCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioCircleActive: {
    borderColor: colors.primary,
  },
  radioCircleInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primary,
  },
  radioText: {
    ...typography.body,
  },
  reminderEmpty: {
    ...typography.caption,
    color: colors.textMuted,
    marginBottom: spacing.sm,
  },
  reminderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  doneBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: DONE_BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: GUTTER,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  doneBarText: { ...typography.label, fontSize: 16, color: colors.primary },
  reminderAmount: {
    width: 64,
    marginBottom: 0,
  },
  reminderUnits: {
    flexDirection: 'row',
    gap: 6,
  },
  reminderBefore: {
    ...typography.bodySecondary,
    flex: 1,
  },
  radioHint: {
    ...typography.caption,
    marginTop: 2,
  },
  checkboxGroup: {
    gap: spacing.sm,
  },
  checkboxOption: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  checkboxActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  checkboxText: {
    ...typography.body,
  },
  categoryPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  agendaSection: {
    marginBottom: spacing.lg,
  },
  agendaItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: spacing.md,
  },
  agendaTimeline: {
    width: 20,
    alignItems: 'center',
    paddingTop: 12,
  },
  agendaDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primary,
  },
  agendaLine: {
    width: 2,
    flex: 1,
    backgroundColor: colors.border,
    marginTop: 4,
    minHeight: 30,
  },
  agendaIconBox: {
    width: 36,
    height: 36,
    borderRadius: radius.sm + 2,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  agendaContent: {
    flex: 1,
    paddingTop: 1,
  },
  agendaTime: {
    ...typography.caption,
    marginBottom: 2,
  },
  agendaTitle: {
    ...typography.label,
  },
  removeButton: {
    padding: 6,
  },
  addAgendaForm: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: 14,
    gap: spacing.md,
  },
  agendaFormRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  timeInput: {
    flex: 1,
  },
  titleInput: {
    flex: 2,
  },
  iconPicker: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  iconOption: {
    width: 38,
    height: 38,
    borderRadius: radius.sm + 2,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconOptionActive: {
    backgroundColor: colors.primary,
  },
  agendaFormButtons: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  addAgendaItemButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primary,
    borderStyle: 'dashed',
  },
  addAgendaItemText: {
    fontSize: 14,
    color: colors.primary,
    fontWeight: '600',
  },
  bottomPadding: {
    height: 110,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: GUTTER,
    paddingTop: spacing.md,
    paddingBottom: 34,
    backgroundColor: colors.background,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
});
