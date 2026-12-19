import LoadingIndicator from '../components/LoadingIndicator';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  useWindowDimensions,
  View
} from 'react-native';
import type { StyleProp, TextInput as RNTextInput, ViewStyle } from 'react-native';
import { Text, TextInput } from '../components/Typography';
import Animated from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { ProjectLinks, useProjectInfo } from '../components/ProjectInfo';
import Action from '../components/Action';
import IconButton from '../components/IconButton';
import ProfileAvatar from '../components/ProfileAvatar';
import AccountAvatar from '../components/AccountAvatar';
import { accountPhotoUrl, defaultAvatar } from '../services/avatars';
import type { AvatarChoice } from '../services/avatars';
import NotificationCenter from '../components/NotificationCenter';
import { BrandMark } from '../components/BrandMark';
import { measureTutorialView, nextTutorialFrame, sameTutorialRect } from '../services/tutorial-measure';
import { availableTutorialTargets, relativeTutorialRect, tutorialScrollY } from '../services/tutorial-model';
import type { TutorialBridge, TutorialRect, TutorialTarget } from '../services/tutorial-model';
import DropdownField from '../components/DropdownField';
import type { DropdownOption } from '../components/DropdownField';
import ContextPickerModal from '../components/ContextPickerModal';
import type { ContextPickerOption } from '../components/ContextPickerModal';
import CompactFilterHeader from '../components/CompactFilterHeader';
import type { FilterChipItem } from '../components/CompactFilterHeader';
import FilterBottomSheet from '../components/FilterBottomSheet';
import type { FilterDraftValues } from '../components/FilterBottomSheet';
import CustomizeFeedSheet from '../components/CustomizeFeedSheet';
import TransferProgressPill from '../components/TransferProgressPill';
import { useDockClearance } from '../hooks/useDockClearance';
import { sortMaterialsByMode } from '../services/material-sorting';
import type { MaterialDisplaySort } from '../services/material-sorting';
import { FadeSlideIn, SkeletonList } from '../components/SkeletonList';
import {
  BackIcon,
  BellIcon,
  BookmarkIcon,
  BookOpenIcon,
  CalculatorIcon,
  ChevronIcon,
  ChevronRightIcon,
  CloseIcon,
  DownloadedIcon,
  DownloadIcon,
  InfoCircleIcon,
  LockIcon,
  MoonIcon,
  NotesDocIcon,
  PenToolIcon,
  PyqPapersIcon,
  RefreshIcon,
  ResultChartIcon,
  SearchIcon,
  ShareIcon,
  ShieldCheckIcon,
  SunIcon,
  SyllabusIcon,
  TrashIcon,
  VerifiedBadgeIcon
} from '../components/StudyArtwork';
import { GlassTabBar, TabBarProvider, useScrollViewport, useTabBarScroll } from '../components/glass-tab-bar';
import type { GlassTabConfig } from '../components/glass-tab-bar';
import ReaderScreen from './ReaderScreen';
import GuestPyqPreview from './GuestPyqPreview';
import ResourcesScreen from './ResourcesScreen';
import ResourceWebViewScreen from './ResourceWebViewScreen';
import ResultsScreen from './ResultsScreen';
import CalculatorScreen from './CalculatorScreen';
import { appendZeroCountSubjects, formatSubjectCountLabel } from '../services/static-subjects';
import { ApiError, fetchLabs, fetchMaterials, fetchSources, fetchSubjects } from '../services/api';
import { browsePageBounds, loadBrowseCatalogue, sortSyllabusMaterials, syllabusYearForSemester } from '../services/browse-catalogue';
import { readCatalogueSwr, writeCatalogueSwr } from '../services/catalogue-cache';
import { buildReadingProgressMap, getMaterialStyleBadges } from '../services/material-card-meta';
import type { ReadingProgressEntry } from '../services/material-card-meta';
import { transferProgress } from '../services/transfer-progress';
import { libraryStore } from '../services/library-store';
import { downloads } from '../services/downloads';
import { exportPyq } from '../services/pyq-export';
import type { PyqAction } from '../services/pyq-export';
import { beginGuestLibrarySession } from '../services/guest-session-storage';
import {
  apiSearchQuery,
  createGlobalSearchBrowseState,
  createInitialBrowseState,
  enterBrowseSection,
  enterDirectSubjectBrowse,
  filterMaterialsForProfile,
  filterNotesByStyle,
  filterSearchMaterials,
  isExplicitHandwrittenQuery,
  isExplicitOneShotQuery,
  mergeEducatorSources,
  mergeHighlightNotes,
  mergeUniqueMaterials,
  parseSectionSearchQuery,
  sectionHasEducator,
  selectBrowseSubject,
  selectBrowseYear,
  selectEducatorSource,
  selectSubjectEducator,
  sortMaterialsForDisplay,
  stepBackBrowseFlow
} from '../services/browse-flow';
import type {
  BrowseFlowState,
  EducatorCardItem,
  MaterialSection,
  NotesStyleFilter
} from '../services/browse-flow';
import {
  formatFullMaterialName,
  formatPageCount,
  formatSimpleMaterialTitle,
  formatSubjectShortName
} from '../services/material-labels';
import { displaySize, isGuestFreeMaterial, LibraryError, readableMaterial } from '../services/types';
import type { Announcement } from '../services/announcements-model';
import type { DeveloperNotice } from '../services/developer-notices-model';
import type { LocalDocument, Material, ReadableMaterial, SourceSummary, Subject } from '../services/types';
import {
  BRANCH_OPTIONS,
  formatBranchLabel,
  FOURTH_YEAR_BRANCH_FILTERS,
  loadAccountAvatar,
  loadElectives,
  relevantMaterialQuery,
  saveAccountAvatar,
  saveElectives
} from '../services/preferences';
import { AVATARS } from '../services/avatars';
import type { AvatarId } from '../services/avatars';
import { findSyllabusSubject, getElectiveSubjects, matchesSelectedElectives } from '../services/syllabus-catalog';
import type { PreferredMaterialType, UserPreferences } from '../services/preferences';
import type { AppUpdateState } from '../services/app-update';
import { CONTACT_EMAIL, getAppVersion } from '../services/app-constants';
import { OFFICIAL_SYLLABUS_URL } from '../services/resources';
import { getTheme, YEAR_LABELS, YEAR_SEMESTER_RANGE, yearSemesters } from '../services/theme';
import type { AcademicYear, ThemePalette } from '../services/theme';

type TabKey = 'home' | 'search' | 'downloads' | 'profile';
type LibraryViewTab = 'saved' | 'downloaded';
type CatalogueCacheEntry = {
  items: (Subject | Material)[];
  total: number;
  loadedThrough: number;
  matchedMaterials?: Material[];
};

type HomeSearchHit =
  | { kind: 'subject'; item: Subject }
  | { kind: 'material'; item: Material };

const GUEST_REASON_NOTES = 'Free account required — unlock Unit 2–5 notes, all PYQs, and offline downloads.';
const GUEST_REASON_PYQ = 'Free account required — download, save, and share all AKTU PYQs.';
const GUEST_REASON_OFFLINE = 'Free account required — save notes offline so you can study without internet.';

const SECTION_META: Record<
  MaterialSection,
  { title: string; colorKey: 'accent' | 'green' | 'blue' | 'purple'; copy: string }
> = {
  notes: { title: 'Notes', colorKey: 'accent', copy: 'By educator & subject' },
  pyq: { title: 'AKTU PYQs', colorKey: 'green', copy: 'Previous year papers' },
  handwritten: { title: 'Handwritten', colorKey: 'blue', copy: 'Student revision notes' },
  syllabus: { title: 'Syllabus', colorKey: 'purple', copy: 'Year 1–4 syllabus PDFs' }
};

function renderSectionBadgeIcon(key: MaterialSection, color: string) {
  if (key === 'notes') return <NotesDocIcon color={color} size={18} />;
  if (key === 'pyq') return <PyqPapersIcon color={color} size={18} />;
  if (key === 'handwritten') return <PenToolIcon color={color} size={18} />;
  return <SyllabusIcon color={color} size={18} />;
}

function devNoticeTagColors(tag: DeveloperNotice['tag'], isDark: boolean) {
  if (tag === 'Alert') {
    return {
      bg: isDark ? 'rgba(248, 113, 113, 0.16)' : 'rgba(220, 38, 38, 0.10)',
      border: isDark ? 'rgba(248, 113, 113, 0.30)' : 'rgba(220, 38, 38, 0.22)',
      text: isDark ? '#F87171' : '#DC2626'
    };
  }
  if (tag === 'Fix') {
    return {
      bg: isDark ? 'rgba(74, 222, 128, 0.15)' : 'rgba(22, 163, 74, 0.10)',
      border: isDark ? 'rgba(74, 222, 128, 0.28)' : 'rgba(22, 163, 74, 0.22)',
      text: isDark ? '#4ADE80' : '#16A34A'
    };
  }
  if (tag === 'Notes') {
    return {
      bg: isDark ? 'rgba(251, 191, 36, 0.14)' : 'rgba(217, 119, 6, 0.11)',
      border: isDark ? 'rgba(251, 191, 36, 0.28)' : 'rgba(217, 119, 6, 0.22)',
      text: isDark ? '#FBBF24' : '#D97706'
    };
  }
  return {
    bg: isDark ? 'rgba(96, 165, 250, 0.16)' : 'rgba(37, 99, 235, 0.10)',
    border: isDark ? 'rgba(96, 165, 250, 0.30)' : 'rgba(37, 99, 235, 0.22)',
    text: isDark ? '#60A5FA' : '#2563EB'
  };
}

type LibraryScreenProps = {
  owner: string;
  accountName: string;
  accountEmail: string;
  accountPhoto?: string | null;
  online: boolean;
  prefs: UserPreferences;
  onUpdatePref: <K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) => void;
  externalNotice: string;
  onClearExternalNotice: () => void;
  appUpdate?: Extract<AppUpdateState, { status: 'optional' }> | null;
  settingsAppUpdate?: Exclude<AppUpdateState, { status: 'up-to-date' }> | null;
  appVersion?: string;
  checkingUpdate?: boolean;
  onOpenUpdate?: () => void;
  onDismissUpdate?: () => void;
  onCheckForUpdates?: (manual?: boolean) => Promise<void>;
  onSignIn: (reason?: string) => void;
  onCreateAccount?: () => void;
  onChangePassword?: () => void;
  onOpenTutorial?: () => void;
  tutorialActive?: boolean;
  tutorialBridge?: React.RefObject<TutorialBridge | null>;
  onSignOut: () => Promise<void>;
};

const libraryKeyExtractor = (item: Subject | Material | LocalDocument) =>
  'material' in item ? `${item.material._id}:${item.material.contentHash}` : item._id;

export default function LibraryScreen(props: LibraryScreenProps) {
  return (
    <TabBarProvider>
      {props.owner ? <LibraryContent key={props.owner} {...props} /> : <GuestLibrarySession {...props} />}
    </TabBarProvider>
  );
}

function GuestLibrarySession(props: LibraryScreenProps) {
  const [sessionOwner, setSessionOwner] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const palette = getTheme(props.prefs.theme);
  useEffect(() => {
    let active = true;
    let close: (() => Promise<void>) | undefined;
    setFailed(false);
    void beginGuestLibrarySession().then(session => {
      close = session.close;
      if (active) setSessionOwner(session.owner);
      else void session.close().catch(() => {});
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; if (close) void close().catch(() => {}); };
  }, [attempt]);
  if (!sessionOwner) return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: palette.panel }}>
      {failed ? <><Text style={{ color: palette.muted }}>Could not start a fresh guest session.</Text><Action label="Retry" theme={props.prefs.theme} onPress={() => setAttempt(value => value + 1)} /></> : <LoadingIndicator accessibilityLabel="Starting guest session" color={palette.accent} />}
    </View>
  );
  return <LibraryContent key={sessionOwner} {...props} guestOwner={sessionOwner} />;
}

function LibraryContent({
  owner,
  guestOwner,
  accountName,
  accountEmail,
  accountPhoto,
  online,
  prefs,
  onUpdatePref,
  externalNotice,
  onClearExternalNotice,
  appUpdate,
  settingsAppUpdate,
  appVersion,
  checkingUpdate,
  onOpenUpdate,
  onDismissUpdate,
  onCheckForUpdates,
  onSignIn,
  onCreateAccount,
  onChangePassword,
  onOpenTutorial,
  tutorialActive,
  tutorialBridge,
  onSignOut
}: LibraryScreenProps & { guestOwner?: string }) {
  const palette = getTheme(prefs.theme);
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const dockClearance = useDockClearance();
  const openInfo = useProjectInfo();
  const [tab, setTab] = useState<TabKey>(online ? 'home' : 'downloads');
  const initialTabRef = useRef(tab);
  const userNavigatedRef = useRef(false);
  const startupOfflineAppliedRef = useRef(!online);
  const [libTab, setLibTab] = useState<LibraryViewTab>('downloaded');
  const [browse, setBrowse] = useState<BrowseFlowState>(() => createInitialBrowseState(prefs.year));
  const [sourcesBySection, setSourcesBySection] = useState<Record<string, SourceSummary[]>>({});
  const [sourcesLoading, setSourcesLoading] = useState(false);
  const [subjectSourcesByKey, setSubjectSourcesByKey] = useState<Record<string, SourceSummary[]>>({});
  const [subjectSourcesLoading, setSubjectSourcesLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [universalQuery, setUniversalQuery] = useState('');
  const [universalDropdownOpen, setUniversalDropdownOpen] = useState(false);
  const [universalHits, setUniversalHits] = useState<HomeSearchHit[]>([]);
  const [universalSearching, setUniversalSearching] = useState(false);
  const [notesStyle, setNotesStyle] = useState<NotesStyleFilter>('all');
  const [highlightNotes, setHighlightNotes] = useState<Material[]>([]);
  const [highlightLoading, setHighlightLoading] = useState(false);
  const [highlightFilter, setHighlightFilter] = useState<'all' | 'one-shot' | 'handwritten'>('all');
  const [labNotes, setLabNotes] = useState<Material[]>([]);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [remote, setRemote] = useState<CatalogueCacheEntry & { scope: string }>({
    scope: '',
    items: [],
    total: 0,
    loadedThrough: 0,
    matchedMaterials: []
  });
  const [recent, setRecent] = useState<LocalDocument[]>([]);
  const [progressDocs, setProgressDocs] = useState<Array<{ material: ReadableMaterial; page: number }>>([]);
  const [local, setLocal] = useState<LocalDocument[]>([]);
  const [savedDocs, setSavedDocs] = useState<LocalDocument[]>([]);
  const [busy, setBusy] = useState(false);
  const [savingIds, setSavingIds] = useState<Set<string>>(() => new Set());
  const [pyqTransferBusy, setPyqTransferBusy] = useState(false);
  const [contextPicker, setContextPicker] = useState<'year' | 'semester' | 'branch' | null>(null);
  const [loading, setLoading] = useState(false);
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pyqTransferFraction, setPyqTransferFraction] = useState(0);
  const [openingPdf, setOpeningPdf] = useState(false);
  const [openingMaterial, setOpeningMaterial] = useState<Material | null>(null);
  const [notice, setNotice] = useState('');
  const [reader, setReader] = useState<{ material: ReadableMaterial; path: string | null } | null>(null);
  const [inspectedMaterial, setInspectedMaterial] = useState<Material | null>(null);
  const [relevantItems, setRelevantItems] = useState<Material[]>([]);
  const [relevantLoading, setRelevantLoading] = useState(false);
  const [relevantError, setRelevantError] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [avatarOptionsOpen, setAvatarOptionsOpen] = useState(false);
  const [avatarId, setAvatarId] = useState<AvatarChoice | null>(owner ? null : 'initials');
  const [avatarReady, setAvatarReady] = useState(!owner);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const photo = accountPhotoUrl(accountPhoto);
  const selectedAvatar = defaultAvatar(avatarId, photo);
  const avatarPhoto = selectedAvatar === 'account-photo' ? photo : undefined;
  const vectorAvatar = selectedAvatar !== 'account-photo' ? selectedAvatar : 'initials';
  const [installationHelpOpen, setInstallationHelpOpen] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => void;
  } | null>(null);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [customizeFeedOpen, setCustomizeFeedOpen] = useState(false);
  const [materialSort, setMaterialSort] = useState<MaterialDisplaySort>('default');
  const [resumeIndex, setResumeIndex] = useState(0);
  const [officialUnreadCount, setOfficialUnreadCount] = useState(0);
  const [showResources, setShowResources] = useState(false);
  const [showCalculator, setShowCalculator] = useState(false);
  const [showSubjectSyllabus, setShowSubjectSyllabus] = useState(false);
  const [showSubjectSyllabusModal, setShowSubjectSyllabusModal] = useState(false);
  const [latestNotice, setLatestNotice] = useState<Announcement | null>(null);
  const [devNoticeState, setDevNoticeState] = useState<{ latest: DeveloperNotice | null; unreadCount: number }>({
    latest: null,
    unreadCount: 0
  });
  const [devPillDismissed, setDevPillDismissed] = useState(false);
  const [electives, setElectives] = useState<string[]>([]);
  const alive = useRef(true);
  const openingDelayTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pyqTransfer = useRef<AbortController | null>(null);
  const batchDownloadSignal = useRef<AbortController | null>(null);
  const catalogueCache = useRef(new Map<string, CatalogueCacheEntry>());
  const loadMoreRequest = useRef<AbortController | null>(null);
  const sourceCache = useRef(new Map<string, SourceSummary[]>());
  const sourceInFlight = useRef(new Map<string, Promise<SourceSummary[]>>());
  const highlightCache = useRef<{ year: AcademicYear | ''; semester: number | null; revision: number; items: Material[] } | null>(null);
  const highlightInFlight = useRef<{ year: AcademicYear | ''; semester: number | null; revision: number; promise: Promise<Material[]> } | null>(null);
  const labCache = useRef<{ year: AcademicYear | ''; semester: number | null; revision: number; items: Material[] } | null>(null);
  const labInFlight = useRef<{ year: AcademicYear | ''; semester: number | null; revision: number; promise: Promise<Material[]> } | null>(null);
  const openAnnouncementsRef = useRef<(() => void) | null>(null);
  const openDevNoticesRef = useRef<(() => void) | null>(null);
  const lastHandledRevision = useRef(0);
  const lastDashboardRevision = useRef(0);
  const lastBrowseTapRef = useRef(0);
  const browseSearchInputRef = useRef<RNTextInput | null>(null);
  const dashboardScrollRef = useRef<ScrollView | null>(null);
  const dashboardFrameRef = useRef<View | null>(null);
  const dashboardContentRef = useRef<View | null>(null);
  const contextChipsRef = useRef<View | null>(null);
  const headerUtilityRef = useRef<View | null>(null);
  const searchBarRef = useRef<View | null>(null);
  const browseCardRef = useRef<View | null>(null);
  const toolsCardRef = useRef<View | null>(null);
  const settingsTabRef = useRef<View | null>(null);
  const tutorialLayoutListener = useRef<(() => void) | null>(null);
  const notifyTutorialLayout = useCallback(() => tutorialLayoutListener.current?.(), []);
  const dashboardShowing = useRef(false);
  const { scrollHandler, expand, collapse, stopScrollTracking, stationaryHandlers } = useTabBarScroll();
  const dashboardViewport = useScrollViewport();
  const browseViewport = useScrollViewport();
  const settingsViewport = useScrollViewport();
  const handleDevLatestChange = useCallback(
    (info: { latest: DeveloperNotice | null; unreadCount: number }) => setDevNoticeState(info),
    []
  );
  const handleOfficialUnreadChange = useCallback((count: number) => setOfficialUnreadCount(count), []);

  const loadProfileFeedOnce = useCallback(
    async (
      cacheRef: React.MutableRefObject<{ year: AcademicYear | ''; semester: number | null; revision: number; items: Material[] } | null>,
      inFlightRef: React.MutableRefObject<{ year: AcademicYear | ''; semester: number | null; revision: number; promise: Promise<Material[]> } | null>,
      year: AcademicYear | '',
      sem: number | null,
      rev: number,
      fetcher: () => Promise<Material[]>,
      signal?: AbortSignal
    ): Promise<Material[]> => {
      const cached = cacheRef.current;
      if (cached && cached.year === year && cached.semester === sem && cached.revision === rev) {
        return cached.items;
      }
      const pending = inFlightRef.current;
      if (pending && pending.year === year && pending.semester === sem && pending.revision === rev && !signal) {
        return pending.promise;
      }
      const req = fetcher().then((items) => {
        cacheRef.current = { year, semester: sem, revision: rev, items };
        return items;
      });
      if (!signal) {
        inFlightRef.current = { year, semester: sem, revision: rev, promise: req };
        void req.finally(() => {
          if (inFlightRef.current?.promise === req) inFlightRef.current = null;
        });
      }
      return req;
    },
    []
  );

  const loadHighlightNotesOnce = useCallback(
    (year: AcademicYear | '', sem: number | null, rev: number, signal?: AbortSignal): Promise<Material[]> => {
      const yearParam = year ? Number(year) : undefined;
      const semParam = sem ?? undefined;
      return loadProfileFeedOnce(
        highlightCache,
        highlightInFlight,
        year,
        sem,
        rev,
        () =>
          Promise.all([
            fetchMaterials({ type: 'notes', q: 'one shot', year: yearParam, semester: semParam, limit: 50 }, signal),
            fetchMaterials({ type: 'handwritten', year: yearParam, semester: semParam, limit: 50 }, signal)
          ]).then(([oneShotRes, handwrittenRes]) => {
            const merged = filterMaterialsForProfile(mergeHighlightNotes(oneShotRes.items, handwrittenRes.items, year), year, sem);
            void writeCatalogueSwr(`highlights:${year || 'all'}`, merged);
            return merged;
          }),
        signal
      );
    },
    [loadProfileFeedOnce]
  );

  const loadLabNotesOnce = useCallback(
    (year: AcademicYear | '', sem: number | null, rev: number, signal?: AbortSignal): Promise<Material[]> =>
      loadProfileFeedOnce(
        labCache,
        labInFlight,
        year,
        sem,
        rev,
        () =>
          fetchLabs({ year: year ? Number(year) : undefined, semester: sem ?? undefined, limit: 30 }, signal).then((res) => {
            const filtered = filterMaterialsForProfile(res.items, year, sem);
            void writeCatalogueSwr(`labs:${year || 'all'}`, filtered);
            return filtered;
          }),
        signal
      ),
    [loadProfileFeedOnce]
  );

  const loadSourcesOnce = useCallback(
    async (sourceType: MaterialSection, year?: number, force = false): Promise<SourceSummary[]> => {
      const cacheKey = `${sourceType}:${year ?? 'all'}`;
      if (!force && sourceCache.current.has(cacheKey)) {
        return sourceCache.current.get(cacheKey)!;
      }
      const pending = sourceInFlight.current.get(cacheKey);
      if (pending && !force) return pending;

      const req = fetchSources({
        type: sourceType === 'notes' ? 'notes,handwritten' : sourceType,
        ...(year ? { year } : {})
      })
        .then((res) => {
          sourceCache.current.set(cacheKey, res.items);
          void writeCatalogueSwr(`sources:${cacheKey}`, res.items);
          if (alive.current) {
            setSourcesBySection((prev) => ({ ...prev, [cacheKey]: res.items }));
          }
          return res.items;
        })
        .finally(() => {
          if (sourceInFlight.current.get(cacheKey) === req) {
            sourceInFlight.current.delete(cacheKey);
          }
        });
      sourceInFlight.current.set(cacheKey, req);
      return req;
    },
    []
  );

  const cacheResult = useCallback(
    (key: string, value: CatalogueCacheEntry) => {
      const cache = catalogueCache.current;
      if (cache.has(key)) cache.delete(key);
      else if (cache.size >= 30) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
      }
      cache.set(key, value);
    },
    []
  );

  const { section, step: browseStep, selectedSource, browseYear, semester, subject } = browse;
  const activeEducatorYear: number | undefined =
    browseYear === 'all'
      ? undefined
      : browseYear === '1' || browseYear === '2' || browseYear === '3' || browseYear === '4'
        ? Number(browseYear)
        : prefs.year === '1' || prefs.year === '2' || prefs.year === '3' || prefs.year === '4'
          ? Number(prefs.year)
          : undefined;
  const activeEducatorYearKey: AcademicYear | null = activeEducatorYear
    ? (String(activeEducatorYear) as AcademicYear)
    : null;
  const isBrowseTab = tab === 'home' || tab === 'search';
  const syllabusView = isBrowseTab && section === 'syllabus';
  const materialsView = syllabusView || (browseStep === 'materials' && !!subject);
  const showEducatorFilter = !section || sectionHasEducator(section);
  const isDashboard = tab === 'home' && !section && !subject && !search;
  dashboardShowing.current = isDashboard;
  const readerOwner = owner || guestOwner!;
  const scope = `${browseStep}:${section || 'all'}:${selectedSource || 'all'}:${subject?._id || 'subjects'}:${browseYear || 'none'}:${semester ?? 'all'}:${search}:${notesStyle}:${page}:${browse.branch || 'all-branches'}`;

  const buildBrowseParams = useCallback(
    (targetPage: number, forMaterialsOnly: boolean) => ({
      section,
      page: targetPage,
      subjectId: forMaterialsOnly ? subject?._id : undefined,
      q: search ? parseSectionSearchQuery(search, section).query || apiSearchQuery(search) : undefined,
      branch: forMaterialsOnly ? undefined : browse.branch,
      source: selectedSource ?? undefined,
      year: !subject && semester === null && browseYear && browseYear !== 'all' ? Number(browseYear) : undefined,
      semester: !subject && semester !== null ? semester : undefined,
      style: forMaterialsOnly && (!section || section === 'notes') ? notesStyle : ('all' as const)
    }),
    [section, subject, search, browse.branch, selectedSource, semester, browseYear, notesStyle]
  );

  const loadMoreMaterials = useCallback(() => {
    if (!online || !isBrowseTab || isDashboard || !materialsView || loading || loadingMore || page !== 1) return;
    if (remote.scope !== scope || !browsePageBounds(remote.loadedThrough, remote.total).canGoForward) return;
    if (loadMoreRequest.current) return;

    const controller = new AbortController();
    loadMoreRequest.current = controller;
    const nextPage = remote.loadedThrough + 1;
    setLoadingMore(true);
    void loadBrowseCatalogue(
      buildBrowseParams(nextPage, true),
      {
        materials: query => fetchMaterials(query, controller.signal),
        subjects: query => fetchSubjects(query, controller.signal)
      }
    )
      .then((data) => {
        if (!alive.current || controller.signal.aborted) return;
        const appended = mergeUniqueMaterials(remote.items as Material[], data.items as Material[]);
        const items = syllabusView ? sortSyllabusMaterials(appended) : sortMaterialsForDisplay(appended);
        const updated = { scope, items, total: data.total, loadedThrough: nextPage, matchedMaterials: remote.matchedMaterials };
        cacheResult(scope, updated);
        setRemote(updated);
      })
      .catch(() => {
        if (alive.current && !controller.signal.aborted) setNotice('Could not load more files. Tap the down arrow to retry.');
      })
      .finally(() => {
        if (loadMoreRequest.current === controller) {
          loadMoreRequest.current = null;
          if (alive.current) setLoadingMore(false);
        }
      });
  }, [
    online,
    isBrowseTab,
    isDashboard,
    materialsView,
    syllabusView,
    loading,
    loadingMore,
    page,
    remote,
    scope,
    buildBrowseParams,
    cacheResult
  ]);

  useEffect(() => {
    setLoadingMore(false);
    return () => {
      loadMoreRequest.current?.abort();
      loadMoreRequest.current = null;
    };
  }, [scope, revision, online, tab]);

  useEffect(() => {
    if (externalNotice) {
      setNotice(externalNotice);
      onClearExternalNotice();
    }
  }, [externalNotice, onClearExternalNotice]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => {
      if (alive.current) setNotice('');
    }, 3200);
    return () => clearTimeout(timer);
  }, [notice]);

  const refresh = useCallback(async () => {
    const store = await libraryStore();
    const [downloaded, saved, history, progress] = owner
      ? await Promise.all([
          (await downloads()).list(owner),
          store.list(owner, 'saved'),
          store.list(readerOwner, 'recent'),
          store.listReadingProgress(readerOwner)
        ])
      : [
          [],
          [],
          await store.list(readerOwner, 'recent'),
          await store.listReadingProgress(readerOwner)
        ];
    if (alive.current) {
      setLocal(downloaded);
      setSavedDocs(saved);
      setRecent(history.slice(0, 6));
      setProgressDocs(progress);
    }
  }, [owner, readerOwner]);
  useEffect(() => {
    alive.current = true;
    void refresh().catch(() => setNotice('Could not load Library. Please try again.'));
    void loadElectives().then((saved) => {
      if (alive.current) setElectives(saved);
    });
    return () => {
      alive.current = false;
      if (openingDelayTimer.current) {
        clearTimeout(openingDelayTimer.current);
        openingDelayTimer.current = null;
      }
      pyqTransfer.current?.abort();
      void downloads()
        .then((manager) => manager.cancel(readerOwner))
        .catch(() => {});
    };
  }, [readerOwner, refresh]);

  const dismissRecentCard = useCallback(
    (material: ReadableMaterial) => {
      void Haptics.selectionAsync().catch(() => {});
      void libraryStore()
        .then((store) => store.dismissRecent(readerOwner, material))
        .then(() => refresh())
        .catch(() => {});
    },
    [readerOwner, refresh]
  );

  // Live universal search across subjects and all material categories (Home & Browse)
  useEffect(() => {
    const trimmed = universalQuery.trim();
    if ((!isDashboard && !isBrowseTab) || !online || !trimmed || !universalDropdownOpen) {
      setUniversalHits([]);
      setUniversalSearching(false);
      return;
    }
    const controller = new AbortController();
    let active = true;
    setUniversalSearching(true);
    const timer = setTimeout(() => {
      const parsed = parseSectionSearchQuery(trimmed, isDashboard ? null : section);
      const searchType = parsed.targetSection === 'notes' ? 'notes,handwritten' : parsed.targetSection ?? undefined;
      const searchSource =
        !isDashboard && sectionHasEducator(parsed.targetSection) ? selectedSource ?? undefined : undefined;
      const searchYear =
        !isDashboard && browseYear && browseYear !== 'all' ? Number(browseYear) : undefined;
      const searchSemester = !isDashboard && semester !== null ? semester : undefined;
      const apiQ = parsed.query || undefined;
      Promise.all([
        searchType === 'syllabus'
          ? Promise.resolve({ items: [] as Subject[] })
          : fetchSubjects(
              {
                q: apiQ,
                type: searchType,
                source: searchSource,
                year: searchYear,
                semester: searchSemester,
                branch: !isDashboard ? browse.branch : undefined,
                limit: 10
              },
              controller.signal
            ),
        fetchMaterials(
          {
            q: apiQ,
            type: searchType,
            source: searchSource,
            year: searchYear,
            semester: searchSemester,
            branch: !isDashboard ? browse.branch : undefined,
            limit: 30
          },
          controller.signal
        )
      ])
        .then(([subjRes, matRes]) => {
          if (!active) return;
          const filteredMaterials = sortMaterialsForDisplay(filterSearchMaterials(matRes.items, trimmed));
          const hits: HomeSearchHit[] = [
            ...subjRes.items.map((item) => ({ kind: 'subject' as const, item })),
            ...filteredMaterials.map((item) => ({ kind: 'material' as const, item }))
          ].slice(0, 20);
          setUniversalHits(hits);
        })
        .catch(() => {
          if (active) setUniversalHits([]);
        })
        .finally(() => {
          if (active) setUniversalSearching(false);
        });
    }, 240);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [universalQuery, universalDropdownOpen, isDashboard, isBrowseTab, online, section, selectedSource, browseYear, semester, browse.branch]);

  // Load One Shot, Handwritten & Lab notes together for the Browse Notes dashboard (bound to activeEducatorYear + SQLite SWR)
  useEffect(() => {
    if (!isBrowseTab || isDashboard || section !== 'notes' || browseStep !== 'sources' || !online) {
      return;
    }
    const targetYear: AcademicYear | '' = activeEducatorYearKey ?? '';
    const swrSuffix = activeEducatorYear ?? 'all';
    const cached = highlightCache.current;
    const cachedLabs = labCache.current;
    const hasHighlightCache =
      cached && cached.year === targetYear && cached.semester === null && cached.revision === revision;
    const hasLabCache =
      cachedLabs && cachedLabs.year === targetYear && cachedLabs.semester === null && cachedLabs.revision === revision;
    if (hasHighlightCache && hasLabCache) {
      setHighlightNotes((prev) => (prev === cached.items ? prev : cached.items));
      setLabNotes((prev) => (prev === cachedLabs.items ? prev : cachedLabs.items));
      setHighlightLoading((prev) => (prev ? false : prev));
      return;
    }
    const controller = new AbortController();
    let active = true;
    let networkResolved = false;
    let hydratedSwr = false;
    setHighlightLoading(true);
    void Promise.all([
      readCatalogueSwr<Material[]>(`highlights:${swrSuffix}`),
      readCatalogueSwr<Material[]>(`labs:${swrSuffix}`)
    ]).then(([swrHighlights, swrLabs]) => {
      if (!active || networkResolved) return;
      if (Array.isArray(swrHighlights) && swrHighlights.length > 0) {
        hydratedSwr = true;
        setHighlightNotes(swrHighlights);
        setHighlightLoading(false);
      }
      if (Array.isArray(swrLabs) && swrLabs.length > 0) {
        hydratedSwr = true;
        setLabNotes(swrLabs);
      }
    });
    Promise.all([
      loadHighlightNotesOnce(targetYear, null, revision, controller.signal),
      loadLabNotesOnce(targetYear, null, revision, controller.signal).catch(() => [] as Material[])
    ])
      .then(([merged, labs]) => {
        if (active) {
          networkResolved = true;
          setHighlightNotes(merged);
          setLabNotes(labs);
        }
      })
      .catch(() => {
        if (active && !hydratedSwr) {
          setHighlightNotes([]);
          setLabNotes([]);
        }
      })
      .finally(() => {
        if (active) setHighlightLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [isBrowseTab, isDashboard, section, browseStep, online, activeEducatorYear, activeEducatorYearKey, revision, loadHighlightNotesOnce, loadLabNotesOnce]);

  // Load relevant materials tailored to the user's saved academic profile & electives (with SQLite SWR instant paint)
  useEffect(() => {
    if (!isDashboard || !online) return;
    const controller = new AbortController();
    let active = true;
    let networkResolved = false;
    let hydratedSwr = false;
    const relevantSwrKey = `relevant:${prefs.branch}:${prefs.year}:${prefs.semester ?? 'all'}:${prefs.preferredSource || 'all'}:${prefs.preferredType}:${electives.join(',')}`;
    setRelevantLoading(true);
    setRelevantError(false);
    void readCatalogueSwr<Material[]>(relevantSwrKey).then((swrItems) => {
      if (!active || networkResolved) return;
      if (Array.isArray(swrItems) && swrItems.length > 0) {
        hydratedSwr = true;
        setRelevantItems(swrItems);
        setRelevantLoading(false);
      }
    });
    const baseQuery = relevantMaterialQuery(prefs);
    const electiveRequests = electives.slice(0, 4).map((code) => {
      const entry = findSyllabusSubject(code);
      return fetchMaterials({ ...baseQuery, q: entry?.name || code, limit: 10 }, controller.signal).catch(() => ({
        items: [] as Material[],
        total: 0,
        page: 1,
        limit: 10
      }));
    });
    Promise.all([fetchMaterials(baseQuery, controller.signal), ...electiveRequests])
      .then(([baseRes, ...electiveRes]) => {
        if (!active) return;
        networkResolved = true;
        const electivePool = sortMaterialsForDisplay(
          electiveRes.flatMap((res) => res.items)
        );
        const merged = mergeUniqueMaterials(electivePool, sortMaterialsForDisplay(baseRes.items));
        let finalItems = merged;
        if (electives.length > 0) {
          const preferred: Material[] = [];
          const fallback: Material[] = [];
          for (const item of merged) {
            if (matchesSelectedElectives(item.title, electives, item.semester)) preferred.push(item);
            else fallback.push(item);
          }
          finalItems = [...preferred, ...fallback];
        }
        setRelevantItems(finalItems);
        setRelevantError(false);
        void writeCatalogueSwr(relevantSwrKey, finalItems);
      })
      .catch(() => {
        if (active && !hydratedSwr) {
          setRelevantItems([]);
          setRelevantError(true);
        }
      })
      .finally(() => {
        if (active) {
          lastDashboardRevision.current = revision;
          setRelevantLoading(false);
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [isDashboard, online, prefs.year, prefs.semester, prefs.branch, prefs.preferredSource, prefs.preferredType, electives, revision]);

  // Background prefetch Notes educator counts & highlight notes so switching Home -> Browse is instant
  useEffect(() => {
    if (!online) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const raf = requestAnimationFrame(() => {
      timer = setTimeout(() => {
        const activePrefetchKey = `notes:${activeEducatorYear ?? 'all'}`;
        if (!sourceCache.current.has(activePrefetchKey)) {
          void loadSourcesOnce('notes', activeEducatorYear).catch(() => {});
        }
        if (activeEducatorYear !== undefined && !sourceCache.current.has('notes:all')) {
          void loadSourcesOnce('notes', undefined).catch(() => {});
        }
        void loadHighlightNotesOnce(activeEducatorYearKey ?? '', null, revision)
          .then((items) => {
            if (alive.current) setHighlightNotes((prev) => (prev === items ? prev : items));
          })
          .catch(() => {});
        void loadLabNotesOnce(activeEducatorYearKey ?? '', null, revision)
          .then((items) => {
            if (alive.current) setLabNotes((prev) => (prev === items ? prev : items));
          })
          .catch(() => {});
      }, 120);
    });
    return () => {
      cancelAnimationFrame(raf);
      if (timer !== null) clearTimeout(timer);
    };
  }, [online, activeEducatorYear, activeEducatorYearKey, revision, loadSourcesOnce, loadHighlightNotesOnce, loadLabNotesOnce]);

  // Ensure educator options stay available when searching/filtering subjects or materials
  useEffect(() => {
    if (!isBrowseTab || isDashboard || !online || section === 'syllabus') return;
    const targetSection = section || 'notes';
    if (browseStep === 'sources' || browseStep === 'years') return;
    const cacheKey = `${targetSection}:${activeEducatorYear ?? 'all'}`;
    if (!sourceCache.current.has(cacheKey)) {
      void loadSourcesOnce(targetSection, activeEducatorYear).catch(() => {});
    }
  }, [isBrowseTab, isDashboard, online, browseStep, section, activeEducatorYear, loadSourcesOnce]);

  // Browse / Section catalogue fetch (sources, subjects, or materials + in-memory cache)
  useEffect(() => {
    if (!isBrowseTab || isDashboard || !online) return;
    const forceRefresh = revision !== lastHandledRevision.current;

    if (browseStep === 'subject-sources' && subject) {
      const targetType = section === 'handwritten' ? 'handwritten' : 'notes,handwritten';
      const subjectKey = `${subject._id}:${targetType}`;
      if (!forceRefresh && subjectSourcesByKey[subjectKey]) {
        lastHandledRevision.current = revision;
        setSubjectSourcesLoading(false);
        setNotice('');
        return;
      }
      const controller = new AbortController();
      let active = true;
      setSubjectSourcesLoading(true);
      setNotice('');
      const resolveAndFetch = async () => {
        let resolvedId = subject._id;
        if (resolvedId.startsWith('curriculum:')) {
          const [, semStr, code, ver] = resolvedId.split(':');
          const candidates = await fetchSubjects({ q: code, semester: Number(semStr), page: 1, limit: 50 }, controller.signal);
          const exact = candidates.items.find(
            item => item.code.toUpperCase() === code && item.semester === Number(semStr) && (!ver || item.syllabusVersion === decodeURIComponent(ver))
          ) || candidates.items.find(item => item.code.toUpperCase() === code && item.semester === Number(semStr));
          if (!exact) return [];
          resolvedId = exact._id;
        }
        const res = await fetchSources({ subjectId: resolvedId, type: targetType }, controller.signal);
        return res.items;
      };
      resolveAndFetch()
        .then((items) => {
          if (!active) return;
          setSubjectSourcesByKey((prev) => ({ ...prev, [subjectKey]: items }));
        })
        .catch(() => {
          if (active) setNotice('Could not load educators for this subject. Please try again.');
        })
        .finally(() => {
          if (active) {
            lastHandledRevision.current = revision;
            setSubjectSourcesLoading(false);
          }
        });
      return () => {
        active = false;
        controller.abort();
      };
    }

    if (browseStep === 'sources' || browseStep === 'years') {
      const sourceSection = section || 'notes';
      if (!sectionHasEducator(sourceSection) && browseStep === 'sources') {
        lastHandledRevision.current = revision;
        return;
      }
      const targetYear = browseStep === 'sources' ? activeEducatorYear : undefined;
      const cacheKey = `${sourceSection}:${targetYear ?? 'all'}`;
      if (!forceRefresh && sourceCache.current.has(cacheKey)) {
        lastHandledRevision.current = revision;
        setSourcesBySection((prev) =>
          prev[cacheKey]
            ? prev
            : {
                ...prev,
                [cacheKey]: sourceCache.current.get(cacheKey)!
              }
        );
        setSourcesLoading(false);
        setNotice('');
        return;
      }
      let active = true;
      let networkResolved = false;
      let hydratedSwr = false;
      setSourcesLoading(true);
      setNotice('');
      if (!forceRefresh) {
        void readCatalogueSwr<SourceSummary[]>(`sources:${cacheKey}`).then((swrSources) => {
          if (!active || networkResolved) return;
          if (Array.isArray(swrSources) && swrSources.length > 0) {
            hydratedSwr = true;
            setSourcesBySection((prev) => (prev[cacheKey]?.length ? prev : { ...prev, [cacheKey]: swrSources }));
            setSourcesLoading(false);
          }
        });
      }
      loadSourcesOnce(sourceSection, targetYear, forceRefresh)
        .then(() => {
          networkResolved = true;
        })
        .catch(() => {
          if (active && !hydratedSwr) {
            setNotice('Could not reach the library. Your downloaded PDFs still work offline.');
          }
        })
        .finally(() => {
          if (active) {
            lastHandledRevision.current = revision;
            setSourcesLoading(false);
          }
        });
      return () => {
        active = false;
      };
    }

    if (!forceRefresh) {
      const cached = catalogueCache.current.get(scope);
      if (cached) {
        lastHandledRevision.current = revision;
        setRemote({ scope, ...cached });
        setLoading(false);
        setNotice('');
        return;
      }
    }

    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setNotice('');

    const load = () => loadBrowseCatalogue(buildBrowseParams(page, materialsView), {
      materials: query => fetchMaterials(query, controller.signal),
      subjects: query => fetchSubjects(query, controller.signal)
    });

    load()
      .then((data) => {
        if (!active) return;
        const entry = { items: data.items, total: data.total, loadedThrough: page, matchedMaterials: data.matchedMaterials || [] };
        cacheResult(scope, entry);
        setRemote({ scope, ...entry });
      })
      .catch(() => {
        if (active) {
          setRemote({ scope, items: [], total: 0, loadedThrough: page, matchedMaterials: [] });
          setNotice('Could not reach the library. Your downloaded PDFs still work offline.');
        }
      })
      .finally(() => {
        if (active) {
          lastHandledRevision.current = revision;
          setLoading(false);
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    isBrowseTab,
    isDashboard,
    online,
    revision,
    browseStep,
    section,
    selectedSource,
    browse.branch,
    subject,
    browseYear,
    activeEducatorYear,
    semester,
    search,
    page,
    scope,
    materialsView,
    notesStyle,
    buildBrowseParams,
    cacheResult,
    loadSourcesOnce
  ]);

  useEffect(() => {
    setBrowse((prev) => {
      if (prev.step !== 'sources' || prev.browseYear === 'all') return prev;
      const nextYear = prefs.year || null;
      if (prev.browseYear === nextYear) return prev;
      return { ...prev, browseYear: nextYear, semester: null };
    });
  }, [prefs.year]);

  useEffect(() => {
    if (tab !== initialTabRef.current) userNavigatedRef.current = true;
  }, [tab]);

  useEffect(() => {
    if (online) {
      startupOfflineAppliedRef.current = true;
      return;
    }
    if (!startupOfflineAppliedRef.current && !userNavigatedRef.current) {
      startupOfflineAppliedRef.current = true;
      setTab('downloads');
    }
  }, [online]);

  const clearBrowseSearch = useCallback(() => {
    setPage(1);
    setSearch('');
    setUniversalQuery('');
    setUniversalDropdownOpen(false);
  }, []);

  // Step-by-step Android hardware back navigation
  useEffect(() => {
    if (tutorialActive || showResults || showResources || showCalculator || showSubjectSyllabus) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (reader) return false;
      if (isDashboard) return false;
      const previous = isBrowseTab ? stepBackBrowseFlow(browse) : null;
      if (previous) {
        setBrowse(previous);
        clearBrowseSearch();
        return true;
      }
      if (tab === 'search' && browse.section === 'syllabus') {
        setBrowse(enterBrowseSection('notes', prefs.year));
        setNotesStyle('all');
        setHighlightFilter('all');
        clearBrowseSearch();
        expand();
        return true;
      }
      setTab('home');
      setBrowse(createInitialBrowseState(prefs.year));
      clearBrowseSearch();
      expand();
      return true;
    });
    return () => listener.remove();
  }, [tutorialActive, showResults, showResources, showCalculator, showSubjectSyllabus, reader, isBrowseTab, isDashboard, browse, tab, prefs.year, clearBrowseSearch, expand]);

  useEffect(() => {
    if (!owner) return;
    let active = true;
    void loadAccountAvatar(owner).then(id => {
      if (active) { setAvatarId(id); setAvatarReady(true); }
    }).catch(() => {
      if (active) { setAvatarId(null); setAvatarReady(true); }
    });
    return () => { active = false; };
  }, [owner]);

  const avatarInitial = (prefs.displayName || accountName).trim().charAt(0).toUpperCase() || 'A';
  const tabs: GlassTabConfig[] = useMemo(
    () => [
      { key: 'home', label: 'Home', icon: 'home' },
      { key: 'search', label: 'Browse', icon: 'search' },
      { key: 'downloads', label: 'Library', icon: 'library' },
      { key: 'profile', label: 'Settings', icon: 'profile', avatarText: avatarInitial, avatarId: vectorAvatar, avatarPhoto }
    ],
    [avatarInitial, vectorAvatar, avatarPhoto]
  );
  const openAccountMenu = useCallback(() => {
    stopScrollTracking();
    expand();
    setTab('profile');
    setAccountMenuOpen(true);
  }, [stopScrollTracking, expand]);

  useEffect(() => {
    setFilterSheetOpen(false);
  }, [tab, browseStep, section, subject?._id, isDashboard]);

  useEffect(() => {
    if (tutorialActive && isDashboard && online) {
      dashboardScrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, [tutorialActive, isDashboard, online]);

  useEffect(() => {
    if (!tutorialBridge) return;
    const targets: Record<TutorialTarget, React.RefObject<View | null>> = {
      context: contextChipsRef,
      search: searchBarRef,
      browse: browseCardRef,
      tools: toolsCardRef,
      appearance: headerUtilityRef,
      settings: settingsTabRef
    };
    const bridge: TutorialBridge = {
      onLayoutChange: listener => {
        tutorialLayoutListener.current = listener;
        return () => {
          if (tutorialLayoutListener.current === listener) tutorialLayoutListener.current = null;
        };
      },
      prepare: () => {
        stopScrollTracking();
        expand(true);
        if (online) {
          setTab('home');
          setBrowse(createInitialBrowseState(prefs.year));
          clearBrowseSearch();
          dashboardScrollRef.current?.scrollTo({ y: 0, animated: false });
        }
        return availableTutorialTargets(online);
      },
      measure: async (target, signal) => {
        const usesDashboard = target !== 'settings';
        const scrollTarget = target === 'context' || target === 'search' || target === 'browse' || target === 'tools';
        const deadline = Date.now() + 2200;
        let previous: TutorialRect | null = null;
        let lastScroll: number | null = null;
        while (!signal.aborted && Date.now() < deadline) {
          await nextTutorialFrame(signal);
          if (usesDashboard && !dashboardShowing.current) continue;
          const rect = await measureTutorialView(targets[target].current, signal);
          if (!rect) { previous = null; continue; }
          if (scrollTarget) {
            const [frame, content] = await Promise.all([
              measureTutorialView(dashboardFrameRef.current, signal),
              measureTutorialView(dashboardContentRef.current, signal)
            ]);
            if (!frame || !content || signal.aborted) continue;
            const viewport = { ...frame, height: Math.max(1, frame.height - dockClearance) };
            const scrollY = tutorialScrollY(rect, viewport, content);
            if (scrollY !== null && (lastScroll === null || Math.abs(lastScroll - scrollY) > 1)) {
              lastScroll = scrollY;
              stopScrollTracking();
              dashboardScrollRef.current?.scrollTo({ y: scrollY, animated: false });
              previous = null;
              continue;
            }
            const visible = relativeTutorialRect(rect, viewport);
            if (!visible) { previous = null; continue; }
            const clipped = { ...visible, x: visible.x + viewport.x, y: visible.y + viewport.y };
            if (sameTutorialRect(previous, clipped)) return clipped;
            previous = clipped;
            continue;
          }
          if (sameTutorialRect(previous, rect)) return rect;
          previous = rect;
        }
        return null;
      }
    };
    tutorialBridge.current = bridge;
    return () => {
      if (tutorialBridge.current === bridge) tutorialBridge.current = null;
    };
  }, [tutorialBridge, online, prefs.year, expand, stopScrollTracking, clearBrowseSearch, dockClearance]);

  const handleTabSelect = useCallback(
    (nextKey: string) => {
      const next = nextKey as TabKey;
      stopScrollTracking();
      expand();
      if (next === 'profile' && !owner) {
        setTab('profile');
        if (online) onSignIn();
        return;
      }
      if (next === 'search' && online) {
        const now = Date.now();
        const isDoubleTap = now - lastBrowseTapRef.current < 420;
        lastBrowseTapRef.current = now;
        if (isDoubleTap) {
          if (tab !== 'search') {
            setTab('search');
            setBrowse(enterBrowseSection('notes', prefs.year));
            setNotesStyle('all');
            setHighlightFilter('all');
            clearBrowseSearch();
          }
          setTimeout(() => {
            browseSearchInputRef.current?.focus();
          }, 90);
          return;
        }
      }
      if (next === 'home' && tab === 'home' && !section && !subject && !search) return;
      if (
        next === 'search' &&
        tab === 'search' &&
        section === 'notes' &&
        browseStep === 'sources' &&
        !selectedSource &&
        !subject &&
        !search
      ) {
        return;
      }
      if (next === tab && (next === 'downloads' || next === 'profile')) return;

      setTab(next);
      if (next === 'home') {
        setBrowse(createInitialBrowseState(prefs.year));
        setNotesStyle('all');
        setHighlightFilter('all');
        clearBrowseSearch();
      } else if (next === 'search') {
        setBrowse(enterBrowseSection('notes', prefs.year));
        setNotesStyle('all');
        setHighlightFilter('all');
        clearBrowseSearch();
      } else if (next === 'downloads') {
        void refresh().catch(() => setNotice('Could not refresh Library.'));
      }
    },
    [online, expand, refresh, prefs.year, clearBrowseSearch, tab, section, browseStep, selectedSource, subject, search, stopScrollTracking, owner, onSignIn]
  );

  const markSaving = useCallback((id: string, active: boolean) => {
    setSavingIds((prev) => {
      const has = prev.has(id);
      if (active === has) return prev;
      const next = new Set(prev);
      if (active) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const run = useCallback(async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setNotice('');
    try {
      await action();
    } catch (error) {
      if (alive.current) {
        setNotice(
          error instanceof ApiError || error instanceof LibraryError
            ? error.message
            : 'Something went wrong. Please try again.'
        );
      }
    } finally {
      if (alive.current) setBusy(false);
    }
  }, [busy]);

  const cancelActiveTransfer = useCallback(() => {
    pyqTransfer.current?.abort();
    batchDownloadSignal.current?.abort();
    void downloads().then((manager) => manager.cancel(readerOwner)).catch(() => {});
    transferProgress.finish();
  }, [readerOwner]);

  const open = useCallback((input: Material) => {
    if (busy) return;
    if (!owner && !isGuestFreeMaterial(input)) {
      onSignIn(input.type === 'pyq' ? GUEST_REASON_PYQ : GUEST_REASON_NOTES);
      return;
    }
    setOpeningMaterial(input);
    setPyqTransferFraction(0);
    if (openingDelayTimer.current) clearTimeout(openingDelayTimer.current);
    openingDelayTimer.current = setTimeout(() => {
      openingDelayTimer.current = null;
      if (alive.current) setOpeningPdf(true);
    }, 140);
    void run(async () => {
      const material = readableMaterial(input);
      if (!owner && material.type === 'pyq') {
        if (!online) throw new LibraryError('Connect to preview this question paper.');
        collapse();
        setReader({ material, path: null });
        return;
      }
      const path = await (await downloads()).readable(readerOwner, material, online, (value) => {
        if (alive.current) setPyqTransferFraction(value);
      });
      if (alive.current) {
        collapse();
        setReader({ material, path });
      }
    }).finally(() => {
      if (openingDelayTimer.current) {
        clearTimeout(openingDelayTimer.current);
        openingDelayTimer.current = null;
      }
      if (alive.current) {
        setOpeningPdf(false);
        setOpeningMaterial(null);
      }
    });
  }, [busy, owner, readerOwner, onSignIn, run, online, collapse]);

  const transferPyq = useCallback((input: Material, action: PyqAction) => {
    if (pyqTransfer.current) return;
    if (!owner && !isGuestFreeMaterial(input)) {
      onSignIn(GUEST_REASON_PYQ);
      return;
    }
    const controller = new AbortController();
    pyqTransfer.current = controller;
    setPyqTransferBusy(true);
    setPyqTransferFraction(0);
    markSaving(input._id, true);
    const label = action === 'share' ? `Preparing ${formatSimpleMaterialTitle(input)}` : formatSimpleMaterialTitle(input);
    transferProgress.start(
      { id: `pyq:${input._id}`, label, cancellable: true, fraction: 0 },
      cancelActiveTransfer
    );
    void exportPyq(input, action, controller.signal, (value) => {
      transferProgress.update(value);
      if (alive.current && !owner) setPyqTransferFraction(value);
    })
      .then((result) => {
        if (result === 'downloads' && alive.current) {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          setNotice('PDF saved in Downloads → AKTU Notes.');
        }
      })
      .catch((error) => {
        if (alive.current && !controller.signal.aborted) {
          setNotice(
            error instanceof ApiError || error instanceof LibraryError
              ? error.message
              : 'Could not export PYQ. Please try again.'
          );
        }
      })
      .finally(() => {
        if (pyqTransfer.current === controller) pyqTransfer.current = null;
        transferProgress.finish(`pyq:${input._id}`);
        if (alive.current) {
          setPyqTransferBusy(false);
          markSaving(input._id, false);
        }
      });
  }, [owner, onSignIn, markSaving, cancelActiveTransfer]);

  const downloadMaterial = useCallback((input: Material) => {
    if (input.type === 'pyq') {
      transferPyq(input, 'download');
      return;
    }
    if (!owner) {
      onSignIn(GUEST_REASON_OFFLINE);
      return;
    }
    if (savingIds.has(input._id)) return;
    markSaving(input._id, true);
    const transferId = `dl:${input._id}`;
    transferProgress.start(
      { id: transferId, label: formatSimpleMaterialTitle(input), cancellable: true, fraction: 0 },
      cancelActiveTransfer
    );
    void (async () => {
      try {
        await (await downloads()).save(owner, readableMaterial(input), (value) => {
          transferProgress.update(value);
        });
        await refresh();
        if (alive.current) {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          setNotice('Downloaded. You can read it offline from Library.');
        }
      } catch (error) {
        if (alive.current) {
          setNotice(
            error instanceof ApiError || error instanceof LibraryError
              ? error.message
              : 'Download failed. Please try again.'
          );
        }
      } finally {
        transferProgress.finish(transferId);
        if (alive.current) markSaving(input._id, false);
      }
    })();
  }, [owner, onSignIn, savingIds, markSaving, cancelActiveTransfer, refresh, transferPyq]);

  const shareMaterial = useCallback((input: Material) => transferPyq(input, 'share'), [transferPyq]);

  const setMaterialSaved = useCallback((input: Material, saved: boolean) => {
    if (!owner) {
      onSignIn(input.type === 'pyq' ? GUEST_REASON_PYQ : GUEST_REASON_NOTES);
      return;
    }
    void Haptics.selectionAsync().catch(() => {});
    void run(async () => {
      await (await libraryStore()).setSaved(owner, readableMaterial(input), saved);
      await refresh();
    });
  }, [owner, onSignIn, run, refresh]);

  const remove = useCallback((material: ReadableMaterial) => {
    setConfirmDialog({
      title: 'Remove download?',
      message: 'You can download it again when online.',
      confirmLabel: 'Remove',
      destructive: true,
      onConfirm: () =>
        void run(async () => {
          await (await downloads()).remove(owner, material);
          await refresh();
        })
    });
  }, [owner, run, refresh]);

  function signOut() {
    setConfirmDialog({
      title: 'Sign out?',
      message: 'Your offline PDFs and saved reading data on this phone will be removed.',
      confirmLabel: 'Sign out',
      destructive: true,
      onConfirm: () => void run(onSignOut)
    });
  }

  const closeReader = useCallback((savedPosition: Promise<void>) => {
    setReader(null);
    void savedPosition.catch(() => {}).then(() => {
      if (alive.current) return refresh();
    }).catch(() => {});
  }, [refresh]);

  const storedKeys = useMemo(
    () => new Set(local.map((value) => `${value.material._id}:${value.material.contentHash}`)),
    [local]
  );
  const savedKeys = useMemo(
    () => new Set(savedDocs.map(({ material }) => `${material._id}:${material.contentHash}`)),
    [savedDocs]
  );
  const readingProgressById = useMemo(
    () => buildReadingProgressMap(progressDocs),
    [progressDocs]
  );
  const offlineRecent = useMemo(
    () => (online ? recent : recent.filter((item) => storedKeys.has(`${item.material._id}:${item.material.contentHash}`))),
    [online, recent, storedKeys]
  );
  const handleSelectSubject = useCallback((value: Subject) => {
    if (value.materialCount === 0) {
      setNotice(
        `No ${section === 'pyq' ? 'PYQs' : section === 'handwritten' ? 'handwritten notes' : 'notes'} uploaded for ${value.name} yet.`
      );
      return;
    }
    collapse();
    setBrowse((prev) => selectBrowseSubject(prev, value));
    setNotesStyle('all');
    clearBrowseSearch();
  }, [clearBrowseSearch, collapse, section]);
  const totalSavedBytes = useMemo(
    () => local.reduce((sum, item) => sum + item.material.size, 0),
    [local]
  );
  const educatorCards = useMemo(
    () =>
      sectionHasEducator(section) || (browseStep === 'sources' && !section)
        ? mergeEducatorSources(
            section || 'notes',
            sourcesBySection[`${section || 'notes'}:${activeEducatorYear ?? 'all'}`] || [],
            activeEducatorYearKey
          )
        : [],
    [section, browseStep, sourcesBySection, activeEducatorYear, activeEducatorYearKey]
  );
  const subjectEducatorCards = useMemo(() => {
    if (browseStep !== 'subject-sources' || !subject) return [];
    const targetType = section === 'handwritten' ? 'handwritten' : 'notes,handwritten';
    const raw = subjectSourcesByKey[`${subject._id}:${targetType}`] || [];
    return mergeEducatorSources(section || 'notes', raw);
  }, [browseStep, subject, section, subjectSourcesByKey]);
  const selectedEducatorInfo = useMemo(
    () =>
      mergeEducatorSources(
        section || 'notes',
        sourcesBySection[`${section || 'notes'}:all`] || []
      ).find((item) => item.source === selectedSource) || null,
    [section, sourcesBySection, selectedSource]
  );

  const libraryRecords = libTab === 'saved' ? savedDocs : local;
  const isFlowSelectionView =
    isBrowseTab && (browseStep === 'sources' || browseStep === 'years' || browseStep === 'subject-sources');
  const hideFlatListItems = isDashboard || isFlowSelectionView || (isBrowseTab && !online);
  const pageBounds = browsePageBounds(page, remote.total);
  const shouldAppendZeroSubjects =
    isBrowseTab &&
    browseStep === 'subjects' &&
    !syllabusView &&
    !search.trim() &&
    remote.scope === scope &&
    !loading &&
    page === 1 &&
    !pageBounds.canGoForward;
  const displaySubjects = useMemo(
    () =>
      shouldAppendZeroSubjects
        ? appendZeroCountSubjects(remote.items as Subject[], {
            year: browseYear && browseYear !== 'all' ? Number(browseYear) : undefined,
            semester: semester ?? undefined,
            branch: browse.branch,
            includeSharedSemesters: section === 'pyq'
          })
        : (remote.items as Subject[]),
    [shouldAppendZeroSubjects, remote.items, browseYear, semester, browse.branch, section]
  );
  const records: (Subject | Material | LocalDocument)[] =
    tab === 'downloads'
      ? libraryRecords
      : browseStep === 'subjects' && !syllabusView
        ? remote.scope === scope
          ? displaySubjects
          : []
        : browseStep === 'materials' || syllabusView
          ? remote.scope === scope
            ? sortMaterialsByMode(remote.items as Material[], materialSort)
            : []
          : [];
  const missingSyllabusYears = syllabusView && !search && !loading && remote.scope === scope &&
    remote.items.length > 0 && remote.items.length >= remote.total
    ? [1, 2, 3, 4].filter(year => !remote.items.some(item => syllabusYearForSemester(item.semester) === year))
    : [];
  const subjectMaterials = useMemo(
    () =>
      materialsView && !syllabusView && !!subject && remote.scope === scope
        ? (remote.items as Material[])
        : [],
    [materialsView, syllabusView, subject, remote.scope, scope, remote.items]
  );
  const subjectSyllabusEntry = useMemo(
    () =>
      subject
        ? findSyllabusSubject(subject.code, subject.semester) || findSyllabusSubject(subject.code)
        : undefined,
    [subject]
  );
  const subjectSyllabusUnits = subjectSyllabusEntry?.units;
  const hasSubjectSyllabus = Boolean(
    subjectSyllabusUnits && Object.keys(subjectSyllabusUnits).length > 0
  );
  const pendingSubjectDownloads = useMemo(
    () =>
      subjectMaterials.filter(
        (item) => item.type === 'pyq' || !storedKeys.has(`${item._id}:${item.contentHash}`)
      ),
    [subjectMaterials, storedKeys]
  );
  const downloadAllSubjectNotes = useCallback(() => {
    if (batchDownloadSignal.current || !subject || subjectMaterials.length === 0) return;
    if (!online) {
      setNotice('You are offline. Connect to download files.');
      return;
    }
    const needsAccount = pendingSubjectDownloads.some(
      (item) => item.type !== 'pyq' || !isGuestFreeMaterial(item)
    );
    if (!owner && needsAccount) {
      onSignIn(section === 'pyq' ? GUEST_REASON_PYQ : GUEST_REASON_OFFLINE);
      return;
    }
    if (pendingSubjectDownloads.length === 0) {
      setNotice('All files in this subject are already downloaded.');
      return;
    }
    const controller = new AbortController();
    batchDownloadSignal.current = controller;
    const batchId = `batch:${subject._id}`;
    const subjectLabel = subject.shortName || subject.name;
    transferProgress.start(
      {
        id: batchId,
        label: `Downloading ${subjectLabel}`,
        batchCurrent: 1,
        batchTotal: pendingSubjectDownloads.length,
        cancellable: true,
        fraction: 0
      },
      cancelActiveTransfer
    );
    void (async () => {
      try {
        let allItems = subjectMaterials;
        if (browsePageBounds(remote.loadedThrough, remote.total).canGoForward) {
          let nextPage = remote.loadedThrough + 1;
          const totalPages = browsePageBounds(1, remote.total).lastPage;
          const fetched: Material[] = [];
          while (nextPage <= totalPages) {
            if (controller.signal.aborted) throw new LibraryError('Download cancelled.');
            const more = await loadBrowseCatalogue(buildBrowseParams(nextPage, true), {
              materials: (query) => fetchMaterials(query, controller.signal),
              subjects: (query) => fetchSubjects(query, controller.signal)
            });
            fetched.push(...(more.items as Material[]));
            nextPage += 1;
          }
          allItems = mergeUniqueMaterials(allItems, fetched);
        }

        const queue = allItems.filter(
          (item) => item.type === 'pyq' || !storedKeys.has(`${item._id}:${item.contentHash}`)
        );
        if (queue.length === 0) {
          if (alive.current) setNotice('All files in this subject are already downloaded.');
          return;
        }
        if (!owner && queue.some((item) => item.type !== 'pyq' || !isGuestFreeMaterial(item))) {
          onSignIn(section === 'pyq' ? GUEST_REASON_PYQ : GUEST_REASON_OFFLINE);
          return;
        }

        const manager = await downloads();
        let savedNotes = 0;
        let savedPyqs = 0;
        for (let i = 0; i < queue.length; i += 1) {
          if (controller.signal.aborted) throw new LibraryError('Download cancelled.');
          const item = queue[i];
          if (alive.current) markSaving(item._id, true);
          const updateBatchFraction = (itemFraction: number) => {
            transferProgress.update(
              (i + Math.max(0, Math.min(1, itemFraction))) / queue.length,
              { batchCurrent: i + 1, batchTotal: queue.length }
            );
          };
          try {
            if (item.type === 'pyq') {
              await exportPyq(item, 'download', controller.signal, updateBatchFraction);
              savedPyqs += 1;
            } else {
              await manager.save(owner, readableMaterial(item), updateBatchFraction);
              savedNotes += 1;
            }
            updateBatchFraction(1);
          } finally {
            if (alive.current) markSaving(item._id, false);
          }
        }
        if (savedNotes > 0) await refresh();
        if (alive.current) {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          const totalDone = savedNotes + savedPyqs;
          setNotice(
            savedPyqs > 0 && savedNotes === 0
              ? `Saved ${totalDone} ${totalDone === 1 ? 'PYQ' : 'PYQs'} in Downloads → AKTU Notes.`
              : `Downloaded ${totalDone} ${totalDone === 1 ? 'file' : 'files'} for offline reading.`
          );
        }
      } catch (error) {
        if (alive.current && !controller.signal.aborted) {
          setNotice(
            error instanceof ApiError || error instanceof LibraryError
              ? error.message
              : 'Batch download failed. Please try again.'
          );
        }
      } finally {
        if (batchDownloadSignal.current === controller) batchDownloadSignal.current = null;
        transferProgress.finish(batchId);
      }
    })();
  }, [
    subject,
    subjectMaterials,
    pendingSubjectDownloads,
    online,
    owner,
    section,
    onSignIn,
    cancelActiveTransfer,
    markSaving,
    remote.loadedThrough,
    remote.total,
    buildBrowseParams,
    storedKeys,
    refresh
  ]);
  const showMaterialStyleFilter = materialsView && (!section || section === 'notes');
  const highlightCounts = useMemo(
    () => ({
      oneShot: filterNotesByStyle(highlightNotes, 'one-shot').length,
      handwritten: filterNotesByStyle(highlightNotes, 'handwritten').length
    }),
    [highlightNotes]
  );
  const visibleHighlightNotes = useMemo(
    () => filterNotesByStyle(highlightNotes, highlightFilter),
    [highlightNotes, highlightFilter]
  );
  const isFetchingScope =
    isBrowseTab &&
    !isDashboard &&
    online &&
    (isFlowSelectionView
      ? browseStep === 'subject-sources'
        ? subjectSourcesLoading
        : sourcesLoading
      : loading || remote.scope !== scope);

  const handlePullRefresh = useCallback(() => {
    if (tab === 'downloads') {
      setPullRefreshing(true);
      void refresh()
        .catch(() => {
          if (alive.current) setNotice('Could not refresh Library. Please try again.');
        })
        .finally(() => {
          if (alive.current) setPullRefreshing(false);
        });
      return;
    }
    if (!online) {
      setNotice('You are offline. Connect to refresh.');
      return;
    }
    setPullRefreshing(true);
    catalogueCache.current.clear();
    sourceCache.current.clear();
    setSubjectSourcesByKey({});
    highlightCache.current = null;
    labCache.current = null;
    setRevision((value) => value + 1);
    void onCheckForUpdates?.(false);
    void refresh().catch(() => {});
  }, [tab, online, refresh, onCheckForUpdates]);

  useEffect(() => {
    if (!pullRefreshing || tab === 'downloads') return;
    if (!online || tab === 'profile') {
      setPullRefreshing(false);
      return;
    }
    if (isDashboard) {
      if (lastDashboardRevision.current === revision && !relevantLoading) {
        setPullRefreshing(false);
      }
      return;
    }
    const stillLoading = isFlowSelectionView
      ? browseStep === 'subject-sources'
        ? subjectSourcesLoading
        : sourcesLoading
      : loading;
    if (lastHandledRevision.current === revision && !stillLoading) {
      setPullRefreshing(false);
    }
  }, [
    pullRefreshing,
    tab,
    online,
    isDashboard,
    relevantLoading,
    isFlowSelectionView,
    browseStep,
    subjectSourcesLoading,
    sourcesLoading,
    loading,
    revision
  ]);
  const firstName = owner
    ? prefs.displayName.trim().split(' ')[0] || accountName.trim().split(' ')[0] || 'Student'
    : prefs.displayName.trim().split(' ')[0] || 'Guest';
  const profileSems = prefs.year ? yearSemesters(prefs.year) : [1, 2, 3, 4, 5, 6, 7, 8];

  const educatorOptions: DropdownOption[] = useMemo(() => {
    const baseSection = section || 'notes';
    const rawSources = sourcesBySection[`${baseSection}:${activeEducatorYear ?? 'all'}`] || [];
    const merged = mergeEducatorSources(baseSection, rawSources, activeEducatorYearKey);
    const allKnown = new Map<string, string>();
    for (const item of merged) {
      allKnown.set(item.source, `${item.materialCount} ${item.materialCount === 1 ? 'file' : 'files'}`);
    }
    return [
      { value: '', label: 'All educators', subtitle: 'Search across all uploaded sources' },
      ...Array.from(allKnown.entries()).map(([src, sub]) => ({ value: src, label: src, subtitle: sub }))
    ];
  }, [section, sourcesBySection, activeEducatorYear, activeEducatorYearKey]);

  const typeOptions: DropdownOption[] = useMemo(
    () => [
      { value: '', label: 'All types' },
      { value: 'notes', label: 'Notes' },
      { value: 'handwritten', label: 'Handwritten' },
      { value: 'pyq', label: 'AKTU PYQs' },
      { value: 'syllabus', label: 'Syllabus' }
    ],
    []
  );

  const profileTypeOptions: DropdownOption[] = useMemo(
    () =>
      typeOptions.map((opt) =>
        opt.value === '' ? { ...opt, value: 'all', label: 'All study materials' } : opt
      ),
    [typeOptions]
  );

  const profileEducatorOptions: DropdownOption[] = useMemo(() => {
    const merged = mergeEducatorSources('notes', sourcesBySection['notes:all'] || []);
    return [
      { value: '', label: 'All educators', subtitle: 'Show notes from every educator' },
      ...merged.map((item) => ({
        value: item.source,
        label: item.source,
        subtitle: item.materialCount > 0 ? `${item.materialCount} ${item.materialCount === 1 ? 'file' : 'files'}` : undefined
      }))
    ];
  }, [sourcesBySection]);

  const profileSemesterOptions: DropdownOption[] = useMemo(
    () => [
      { value: '', label: 'All semesters in year' },
      ...profileSems.map((value) => ({ value: String(value), label: `Semester ${value}` }))
    ],
    [profileSems]
  );

  const homeYearPickerOptions: ContextPickerOption<AcademicYear | ''>[] = useMemo(
    () => [
      ...(['1', '2', '3', '4'] as const).map((yr) => ({
        value: yr,
        label: YEAR_LABELS[yr],
        subtitle: YEAR_SEMESTER_RANGE[yr]
      })),
      { value: '', label: 'All Years', subtitle: 'Show materials across all years' }
    ],
    []
  );

  const homeSemesterPickerOptions: ContextPickerOption<string>[] = useMemo(
    () => [
      {
        value: '',
        label: 'All semesters',
        subtitle: prefs.year ? YEAR_SEMESTER_RANGE[prefs.year] : 'Semesters 1–8'
      },
      ...profileSems.map((value) => ({ value: String(value), label: `Semester ${value}` }))
    ],
    [prefs.year, profileSems]
  );

  const homeBranchPickerOptions: ContextPickerOption<string>[] = useMemo(
    () => BRANCH_OPTIONS.map((item) => ({ value: item.value, label: item.label })),
    []
  );

  const availableElectives = useMemo(
    () => getElectiveSubjects(prefs.year, prefs.semester),
    [prefs.year, prefs.semester]
  );

  const toggleElective = useCallback((code: string) => {
    const normalized = code.trim().toUpperCase();
    setElectives((prev) => {
      const next = prev.includes(normalized)
        ? prev.filter((item) => item !== normalized)
        : [...prev, normalized];
      void saveElectives(next);
      return next;
    });
  }, []);

  const pruneElectivesForYear = useCallback((yr: string) => {
    if (!yr) return;
    const validCodes = new Set(getElectiveSubjects(yr, null).map((e) => e.code.toUpperCase()));
    setElectives((prev) => {
      const pruned = prev.filter((code) => validCodes.has(code.toUpperCase()));
      if (pruned.length !== prev.length) {
        void saveElectives(pruned);
        return pruned;
      }
      return prev;
    });
  }, []);

  const profileSummary = useMemo(() => {
    const parts: string[] = [];
    if (prefs.year) parts.push(YEAR_LABELS[prefs.year]);
    if (prefs.semester) parts.push(`Sem ${prefs.semester}`);
    if (prefs.branch && prefs.branch !== 'ALL') parts.push(prefs.branch);
    if (prefs.preferredSource) parts.push(prefs.preferredSource);
    if (electives.length > 0) parts.push(electives.slice(0, 2).join(', ') + (electives.length > 2 ? ` +${electives.length - 2}` : ''));
    return parts.length ? parts.join(' · ') : 'All B.Tech materials';
  }, [prefs.year, prefs.semester, prefs.branch, prefs.preferredSource, electives]);

  const openSection = (nextSection: MaterialSection) => {
    collapse();
    setBrowse(enterBrowseSection(nextSection, prefs.year));
    setNotesStyle('all');
    setMaterialSort('default');
    setHighlightFilter('all');
    clearBrowseSearch();
  };

  if (showResults) {
    return (
      <ResultsScreen
        theme={prefs.theme}
        online={online}
        onClose={() => setShowResults(false)}
      />
    );
  }

  if (showSubjectSyllabus) {
    return (
      <ResourceWebViewScreen
        theme={prefs.theme}
        title={subject ? `${subject.name} — Syllabus` : 'AKTU Official Syllabus'}
        url={OFFICIAL_SYLLABUS_URL}
        note="Official AKTU syllabus page"
        onClose={() => setShowSubjectSyllabus(false)}
      />
    );
  }

  if (showCalculator) {
    return (
      <CalculatorScreen
        theme={prefs.theme}
        onClose={() => setShowCalculator(false)}
      />
    );
  }

  if (showResources) {
    return (
      <ResourcesScreen
        theme={prefs.theme}
        onClose={() => setShowResources(false)}
        onOpenCalculator={() => setShowCalculator(true)}
        onOpenResult={() => setShowResults(true)}
        onOpenNotes={() => {
          setShowResources(false);
          if (!online) {
            setTab('downloads');
            setNotice('You are offline. Connect to browse Notes.');
            return;
          }
          setTab('home');
          openSection('notes');
        }}
        onOpenPyq={() => {
          setShowResources(false);
          if (!online) {
            setTab('downloads');
            setNotice('You are offline. Connect to browse PYQ Papers.');
            return;
          }
          setTab('home');
          openSection('pyq');
        }}
      />
    );
  }

  const defaultBrowseYear = section ? prefs.year || 'all' : 'all';
  const hasActiveFilters = Boolean(
    universalQuery.trim() ||
      search ||
      browse.branch ||
      semester !== null ||
      (browseYear && browseYear !== defaultBrowseYear) ||
      (!section && selectedSource) ||
      (showMaterialStyleFilter && notesStyle !== 'all')
  );

  const clearAllFilters = () => {
    clearBrowseSearch();
    setNotesStyle('all');
    setMaterialSort('default');
    setBrowse((prev) => ({
      ...prev,
      browseYear: defaultBrowseYear,
      branch: undefined,
      semester: null,
      selectedSource: sectionHasEducator(section) ? prev.selectedSource : null
    }));
  };

  const openRelevantInBrowse = () => {
    collapse();
    const targetType: MaterialSection =
      prefs.preferredType !== 'all' ? prefs.preferredType : 'notes';
    setTab('search');
    setBrowse({
      section: targetType,
      branch: prefs.branch && prefs.branch !== 'ALL' ? prefs.branch : undefined,
      step: 'subjects',
      selectedSource: sectionHasEducator(targetType) && prefs.preferredSource ? prefs.preferredSource : null,
      browseYear: prefs.year || 'all',
      enteredViaYearList: false,
      fromDashboardHit: false,
      semester: prefs.semester,
      subject: null
    });
    clearBrowseSearch();
  };

  const openYearList = () => {
    collapse();
    setBrowse((prev) => ({
      ...prev,
      step: 'years',
      enteredViaYearList: true,
      semester: null
    }));
    setNotesStyle('all');
    setPage(1);
  };

  const stepBack = () => {
    const previous = stepBackBrowseFlow(browse);
    if (previous) {
      setBrowse(previous);
      setNotesStyle('all');
      clearBrowseSearch();
      return;
    }
    if (tab === 'search' && browse.section === 'syllabus') {
      setBrowse(enterBrowseSection('notes', prefs.year));
      setNotesStyle('all');
      setHighlightFilter('all');
      clearBrowseSearch();
      return;
    }
    if (tab === 'home' || browse.section === 'syllabus') {
      setBrowse(createInitialBrowseState(prefs.year));
      setNotesStyle('all');
      clearBrowseSearch();
    } else {
      handleTabSelect('home');
    }
  };

  const breadcrumbText = (() => {
    const parts: string[] = [];
    if (section) parts.push(SECTION_META[section].title);
    else if (tab === 'search') parts.push('Browse');
    if (selectedSource) parts.push(selectedSource);
    else if (sectionHasEducator(section) && (browseStep === 'subjects' || browseStep === 'materials')) {
      parts.push('All Educators');
    }
    if (browseYear && browseYear !== 'all') parts.push(YEAR_LABELS[browseYear]);
    if (subject) {
      const subjectShort = formatSubjectShortName(subject, subject.semester);
      parts.push(`${subjectShort || subject.name} (${subject.code})`);
    }
    return parts.join(' › ');
  })();

  const renderMaterialRow = (item: Material, keyPrefix: string, compact = false, onOpen = open) => (
    <MaterialCard
      key={`${keyPrefix}-${item._id}`}
      compact={compact}
      material={item}
      subjectName={item.subjectName || subject?.name}
      subjectCode={item.subjectCode || subject?.code}
      subjectShortName={subject?.shortName}
      inSubjectView={false}
      localDoc={null}
      stored={storedKeys.has(`${item._id}:${item.contentHash}`)}
      saved={savedKeys.has(`${item._id}:${item.contentHash}`)}
      saving={savingIds.has(item._id)}
      readingProgress={readingProgressById.get(item._id)}
      owner={owner}
      online={online}
      busy={busy}
      showRemove={false}
      showBookmarkStats={false}
      palette={palette}
      onOpen={onOpen}
      onDownload={downloadMaterial}
      onShare={shareMaterial}
      onSetSaved={setMaterialSaved}
      onRemove={remove}
      onInspect={setInspectedMaterial}
    />
  );

  const renderUniversalSearchBar = (context: 'dashboard' | 'browse') => {
    const trimmed = universalQuery.trim();
    const parsedSearch = parseSectionSearchQuery(trimmed, context === 'dashboard' ? null : section);
    const showHits = universalDropdownOpen && trimmed.length > 0;
    const goGlobalBrowse = () => {
      if (!trimmed) return;
      collapse();
      setUniversalDropdownOpen(false);
      setTab('search');
      const targetSection = parsedSearch.targetSection;
      if (targetSection === 'syllabus') {
        setBrowse(enterBrowseSection('syllabus', ''));
        setSearch(parsedSearch.query);
        setPage(1);
        return;
      }
      const subjectHits = universalHits.filter((hit): hit is Extract<HomeSearchHit, { kind: 'subject' }> => hit.kind === 'subject');
      if (targetSection === 'pyq' && subjectHits.length === 1) {
        setBrowse({
          section: 'pyq',
          step: 'materials',
          selectedSource: null,
          browseYear: 'all',
          enteredViaYearList: false,
          fromDashboardHit: context === 'dashboard',
          semester: null,
          subject: subjectHits[0].item
        });
        setNotesStyle('all');
        setSearch('');
        setPage(1);
        return;
      }
      setBrowse({
        ...createGlobalSearchBrowseState(),
        section: targetSection,
        selectedSource: sectionHasEducator(targetSection) ? selectedSource : null
      });
      setNotesStyle('all');
      setSearch(parsedSearch.query || trimmed);
      setPage(1);
      setRevision((v) => v + 1);
    };
    const hitsBody = universalSearching ? (
      <LoadingIndicator color={palette.accent} style={{ paddingVertical: 12 }} />
    ) : universalHits.length === 0 ? (
      <View style={[s.emptyDashed, { backgroundColor: palette.card, borderColor: palette.line }]}>
        <Text style={[s.cardTitle, { color: palette.text }]}>No matches for “{trimmed}”</Text>
        <Text style={[s.muted, { color: palette.muted }]}>
          Try a subject code, “one shot”, “handwritten”, or browse by category below.
        </Text>
      </View>
    ) : (
      universalHits.map((hit) => {
        if (hit.kind === 'subject') {
          const shortName = formatSubjectShortName(hit.item, hit.item.semester);
          const targetSection = parsedSearch.targetSection;
          return (
          <Pressable
            key={`subj-${hit.item._id}`}
            accessibilityRole="button"
            onPress={() => {
              collapse();
              setTab('search');
              setBrowse({
                section: targetSection,
                step: 'materials',
                selectedSource: sectionHasEducator(targetSection) ? selectedSource : null,
                browseYear: prefs.year || null,
                enteredViaYearList: false,
                fromDashboardHit: context === 'dashboard',
                semester: null,
                subject: hit.item
              });
              setNotesStyle('all');
              clearBrowseSearch();
            }}
            style={[s.hitRow, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}
          >
            <View style={[s.thumbBadge, { backgroundColor: palette.cardAlt, borderColor: palette.line }]}>
              <Text style={[s.thumbText, { color: palette.muted }]}>
                {targetSection === 'pyq' ? 'PYQ' : 'SUBJ'}
              </Text>
            </View>
            <View style={s.grow}>
              <Text style={[s.hitTitle, { color: palette.text }]}>{hit.item.name}</Text>
              <Text style={[s.hitMeta, { color: palette.muted }]}>
                {hit.item.code} · Sem {hit.item.semester}
                {typeof hit.item.materialCount === 'number'
                  ? ` · ${formatSubjectCountLabel(hit.item.materialCount, targetSection === 'pyq')}`
                  : ''}
              </Text>
            </View>
            {shortName && (
              <View style={[s.shortBadge, { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }]}>
                <Text style={[s.shortBadgeText, { color: palette.accentStrong }]}>{shortName}</Text>
              </View>
            )}
            <ChevronRightIcon color={palette.faint} size={16} />
          </Pressable>
          );
        }
        return renderMaterialRow(hit.item, 'search', true, (item) => {
          setUniversalDropdownOpen(false);
          open(item);
        });
      })
    );

    return (
      <>
        <View
          ref={context === 'dashboard' ? searchBarRef : undefined}
          collapsable={false}
          style={[s.homeSearchBox, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}
        >
          <SearchIcon color={palette.faint} size={17} />
          <TextInput
            ref={context === 'browse' ? browseSearchInputRef : undefined}
            accessibilityLabel="Search subjects, notes, one-shot, handwritten, and PYQs"
            placeholder="Search subjects, notes, one-shot, PYQs…"
            placeholderTextColor={palette.faint}
            value={universalQuery}
            onChangeText={(value) => {
              setUniversalQuery(value);
              setUniversalDropdownOpen(value.trim().length > 0);
            }}
            style={[s.homeSearchInput, { color: palette.text }]}
            editable={!busy}
            returnKeyType="search"
            onSubmitEditing={goGlobalBrowse}
          />
          {universalQuery.length > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              onPress={() => {
                setUniversalQuery('');
                setUniversalDropdownOpen(false);
                if (context === 'browse' && search) {
                  setSearch('');
                  setPage(1);
                }
              }}
              style={s.clearBtn}
            >
              <CloseIcon color={palette.muted} size={15} />
            </Pressable>
          )}
        </View>

        {showHits && (() => {
          const hitsList = (
            <View style={s.searchHitsWrap}>
              {hitsBody}
              {!universalSearching && (
                <Action
                  label={context === 'browse' ? 'Show all matching subjects →' : 'Filter by educator in Browse →'}
                  secondary
                  theme={prefs.theme}
                  onPress={goGlobalBrowse}
                />
              )}
            </View>
          );
          return context === 'browse' ? (
            <ScrollView
              showsVerticalScrollIndicator={false}
              style={s.browseHitsScroll}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
            >
              {hitsList}
            </ScrollView>
          ) : (
            hitsList
          );
        })()}
      </>
    );
  };

  const renderContinueReadingSection = (items: LocalDocument[]) => {
    const visible = items.filter((item) => item.lastRead > 0).slice(0, 5);
    if (visible.length === 0) return null;
    const isMulti = visible.length > 1;
    const cardWidth = isMulti
      ? Math.max(240, Math.min(320, screenWidth - 56))
      : Math.max(240, screenWidth - 40);
    const snapInterval = cardWidth + 12;
    const clampedIndex = Math.max(0, Math.min(visible.length - 1, resumeIndex));
    return (
      <>
        <View style={s.resumeHeaderRow}>
          <Text style={[s.heading, { color: palette.text, marginTop: 0 }]}>Continue Reading</Text>
          {isMulti && (
            <View style={[s.resumeCountPill, { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }]}>
              <Text style={[s.resumeCountText, { color: palette.muted }]}>
                {clampedIndex + 1} / {visible.length}
              </Text>
            </View>
          )}
        </View>
        <FlatList
          horizontal
          data={visible}
          keyExtractor={(item) => `${item.material._id}:${item.material.contentHash}`}
          scrollEnabled={isMulti}
          showsHorizontalScrollIndicator={false}
          snapToInterval={snapInterval}
          snapToAlignment="start"
          decelerationRate="fast"
          contentContainerStyle={{ paddingRight: isMulti ? 12 : 0 }}
          onMomentumScrollEnd={(e) => {
            const offsetX = e.nativeEvent.contentOffset.x;
            const idx = Math.max(0, Math.min(visible.length - 1, Math.round(offsetX / snapInterval)));
            setResumeIndex(idx);
          }}
          renderItem={({ item, index: idx }) => {
            const pagesLeft = Math.max(0, item.material.pageCount - item.page);
            const pct = Math.max(4, Math.min(100, Math.round((item.page / Math.max(1, item.material.pageCount)) * 100)));
            const cardBg = idx % 2 === 0 ? '#2E2410' : '#0F2E21';
            return (
              <Pressable
                accessibilityRole="button"
                onPress={() => open(item.material)}
                onLongPress={() => setInspectedMaterial(item.material)}
                delayLongPress={320}
                style={[
                  s.resume,
                  {
                    width: cardWidth,
                    marginRight: idx < visible.length - 1 ? 12 : 0,
                    backgroundColor: cardBg,
                    borderColor: palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.14)' : cardBg
                  }
                ]}
              >
                <View style={s.resumeTop}>
                  <Text style={s.resumeTag}>{item.material.type.toUpperCase()}</Text>
                  <View style={s.resumeTopRight}>
                    <View style={s.resumeBadge}>
                      <Text style={s.resumeBadgeText}>
                        {pagesLeft === 0 ? 'Finished' : `${formatPageCount(pagesLeft)} left`}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Dismiss ${formatSimpleMaterialTitle(item.material)} from Continue Reading`}
                      hitSlop={8}
                      onPress={(e) => {
                        e.stopPropagation();
                        dismissRecentCard(item.material);
                        setResumeIndex((prev) => Math.max(0, Math.min(Math.max(0, visible.length - 2), prev)));
                      }}
                      style={({ pressed }) => [s.resumeDismissBtn, pressed && { opacity: 0.65 }]}
                    >
                      <CloseIcon color="rgba(255, 255, 255, 0.85)" size={12} />
                    </Pressable>
                  </View>
                </View>
                <Text numberOfLines={2} style={s.resumeTitle}>
                  {formatSimpleMaterialTitle(item.material)}
                </Text>
                <Text style={s.resumeCopy}>
                  Page {item.page} of {item.material.pageCount} · Continue →
                </Text>
                <View style={s.resumeBarTrack}>
                  <View style={[s.resumeBarFill, { width: `${pct}%` }]} />
                </View>
              </Pressable>
            );
          }}
        />
      </>
    );
  };

  const renderDashboardHeader = () => {
    if (!online) {
      return (
        <View style={s.dashboard}>
          <OfflineStateCard
            palette={palette}
            theme={prefs.theme}
            title="You’re offline"
            body="Connect to Wi-Fi or mobile data to search subjects, browse notes & PYQs, or check live circulars. Your downloaded PDFs and SGPA Calculator work offline."
            onOpenLibrary={() => handleTabSelect('downloads')}
            onOpenCalculator={() => { collapse(); setShowCalculator(true); }}
          />

          {renderContinueReadingSection(offlineRecent)}

          <Text style={[s.heading, { color: palette.text }]}>Available Offline</Text>
          <View style={[s.groupCard, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
            <Pressable
              accessibilityRole="button"
              onPress={() => { collapse(); setShowCalculator(true); }}
              style={({ pressed }) => [s.offlineGroupRow, pressed && { opacity: 0.78 }]}
            >
              <View style={[s.offlineGroupBadge, { backgroundColor: palette.mode === 'dark' ? 'rgba(168, 85, 247, 0.18)' : 'rgba(124, 58, 237, 0.10)' }]}>
                <CalculatorIcon color={palette.mode === 'dark' ? '#C084FC' : '#7C3AED'} size={18} />
              </View>
              <View style={s.grow}>
                <Text style={[s.compactToolTitle, { color: palette.text }]} numberOfLines={1}>
                  SGPA &amp; CGPA Calculator
                </Text>
                <Text style={[s.compactToolSub, { color: palette.muted }]} numberOfLines={1}>
                  Calculate AKTU SGPA &amp; CGPA offline
                </Text>
              </View>
              <ChevronRightIcon color={palette.faint} size={16} />
            </Pressable>

            <View style={[s.offlineInsetDivider, { backgroundColor: palette.lineSoft }]} />

            <Pressable
              accessibilityRole="button"
              onPress={() => openInfo('about')}
              style={({ pressed }) => [s.offlineGroupRow, pressed && { opacity: 0.78 }]}
            >
              <View style={[s.offlineGroupBadge, { backgroundColor: palette.mode === 'dark' ? 'rgba(59, 130, 246, 0.16)' : 'rgba(37, 99, 235, 0.10)' }]}>
                <InfoCircleIcon color={palette.mode === 'dark' ? '#60A5FA' : '#2563EB'} size={18} />
              </View>
              <View style={s.grow}>
                <Text style={[s.compactToolTitle, { color: palette.text }]} numberOfLines={1}>
                  About AKTU Notes
                </Text>
                <Text style={[s.compactToolSub, { color: palette.muted }]} numberOfLines={1}>
                  Creators, contributors, Safety, Play Protect &amp; DMCA
                </Text>
              </View>
              <ChevronRightIcon color={palette.faint} size={16} />
            </Pressable>
          </View>

          <View>
            <Pressable accessibilityRole="button" onPress={() => openInfo('about')}>
              <Text style={[s.credit, { color: palette.muted }]}>
                Made by Ansh Vishwakarma and Aditya Chaubey
              </Text>
            </Pressable>
            <ProjectLinks theme={prefs.theme} />
          </View>
        </View>
      );
    }

    return (
    <View style={s.dashboard}>
      <View style={s.ctxRow}>
        <View ref={contextChipsRef} collapsable={false} style={s.ctxChipsGroup}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Change academic year"
            onPress={() => setContextPicker('year')}
            style={({ pressed }) => [
              s.ctxChip,
              { backgroundColor: palette.card, borderColor: palette.lineSoft },
              pressed && { opacity: 0.78 }
            ]}
          >
            <View style={s.ctxChipInner}>
              <Text numberOfLines={1} style={[s.ctxChipText, { color: palette.text }]}>
                {prefs.year ? YEAR_LABELS[prefs.year] : 'All Years'}
              </Text>
              <ChevronIcon direction="down" color={palette.muted} size={11} />
            </View>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Change semester"
            onPress={() => setContextPicker('semester')}
            style={({ pressed }) => [
              s.ctxChip,
              { backgroundColor: palette.card, borderColor: palette.lineSoft },
              pressed && { opacity: 0.78 }
            ]}
          >
            <View style={s.ctxChipInner}>
              <Text numberOfLines={1} style={[s.ctxChipText, { color: palette.text }]}>
                {prefs.semester
                  ? `Sem ${prefs.semester}`
                  : prefs.year
                    ? YEAR_SEMESTER_RANGE[prefs.year]
                    : 'All sems'}
              </Text>
              <ChevronIcon direction="down" color={palette.muted} size={11} />
            </View>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Change branch"
            onPress={() => setContextPicker('branch')}
            style={({ pressed }) => [
              s.ctxChip,
              { backgroundColor: palette.card, borderColor: palette.lineSoft },
              pressed && { opacity: 0.78 }
            ]}
          >
            <View style={s.ctxChipInner}>
              <Text numberOfLines={1} style={[s.ctxChipText, { color: palette.text }]}>
                {formatBranchLabel(prefs.branch)}
              </Text>
              <ChevronIcon direction="down" color={palette.muted} size={11} />
            </View>
          </Pressable>
        </View>
        {!owner && (
          <Pressable
            accessibilityRole="button"
            onPress={() => onSignIn()}
            style={({ pressed }) => [
              s.ctxChip,
              { flexShrink: 0, backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder },
              pressed && { opacity: 0.78 }
            ]}
          >
            <Text style={[s.ctxChipText, { color: palette.bannerText }]}>Log in</Text>
          </Pressable>
        )}
      </View>

      {renderUniversalSearchBar('dashboard')}

      {devNoticeState.latest && devNoticeState.unreadCount > 0 && !devPillDismissed && (() => {
        const tagTone = devNoticeTagColors(devNoticeState.latest.tag, palette.mode === 'dark');
        return (
          <View
            style={[
              s.devMiniPill,
              {
                backgroundColor: palette.card,
                borderColor: palette.mode === 'dark' ? palette.line : palette.lineSoft
              }
            ]}
          >
            <Pressable
              accessibilityRole="button"
              onPress={() => openDevNoticesRef.current?.()}
              style={({ pressed }) => [
                s.devMiniTap,
                pressed && { opacity: 0.84, transform: [{ scale: 0.985 }] }
              ]}
            >
              <View style={s.devMiniDot} />
              <View style={s.grow}>
                <View style={s.devMiniTitleRow}>
                  <Text numberOfLines={1} style={[s.devMiniTitle, { color: palette.text, flexShrink: 1 }]}>
                    {devNoticeState.latest.title}
                  </Text>
                  <View
                    style={[
                      s.devMiniTagPill,
                      { backgroundColor: tagTone.bg, borderColor: tagTone.border }
                    ]}
                  >
                    <Text style={[s.devMiniTagText, { color: tagTone.text }]}>
                      {devNoticeState.latest.tag.toUpperCase()}
                    </Text>
                  </View>
                </View>
                <Text numberOfLines={1} style={[s.devMiniSub, { color: palette.muted }]}>
                  {devNoticeState.latest.body}
                </Text>
              </View>
              <ChevronRightIcon color={palette.faint} size={15} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss developer notice"
              hitSlop={8}
              onPress={() => setDevPillDismissed(true)}
              style={({ pressed }) => [
                s.devMiniClose,
                { backgroundColor: palette.cardAlt },
                pressed && { opacity: 0.72, transform: [{ scale: 0.9 }] }
              ]}
            >
              <CloseIcon color={palette.faint} size={14} />
            </Pressable>
          </View>
        );
      })()}

      {renderContinueReadingSection(recent)}

      <View ref={browseCardRef} collapsable={false} style={{ gap: 10 }}>
      <View style={s.sectionHeaderRow}>
        <Text style={[s.heading, { color: palette.text, marginTop: 0 }]}>Browse Library</Text>
        <Text style={[s.entryMetaTag, { color: palette.muted }]}>
          {prefs.year ? YEAR_LABELS[prefs.year] : 'All Years'}
        </Text>
      </View>
      <View style={s.entries}>
        {(['notes', 'pyq', 'handwritten', 'syllabus'] as const).map((key) => {
          const meta = SECTION_META[key];
          const accentFg = palette[meta.colorKey];
          const iconBg = palette.mode === 'dark' ? palette.cardAlt : accentFg;
          const iconFg = palette.mode === 'dark' ? accentFg : '#FFFFFF';
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              onPress={() => {
                void Haptics.selectionAsync().catch(() => {});
                openSection(key);
              }}
              style={({ pressed }) => [
                s.entry,
                palette.mode === 'dark'
                  ? {
                      backgroundColor: palette.card,
                      borderColor: 'rgba(255, 255, 255, 0.10)',
                      borderTopColor: 'rgba(255, 255, 255, 0.18)',
                      borderBottomColor: 'rgba(0, 0, 0, 0.72)',
                      shadowColor: '#000000',
                      shadowOffset: { width: 0, height: 6 },
                      shadowOpacity: 0.45,
                      shadowRadius: 12,
                      elevation: 4
                    }
                  : {
                      backgroundColor: palette.card,
                      borderColor: 'rgba(15, 17, 21, 0.08)',
                      borderTopColor: 'rgba(255, 255, 255, 0.95)',
                      borderBottomColor: 'rgba(15, 17, 21, 0.14)',
                      shadowColor: '#0F1115',
                      shadowOffset: { width: 0, height: 5 },
                      shadowOpacity: 0.08,
                      shadowRadius: 12,
                      elevation: 3
                    },
                pressed && { opacity: 0.92, transform: [{ translateY: 2 }, { scale: 0.985 }] }
              ]}
            >
              <View style={s.entryHead}>
                <View style={[s.entryIconBox, { backgroundColor: iconBg }]}>
                  {renderSectionBadgeIcon(key, iconFg)}
                </View>
                <ChevronRightIcon color={key === 'pyq' ? palette.greenInk : palette.accentStrong} size={15} />
              </View>
              <Text style={[s.cardTitle, { color: palette.text }]} numberOfLines={1}>
                {meta.title}
              </Text>
              <Text style={[s.entryCopy, { color: palette.muted }]} numberOfLines={2}>
                {meta.copy}
              </Text>
            </Pressable>
          );
        })}
      </View>
      </View>

      <View style={s.sectionHeaderRow}>
        <View style={s.grow}>
          <Text style={[s.heading, { color: palette.text, marginTop: 0 }]}>Relevant for You</Text>
          <Text numberOfLines={1} style={[s.relevantSummary, { color: palette.muted }]}>{profileSummary}</Text>
        </View>
        <View style={s.relevantHeaderActions}>
          {relevantItems.length > 0 && (
            <Pressable
              accessibilityRole="button"
              hitSlop={6}
              onPress={openRelevantInBrowse}
              style={({ pressed }) => [pressed && { opacity: 0.7 }]}
            >
              <Text style={[s.relevantViewAll, { color: palette.accentStrong }]}>View all →</Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            onPress={() => setCustomizeFeedOpen(true)}
            style={({ pressed }) => [
              s.customizePill,
              { backgroundColor: palette.card, borderColor: palette.lineSoft },
              pressed && { opacity: 0.78 }
            ]}
          >
            <Text style={[s.customizePillText, { color: palette.text }]}>Customize</Text>
          </Pressable>
        </View>
      </View>
      {relevantLoading ? (
        <SkeletonList count={1} palette={palette} />
      ) : relevantItems.length > 0 ? (
        <View style={s.relevantList}>
          {relevantItems.slice(0, 3).map((item) => renderMaterialRow(item, 'rel', true))}
        </View>
      ) : (
        <View style={[s.relevantEmpty, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
          <Text style={[s.muted, { color: palette.muted }]}>
            {relevantError ? 'Could not load recommendations.' : 'No materials match your profile yet.'}
          </Text>
          <Action label="Browse notes" secondary theme={prefs.theme} onPress={() => openSection('notes')} />
        </View>
      )}

      <View ref={toolsCardRef} collapsable={false} style={{ gap: 10 }}>
      <View style={{ alignSelf: 'flex-start' }}>
        <Text style={[s.heading, { color: palette.text, marginTop: 0 }]}>AKTU Tools &amp; Circulars</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() => { collapse(); openAnnouncementsRef.current?.(); }}
        style={({ pressed }) => [
          s.noticeBannerRow,
          { backgroundColor: palette.card, borderColor: palette.lineSoft },
          pressed && { opacity: 0.86 }
        ]}
      >
        <View style={[s.compactToolBadge, { backgroundColor: palette.mode === 'dark' ? 'rgba(59, 130, 246, 0.16)' : 'rgba(37, 99, 235, 0.10)', borderColor: 'transparent' }]}>
          <BellIcon color={palette.mode === 'dark' ? '#60A5FA' : '#2563EB'} size={17} />
          {officialUnreadCount > 0 && <View style={[s.badgeDot, { borderColor: palette.card }]} />}
        </View>
        <View style={s.grow}>
          <Text style={[s.compactToolTitle, { color: palette.text }]} numberOfLines={1}>
            Official AKTU Announcements
          </Text>
          <Text style={[s.compactToolSub, { color: palette.muted }]} numberOfLines={1}>
            {latestNotice
              ? `${latestNotice.publishedAt} · ${latestNotice.title}`
              : 'Live exam, result & circular notices (aktu.ac.in)'}
          </Text>
        </View>
        <ChevronRightIcon color={palette.faint} size={16} />
      </Pressable>

      <View style={s.quickToolsGrid}>
        <Pressable
          accessibilityRole="button"
          onPress={() => { collapse(); setShowResults(true); }}
          style={({ pressed }) => [
            s.quickToolCard,
            { backgroundColor: palette.card, borderColor: palette.lineSoft },
            pressed && { opacity: 0.86 }
          ]}
        >
          <View style={s.entryHead}>
            <View style={[s.quickToolIconBox, { backgroundColor: palette.mode === 'dark' ? 'rgba(59, 130, 246, 0.16)' : 'rgba(37, 99, 235, 0.10)' }]}>
              <ResultChartIcon color={palette.mode === 'dark' ? '#60A5FA' : '#2563EB'} size={18} />
            </View>
            <ChevronRightIcon color={palette.faint} size={14} />
          </View>
          <Text style={[s.quickToolTitle, { color: palette.text }]} numberOfLines={1}>
            Check Result
          </Text>
          <Text style={[s.quickToolSub, { color: palette.muted }]} numberOfLines={1}>
            AKTU OneView portal
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => { collapse(); setShowCalculator(true); }}
          style={({ pressed }) => [
            s.quickToolCard,
            { backgroundColor: palette.card, borderColor: palette.lineSoft },
            pressed && { opacity: 0.86 }
          ]}
        >
          <View style={s.entryHead}>
            <View style={[s.quickToolIconBox, { backgroundColor: palette.mode === 'dark' ? 'rgba(168, 85, 247, 0.18)' : 'rgba(124, 58, 237, 0.10)' }]}>
              <CalculatorIcon color={palette.mode === 'dark' ? '#C084FC' : '#7C3AED'} size={18} />
            </View>
            <ChevronRightIcon color={palette.faint} size={14} />
          </View>
          <Text style={[s.quickToolTitle, { color: palette.text }]} numberOfLines={1}>
            SGPA Calc
          </Text>
          <Text style={[s.quickToolSub, { color: palette.muted }]} numberOfLines={1}>
            SGPA &amp; CGPA offline
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => { collapse(); setShowResources(true); }}
          style={({ pressed }) => [
            s.quickToolCard,
            { backgroundColor: palette.card, borderColor: palette.lineSoft },
            pressed && { opacity: 0.86 }
          ]}
        >
          <View style={s.entryHead}>
            <View style={[s.quickToolIconBox, { backgroundColor: palette.mode === 'dark' ? 'rgba(245, 158, 11, 0.18)' : 'rgba(217, 119, 6, 0.11)' }]}>
              <BookOpenIcon color={palette.mode === 'dark' ? '#FBBF24' : '#D97706'} size={18} />
            </View>
            <ChevronRightIcon color={palette.faint} size={14} />
          </View>
          <Text style={[s.quickToolTitle, { color: palette.text }]} numberOfLines={1}>
            AKTU Tools
          </Text>
          <Text style={[s.quickToolSub, { color: palette.muted }]} numberOfLines={1}>
            ERP, Admit Card, Fees
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => { collapse(); openDevNoticesRef.current?.(); }}
          style={({ pressed }) => [
            s.quickToolCard,
            { backgroundColor: palette.card, borderColor: palette.lineSoft },
            pressed && { opacity: 0.86 }
          ]}
        >
          <View style={s.entryHead}>
            <View style={[s.quickToolIconBox, { position: 'relative', backgroundColor: palette.mode === 'dark' ? 'rgba(34, 197, 94, 0.16)' : 'rgba(22, 163, 74, 0.10)' }]}>
              <BellIcon color={palette.mode === 'dark' ? '#4ADE80' : '#16A34A'} size={18} />
              {devNoticeState.unreadCount > 0 && <View style={[s.badgeDot, { borderColor: palette.card }]} />}
            </View>
            <ChevronRightIcon color={palette.faint} size={14} />
          </View>
          <Text style={[s.quickToolTitle, { color: palette.text }]} numberOfLines={1}>
            Dev Updates
          </Text>
          <Text style={[s.quickToolSub, { color: palette.muted }]} numberOfLines={1}>
            {devNoticeState.latest ? devNoticeState.latest.tag : 'Releases & alerts'}
          </Text>
        </Pressable>
      </View>
      </View>

      <View>
      <Pressable accessibilityRole="button" onPress={() => openInfo('about')}>
        <Text style={[s.credit, { color: palette.muted }]}>
          Made by Ansh Vishwakarma and Aditya Chaubey
        </Text>
      </Pressable>
      <ProjectLinks theme={prefs.theme} />
      </View>
    </View>
    );
  };

  function chooseAvatar(id: AvatarChoice) {
    if (busy || !avatarReady) return;
    if (!owner) {
      setAvatarId(id);
      setAvatarOptionsOpen(false);
      return;
    }
    void run(async () => {
      await saveAccountAvatar(owner, id);
      if (alive.current) {
        setAvatarId(id);
        setAvatarOptionsOpen(false);
      }
    });
  }

  function openAvatarPicker() {
    Keyboard.dismiss();
    setNotice('');
    setAvatarOptionsOpen(true);
  }

  const browseTitle =
    subject?.name ||
    selectedSource ||
    (showEducatorFilter && (browseStep === 'subjects' || browseStep === 'materials')
      ? section === 'handwritten'
        ? 'Showing All Handwritten'
        : 'Showing All Notes'
      : section
        ? SECTION_META[section].title
        : tab === 'home'
          ? 'Library'
          : 'Browse');

  const topHeader = (<>
      <View onLayout={notifyTutorialLayout} style={s.header}>
        <View style={s.headerBrandInline}>
          <BrandMark size={36} theme={prefs.theme} />
          <View style={s.grow}>
            <Text
              style={[
                s.title,
                isDashboard && s.titleDashboard,
                isBrowseTab && !isDashboard && Boolean(subject) && s.titleSubject,
                { color: palette.text }
              ]}
              numberOfLines={isDashboard ? 1 : 2}
            >
              {tab === 'home'
                ? isDashboard
                  ? `Namaste, ${firstName}`
                  : browseTitle
                : tab === 'profile'
                  ? 'Settings'
                  : tab === 'downloads'
                    ? 'Library'
                    : !online
                      ? 'Browse'
                      : browseTitle}
            </Text>
          </View>
        </View>
        <View ref={headerUtilityRef} collapsable={false} style={s.headerUtilityInline}>
          {isDashboard && (
            <ThemeModeSwitch
              theme={prefs.theme}
              palette={palette}
              bg={palette.card}
              onChange={(mode) => onUpdatePref('theme', mode)}
            />
          )}
          <NotificationCenter
            theme={prefs.theme}
            online={online}
            openOfficial={openAnnouncementsRef}
            openDeveloper={openDevNoticesRef}
            onLatestItem={setLatestNotice}
            onLatestChange={handleDevLatestChange}
            onOfficialUnreadChange={handleOfficialUnreadChange}
          />
        </View>
      </View>

      {!online && tab === 'downloads' && (
        <View style={[s.offlineBannerRow, { backgroundColor: palette.bannerBg }]}>
          <Text style={[s.offlineBannerText, { color: palette.bannerText }]}>
            You’re offline. Showing your downloaded PDFs in Library.
          </Text>
        </View>
      )}

      {appUpdate && onOpenUpdate && onDismissUpdate && (
        <View
          style={[
            s.updateBanner,
            {
              backgroundColor: palette.card,
              borderColor: palette.bannerBorder,
              borderTopColor: palette.mode === 'dark' ? 'rgba(96, 165, 250, 0.36)' : 'rgba(255, 255, 255, 0.95)',
              borderBottomColor: palette.mode === 'dark' ? 'rgba(37, 99, 235, 0.42)' : 'rgba(37, 99, 235, 0.24)',
              shadowColor: '#0F1115',
              shadowOffset: { width: 0, height: 6 },
              shadowOpacity: palette.mode === 'dark' ? 0.35 : 0.10,
              shadowRadius: 14,
              elevation: 5
            }
          ]}
        >
          <View style={s.updateTopRow}>
            <View
              style={[
                s.updateIconBadge,
                {
                  backgroundColor: palette.mode === 'dark' ? 'rgba(59, 130, 246, 0.16)' : 'rgba(37, 99, 235, 0.10)',
                  borderColor: palette.mode === 'dark' ? 'rgba(96, 165, 250, 0.28)' : 'rgba(37, 99, 235, 0.18)',
                  borderTopColor: palette.mode === 'dark' ? 'rgba(147, 197, 253, 0.36)' : 'rgba(255, 255, 255, 0.85)',
                  borderBottomColor: palette.mode === 'dark' ? 'rgba(37, 99, 235, 0.50)' : 'rgba(37, 99, 235, 0.30)'
                }
              ]}
            >
              <RefreshIcon color={palette.mode === 'dark' ? '#60A5FA' : '#2563EB'} size={17} />
            </View>
            <View style={s.updateHeadingWrap}>
              <Text style={[s.updateTitle, { color: palette.text }]}>Update available</Text>
              <View
                style={[
                  s.updateVersionPill,
                  {
                    backgroundColor: palette.mode === 'dark' ? 'rgba(59, 130, 246, 0.14)' : 'rgba(37, 99, 235, 0.08)',
                    borderColor: palette.mode === 'dark' ? 'rgba(96, 165, 250, 0.28)' : 'rgba(37, 99, 235, 0.20)'
                  }
                ]}
              >
                <Text
                  style={[
                    s.updateVersionText,
                    { color: palette.mode === 'dark' ? '#60A5FA' : '#2563EB' }
                  ]}
                >
                  {`v${getAppVersion(appVersion)} → v${appUpdate.latestVersion}`}
                </Text>
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss update notice"
              hitSlop={8}
              onPress={onDismissUpdate}
              style={({ pressed }) => [
                s.updateCloseBtn,
                { backgroundColor: palette.cardAlt },
                pressed && { opacity: 0.72, transform: [{ scale: 0.9 }] }
              ]}
            >
              <CloseIcon color={palette.faint} size={14} />
            </Pressable>
          </View>
          <Text style={[s.updateBody, { color: palette.muted }]} numberOfLines={3}>
            {appUpdate.releaseNotes || 'A newer version of AKTU Notes is ready to download in your browser.'}
          </Text>
          <View style={s.updateActions}>
            <Action label="Download in browser ↗" shape="pill" theme={prefs.theme} onPress={onOpenUpdate} />
            <Action label="Later" secondary shape="pill" theme={prefs.theme} onPress={onDismissUpdate} />
          </View>
        </View>
      )}
  </>);

  const totalUnreadNotices = officialUnreadCount + devNoticeState.unreadCount;

  const activeFilterCount =
    (browse.branch ? 1 : 0) +
    (semester !== null ? 1 : 0) +
    (browseYear && browseYear !== defaultBrowseYear ? 1 : 0) +
    (!section && selectedSource ? 1 : 0) +
    (showMaterialStyleFilter && notesStyle !== 'all' ? 1 : 0) +
    (materialSort !== 'default' ? 1 : 0);

  const filterRailChips: FilterChipItem[] = [];
  if (!syllabusView && (browseStep === 'subjects' || browseStep === 'materials')) {
    if (browseStep === 'subjects' && browseYear && browseYear !== 'all') {
      filterRailChips.push({
        key: 'sem-all',
        label: 'All',
        active: semester === null,
        onPress: () => {
          setBrowse((prev) => ({ ...prev, semester: null }));
          setPage(1);
        }
      });
      for (const semValue of yearSemesters(browseYear)) {
        filterRailChips.push({
          key: `sem-${semValue}`,
          label: `Sem ${semValue}`,
          active: semester === semValue,
          onPress: () => {
            setBrowse((prev) => ({
              ...prev,
              semester: prev.semester === semValue ? null : semValue
            }));
            setPage(1);
          }
        });
      }
    }
    if (browseStep === 'subjects' && (browseYear === '3' || browseYear === '4')) {
      for (const branchItem of FOURTH_YEAR_BRANCH_FILTERS) {
        const active = (browse.branch || undefined) === branchItem.value;
        filterRailChips.push({
          key: `branch-${branchItem.label}`,
          label: branchItem.label,
          active,
          onPress: () => {
            setBrowse((prev) => ({
              ...prev,
              branch: branchItem.value && prev.branch === branchItem.value ? undefined : branchItem.value
            }));
            setPage(1);
          }
        });
      }
    }
    filterRailChips.push({
      key: 'ctx-year',
      label: `Year: ${browseYear && browseYear !== 'all' ? YEAR_LABELS[browseYear].replace(' Year', '') : 'All'}`,
      active: Boolean(browseYear && browseYear !== defaultBrowseYear),
      showChevron: true,
      onPress: () => setFilterSheetOpen(true)
    });
    if (showEducatorFilter) {
      filterRailChips.push({
        key: 'ctx-educator',
        label: selectedSource ? `Educator: ${selectedSource}` : 'All Educators',
        active: Boolean(selectedSource),
        showChevron: true,
        onPress: () => setFilterSheetOpen(true)
      });
    }
    if (showMaterialStyleFilter) {
      filterRailChips.push(
        {
          key: 'style-one-shot',
          label: 'One Shot',
          active: notesStyle === 'one-shot',
          onPress: () => {
            void Haptics.selectionAsync().catch(() => {});
            setNotesStyle((prev) => (prev === 'one-shot' ? 'all' : 'one-shot'));
            setPage(1);
          }
        },
        {
          key: 'style-handwritten',
          label: 'Handwritten',
          active: notesStyle === 'handwritten',
          onPress: () => {
            void Haptics.selectionAsync().catch(() => {});
            setNotesStyle((prev) => (prev === 'handwritten' ? 'all' : 'handwritten'));
            setPage(1);
          }
        }
      );
    }
    if (hasActiveFilters || materialSort !== 'default') {
      filterRailChips.push({
        key: 'clear-all',
        label: 'Clear',
        destructive: true,
        onPress: clearAllFilters
      });
    }
  }

  const bulkNoun =
    section === 'pyq'
      ? 'PYQs'
      : section === 'handwritten'
        ? 'handwritten'
        : section === 'syllabus'
          ? 'syllabus'
          : 'notes';
  const pendingCountLabel = `${pendingSubjectDownloads.length}${remote.total > subjectMaterials.length ? '+' : ''}`;

  const browseControls = isBrowseTab && !isDashboard ? (
        <View style={s.searchBox}>
          <View style={s.navRow}>
            <IconButton
              label={browseStep === 'sources' && tab === 'home' ? 'Back to Home' : 'Back'}
              palette={palette}
              disabled={busy}
              onPress={stepBack}
              icon={color => <BackIcon color={color} />}
            />
            {!!breadcrumbText && (
              <View style={[s.crumb, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
                <Text numberOfLines={2} style={[s.crumbText, { color: palette.muted }]}>
                  {breadcrumbText}
                </Text>
              </View>
            )}
          </View>

          {tab === 'search' && selectedSource === null && subject === null && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={s.chipRow}>
                {(['notes', 'handwritten', 'pyq', 'syllabus'] as const).map((sec) => (
                  <Chip
                    key={sec}
                    label={SECTION_META[sec].title}
                    active={section === sec}
                    palette={palette}
                    onPress={() => openSection(sec)}
                  />
                ))}
              </View>
            </ScrollView>
          )}

          <CompactFilterHeader
            searchSlot={renderUniversalSearchBar('browse')}
            activeFilterCount={activeFilterCount}
            onOpenFilters={() => setFilterSheetOpen(true)}
            chips={filterRailChips}
            palette={palette}
            subjectActions={
              !syllabusView && (browseStep === 'subjects' || browseStep === 'materials')
                ? {
                    showDownloadAll: Boolean(subject) && subjectMaterials.length > 0,
                    downloadLabel:
                      pendingSubjectDownloads.length === 0
                        ? 'All downloaded'
                        : `Download all ${bulkNoun} (${pendingCountLabel})`,
                    downloadAccessibilityLabel:
                      pendingSubjectDownloads.length === 0
                        ? `All ${bulkNoun} downloaded`
                        : `Download all ${pendingSubjectDownloads.length} ${bulkNoun}`,
                    downloadDisabled: busy || !online || pendingSubjectDownloads.length === 0,
                    onDownloadAll: downloadAllSubjectNotes,
                    showSyllabus: !subject || hasSubjectSyllabus,
                    syllabusAccessibilityLabel: subject ? `View ${subject.name} syllabus` : 'Open AKTU Syllabus',
                    syllabusDisabled: busy,
                    onOpenSyllabus: () => {
                      if (subject && hasSubjectSyllabus) {
                        setShowSubjectSyllabusModal(true);
                      } else {
                        openSection('syllabus');
                      }
                    }
                  }
                : null
            }
          />

          {syllabusView && (
            <Action label="Official AKTU syllabus website" shape="pill" secondary theme={prefs.theme} onPress={() => setShowSubjectSyllabus(true)} />
          )}
        </View>
  ) : null;

  const avatarPickerModal = (
      <Modal
        visible={avatarOptionsOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setAvatarOptionsOpen(false)}
      >
        <View style={s.inspectWrap}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close avatar picker" onPress={() => setAvatarOptionsOpen(false)} style={[s.inspectBackdrop, { backgroundColor: palette.overlay }]} />
          <View accessibilityViewIsModal style={[s.avatarPicker, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
            <View style={s.avatarPickerHeader}>
              <View style={s.grow}>
                <Text accessibilityRole="header" style={[s.avatarPickerTitle, { color: palette.text }]}>Choose an avatar</Text>
                <Text style={[s.avatarPickerSub, { color: palette.muted }]}>Shown on your profile &amp; tab bar</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close avatar picker"
                hitSlop={6}
                onPress={() => setAvatarOptionsOpen(false)}
                style={({ pressed }) => [
                  s.avatarCloseBtn,
                  { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
                  pressed && { opacity: 0.72 }
                ]}
              >
                <CloseIcon color={palette.text} size={15} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={s.avatarOptions}>
              {photo && <Pressable accessibilityRole="button" accessibilityLabel="Use account profile photo"
                accessibilityState={{ selected: selectedAvatar === 'account-photo', disabled: busy }} disabled={busy}
                onPress={() => chooseAvatar('account-photo')}
                style={[s.avatarOption, { backgroundColor: selectedAvatar === 'account-photo' ? palette.bannerBg : palette.cardAlt, borderColor: selectedAvatar === 'account-photo' ? palette.accent : palette.lineSoft }]}>
                <View>
                  <AccountAvatar photo={photo} initial={avatarInitial} size={36} background={palette.ink} color={palette.inkText} />
                  {selectedAvatar === 'account-photo' && (
                    <View style={[s.avatarCheck, { backgroundColor: palette.accent, borderColor: palette.card }]}>
                      <Text style={s.avatarCheckText}>✓</Text>
                    </View>
                  )}
                </View>
                <Text style={[s.muted, { color: palette.text }]}>Account photo</Text>
              </Pressable>}
              {(Object.keys(AVATARS) as AvatarId[]).map(id => {
                const selected = id === selectedAvatar;
                return (
                  <Pressable
                    key={id}
                    accessibilityRole="button"
                    accessibilityState={{ selected, disabled: busy }}
                    disabled={busy}
                    onPress={() => chooseAvatar(id)}
                    style={[s.avatarOption, { backgroundColor: selected ? palette.bannerBg : palette.cardAlt, borderColor: selected ? palette.accent : palette.lineSoft }]}
                  >
                    <View>
                      {id === 'initials' ? (
                        <View style={[s.avatarInitial, { backgroundColor: palette.ink }]}>
                          <Text style={{ color: palette.inkText, fontWeight: '800' }}>{avatarInitial}</Text>
                        </View>
                      ) : <ProfileAvatar id={id} size={36} />}
                      {selected && (
                        <View style={[s.avatarCheck, { backgroundColor: palette.accent, borderColor: palette.card }]}>
                          <Text style={s.avatarCheckText}>✓</Text>
                        </View>
                      )}
                    </View>
                    <Text style={[s.muted, { color: palette.text, textAlign: 'center' }]}>{AVATARS[id]}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            {!!notice && <Text accessibilityLiveRegion="polite" style={[s.muted, { color: palette.danger }]}>{notice}</Text>}
            <Action label="Cancel" shape="pill" secondary theme={prefs.theme} onPress={() => setAvatarOptionsOpen(false)} />
          </View>
        </View>
      </Modal>
  );

  return (
    <>
      <SafeAreaView edges={['top', 'left', 'right']} style={[s.root, { backgroundColor: palette.panel }]}>
        <StatusBar
          barStyle={prefs.theme === 'dark' ? 'light-content' : 'dark-content'}
          backgroundColor={palette.panel}
        />
      {topHeader}

      {tab === 'downloads' && (
        <View style={s.libTabsWrap}>
          <View style={s.pillTabs}>
            {(['saved', 'downloaded'] as const).map((key) => {
              const active = libTab === key;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => setLibTab(key)}
                  style={[
                    s.pillTab,
                    {
                      backgroundColor: active ? palette.ink : palette.card,
                      borderColor: active ? palette.ink : palette.lineSoft
                    }
                  ]}
                >
                  <Text style={[s.pillTabText, { color: active ? palette.inkText : palette.muted }]}>
                    {key === 'saved' ? `Saved (${savedDocs.length})` : `Downloaded (${local.length})`}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      {tab === 'profile' ? (
        <FadeSlideIn transitionKey="profile" style={{ flex: 1 }}>
          <View style={s.scrollSurface} {...(!settingsViewport.scrollEnabled ? stationaryHandlers : {})}>
          <Animated.ScrollView
            showsVerticalScrollIndicator={false}
            onScroll={scrollHandler}
            scrollEventThrottle={16}
            {...settingsViewport}
            bounces={settingsViewport.scrollEnabled}
            overScrollMode={settingsViewport.scrollEnabled ? 'auto' : 'never'}
            contentContainerStyle={[s.profileBody, { paddingBottom: dockClearance }]}
          >
          <View style={[s.groupCard, { backgroundColor: palette.card, borderColor: palette.lineSoft, padding: 18, gap: 14 }]}>
            <View style={[s.row, { alignItems: 'center', gap: 14 }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Change avatar"
                disabled={busy || !avatarReady}
                onPress={openAvatarPicker}
                style={({ pressed }) => [s.avatarBadgeWrap, pressed && { opacity: 0.82 }]}
              >
                <AccountAvatar id={vectorAvatar} photo={avatarPhoto} initial={avatarInitial} size={60} background={palette.ink} color={palette.inkText} />
                <View style={[s.avatarEditBadge, { backgroundColor: palette.ink, borderColor: palette.card }]}>
                  <Text style={[s.avatarEditBadgeText, { color: palette.inkText }]}>✎</Text>
                </View>
              </Pressable>
              <View style={s.grow}>
                <Text numberOfLines={1} style={[s.heroDisplayName, { color: palette.text }]}>
                  {prefs.displayName || accountName}
                </Text>
                <View style={s.heroSubRow}>
                  <Text numberOfLines={1} style={[s.setRowCopy, { color: palette.muted, marginTop: 0, flexShrink: 1 }]}>
                    {owner ? accountEmail : 'Guest mode'}
                  </Text>
                  {!owner && (
                    <View style={[s.heroMiniBadge, { backgroundColor: palette.mode === 'dark' ? 'rgba(59, 130, 246, 0.16)' : 'rgba(37, 99, 235, 0.10)' }]}>
                      <Text style={[s.heroMiniBadgeText, { color: palette.mode === 'dark' ? '#60A5FA' : '#2563EB' }]}>FREE</Text>
                    </View>
                  )}
                </View>
              </View>
            </View>

            <View style={s.heroContextWrap}>
              <View style={[s.heroContextPill, { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }]}>
                <Text style={[s.heroContextPillText, { color: palette.text }]}>
                  {prefs.year ? YEAR_LABELS[prefs.year] : 'All Years'}
                </Text>
              </View>
              <View style={[s.heroContextPill, { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }]}>
                <Text style={[s.heroContextPillText, { color: palette.text }]}>
                  {prefs.semester ? `Sem ${prefs.semester}` : prefs.year ? YEAR_SEMESTER_RANGE[prefs.year] : 'All sems'}
                </Text>
              </View>
              <View style={[s.heroContextPill, { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }]}>
                <Text style={[s.heroContextPillText, { color: palette.text }]}>
                  {formatBranchLabel(prefs.branch)}
                </Text>
              </View>
              {electives.length > 0 && (
                <View style={[s.heroContextPill, { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }]}>
                  <Text style={[s.heroContextPillText, { color: palette.muted }]}>
                    {`${electives.length} ${electives.length === 1 ? 'elective' : 'electives'}`}
                  </Text>
                </View>
              )}
            </View>

            <View style={[s.heroStatsRow, { borderColor: palette.lineSoft, backgroundColor: palette.panel }]}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setLibTab('saved');
                  handleTabSelect('downloads');
                }}
                style={({ pressed }) => [s.heroStatCell, pressed && { opacity: 0.72 }]}
              >
                <Text style={[s.heroStatValue, { color: palette.text }]}>{savedDocs.length}</Text>
                <Text style={[s.heroStatLabel, { color: palette.muted }]}>Saved</Text>
              </Pressable>
              <View style={[s.heroStatDivider, { backgroundColor: palette.lineSoft }]} />
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setLibTab('downloaded');
                  handleTabSelect('downloads');
                }}
                style={({ pressed }) => [s.heroStatCell, pressed && { opacity: 0.72 }]}
              >
                <Text style={[s.heroStatValue, { color: palette.text }]}>{local.length}</Text>
                <Text numberOfLines={1} style={[s.heroStatLabel, { color: palette.muted }]}>
                  Downloaded · {displaySize(totalSavedBytes)}
                </Text>
              </Pressable>
            </View>

            <View style={s.heroActionRow}>
              <View style={{ flex: 1 }}>
                <Action label="Edit profile" shape="pill" secondary theme={prefs.theme} onPress={() => setEditingProfile(true)} />
              </View>
              {!owner && (
                <View style={{ flex: 1 }}>
                  <Action
                    label="Sign in"
                    shape="pill"
                    theme={prefs.theme}
                    onPress={() => {
                      if (!online) {
                        setNotice('You are offline. Connect to sign in.');
                        return;
                      }
                      onSignIn();
                    }}
                  />
                </View>
              )}
            </View>
          </View>

          <Text style={[s.profileSectionLabel, { color: palette.faint }]}>STUDY &amp; APPEARANCE</Text>
          <View style={[s.groupCard, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
            <View style={s.setRow}>
              <View style={[s.tile, { backgroundColor: palette.mode === 'dark' ? 'rgba(168, 85, 247, 0.18)' : 'rgba(217, 119, 6, 0.12)' }]}>
                {prefs.theme === 'dark'
                  ? <MoonIcon color="#C084FC" size={18} />
                  : <SunIcon color="#D97706" size={18} />}
              </View>
              <View style={s.grow}>
                <Text style={[s.setRowTitle, { color: palette.text }]}>Appearance</Text>
                <Text style={[s.setRowCopy, { color: palette.muted }]}>
                  {prefs.theme === 'dark' ? 'AMOLED Dark active' : 'Light theme active'}
                </Text>
              </View>
              <ThemeModeSwitch
                theme={prefs.theme}
                palette={palette}
                bg={palette.panel}
                onChange={(mode) => onUpdatePref('theme', mode)}
              />
            </View>

            <ProfileSettingRow
              divided
              icon={<BellIcon color={palette.mode === 'dark' ? '#60A5FA' : '#2563EB'} size={18} />}
              tileBg={palette.mode === 'dark' ? 'rgba(59, 130, 246, 0.16)' : 'rgba(37, 99, 235, 0.10)'}
              title="Notifications &amp; Circulars"
              subtitle={
                totalUnreadNotices > 0
                  ? `${totalUnreadNotices} unread (${[officialUnreadCount ? `${officialUnreadCount} AKTU` : '', devNoticeState.unreadCount ? `${devNoticeState.unreadCount} app` : ''].filter(Boolean).join(' · ')})`
                  : 'Official AKTU notices & developer updates'
              }
              palette={palette}
              onPress={() => {
                if (devNoticeState.unreadCount > 0 && officialUnreadCount === 0) {
                  openDevNoticesRef.current?.();
                } else {
                  openAnnouncementsRef.current?.();
                }
              }}
            />
          </View>

          <Text style={[s.profileSectionLabel, { color: palette.faint }]}>ACCOUNT</Text>
          <View style={[s.groupCard, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
            {owner && onChangePassword && (
              <ProfileSettingRow
                disabled={busy}
                icon={<LockIcon color={palette.mode === 'dark' ? '#60A5FA' : '#2563EB'} size={18} />}
                tileBg={palette.mode === 'dark' ? 'rgba(59, 130, 246, 0.16)' : 'rgba(37, 99, 235, 0.10)'}
                title="Change / Reset password"
                subtitle={`Send a 6-digit verification code to ${accountEmail || 'your email'}.`}
                palette={palette}
                onPress={onChangePassword}
              />
            )}
            <ProfileSettingRow
              divided={Boolean(owner && onChangePassword)}
              disabled={busy}
              icon={<LockIcon color={owner ? '#EF4444' : palette.mode === 'dark' ? '#4ADE80' : '#16A34A'} size={18} />}
              tileBg={owner
                ? (palette.mode === 'dark' ? 'rgba(239, 68, 68, 0.16)' : 'rgba(220, 38, 38, 0.09)')
                : (palette.mode === 'dark' ? 'rgba(34, 197, 94, 0.16)' : 'rgba(22, 163, 74, 0.10)')}
              title={owner ? 'Sign out' : 'Sign in / Create account'}
              subtitle={owner ? 'Clears reading history, saved files and downloads on this device.' : 'Sign in with Google or email.'}
              palette={palette}
              onPress={owner ? signOut : () => {
                if (!online) {
                  setNotice('You are offline. Connect to sign in.');
                  return;
                }
                onSignIn();
              }}
            />
          </View>

          <Text style={[s.profileSectionLabel, { color: palette.faint }]}>HELP &amp; ABOUT</Text>
          <View style={[s.groupCard, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
            {(onOpenUpdate || onCheckForUpdates) && (
              <ProfileSettingRow
                disabled={busy || checkingUpdate}
                icon={<RefreshIcon color={palette.mode === 'dark' ? '#60A5FA' : '#2563EB'} size={18} />}
                tileBg={palette.mode === 'dark' ? 'rgba(59, 130, 246, 0.16)' : 'rgba(37, 99, 235, 0.10)'}
                badge={settingsAppUpdate ? 'NEW' : undefined}
                title={
                  settingsAppUpdate
                    ? `Update available · v${settingsAppUpdate.latestVersion}`
                    : 'Check for updates'
                }
                subtitle={
                  settingsAppUpdate
                    ? settingsAppUpdate.releaseNotes || `Installed: v${getAppVersion(appVersion)} · Tap to download in browser`
                    : checkingUpdate
                      ? 'Checking server for a newer release…'
                      : `Installed: v${getAppVersion(appVersion)} · Tap to check for new APK releases`
                }
                palette={palette}
                onPress={() => {
                  if (settingsAppUpdate && onOpenUpdate) onOpenUpdate();
                  else void onCheckForUpdates?.(true);
                }}
              />
            )}
            <ProfileSettingRow
              divided={Boolean(onOpenUpdate || onCheckForUpdates)}
              icon={<ShieldCheckIcon color={palette.mode === 'dark' ? '#4ADE80' : '#16A34A'} size={18} />}
              tileBg={palette.mode === 'dark' ? 'rgba(34, 197, 94, 0.16)' : 'rgba(22, 163, 74, 0.10)'}
              title="Installation and verification"
              subtitle="Play Protect, checksums and release verification"
              expanded={installationHelpOpen}
              palette={palette}
              onPress={() => setInstallationHelpOpen(value => !value)}
            />
            {installationHelpOpen && (
              <>
                <ProfileSettingRow
                  divided
                  icon={<ShieldCheckIcon color={palette.mode === 'dark' ? '#4ADE80' : '#16A34A'} size={18} />}
                  tileBg={palette.mode === 'dark' ? 'rgba(34, 197, 94, 0.14)' : 'rgba(22, 163, 74, 0.08)'}
                  title="App safety"
                  subtitle="Permissions and data handling"
                  palette={palette}
                  onPress={() => openInfo('safety')}
                />
                <ProfileSettingRow
                  divided
                  icon={<ShieldCheckIcon color={palette.mode === 'dark' ? '#4ADE80' : '#16A34A'} size={18} />}
                  tileBg={palette.mode === 'dark' ? 'rgba(34, 197, 94, 0.14)' : 'rgba(22, 163, 74, 0.08)'}
                  title="Google Play Protect guide"
                  subtitle="How to check a directly installed APK"
                  palette={palette}
                  onPress={() => openInfo('play-protect')}
                />
                <ProfileSettingRow
                  divided
                  icon={<VerifiedBadgeIcon color={palette.mode === 'dark' ? '#4ADE80' : '#16A34A'} size={18} />}
                  tileBg={palette.mode === 'dark' ? 'rgba(34, 197, 94, 0.14)' : 'rgba(22, 163, 74, 0.08)'}
                  title="Verify this app"
                  subtitle="Release downloads and checksums"
                  palette={palette}
                  onPress={() => openInfo('verify')}
                />
              </>
            )}
            <ProfileSettingRow
              divided
              icon={<InfoCircleIcon color={palette.mode === 'dark' ? '#C084FC' : '#7C3AED'} size={18} />}
              tileBg={palette.mode === 'dark' ? 'rgba(168, 85, 247, 0.16)' : 'rgba(124, 58, 237, 0.10)'}
              title="About us &amp; contributors"
              subtitle="Ansh &amp; Aditya · Thanks: Anshika Bajpai (free notes) &amp; Mohd. Aamir (testing)."
              palette={palette}
              onPress={() => openInfo('about')}
            />
            <ProfileSettingRow
              divided
              icon={<LockIcon color={palette.text} size={18} />}
              title="Privacy &amp; materials policy"
              subtitle="Account data, private offline PDFs &amp; material ownership."
              palette={palette}
              onPress={() => openInfo('privacy')}
            />
            <ProfileSettingRow
              divided
              icon={<ShieldCheckIcon color={palette.text} size={18} />}
              title="DMCA &amp; Copyright policy"
              subtitle={`Content-removal requests via ${CONTACT_EMAIL}.`}
              palette={palette}
              onPress={() => openInfo('dmca')}
            />
            {onOpenTutorial && (
              <ProfileSettingRow
                divided
                icon={<InfoCircleIcon color={palette.mode === 'dark' ? '#FBBF24' : '#D97706'} size={18} />}
                tileBg={palette.mode === 'dark' ? 'rgba(245, 158, 11, 0.16)' : 'rgba(217, 119, 6, 0.10)'}
                title="App walkthrough &amp; guide"
                subtitle="Replay the tour of notes, tools &amp; notifications."
                palette={palette}
                onPress={onOpenTutorial}
              />
            )}
          </View>
          <Text style={[s.settingsFooter, { color: palette.faint }]}>
            {`AKTU Notes v${getAppVersion(appVersion)} · Free open-source student project`}
          </Text>
          </Animated.ScrollView>
          </View>
        </FadeSlideIn>
      ) : null}

      <View ref={dashboardFrameRef} collapsable={false} style={[s.scrollSurface, { display: isDashboard ? 'flex' : 'none' }]}>
      <Animated.ScrollView
        ref={dashboardScrollRef}
        showsVerticalScrollIndicator={false}
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        onLayout={dashboardViewport.onLayout}
        onContentSizeChange={dashboardViewport.onContentSizeChange}
        scrollEnabled
        alwaysBounceVertical
        bounces
        overScrollMode="always"
        refreshControl={
          <RefreshControl
            refreshing={pullRefreshing}
            onRefresh={handlePullRefresh}
            tintColor={palette.accent}
            colors={[palette.accent]}
            progressBackgroundColor={palette.card}
          />
        }
        contentContainerStyle={[s.list, { paddingBottom: dockClearance }]}
      >
        <View ref={dashboardContentRef} collapsable={false} onLayout={notifyTutorialLayout}>
          {renderDashboardHeader()}
        </View>
      </Animated.ScrollView>
      </View>

      {tab !== 'profile' && (
        <FadeSlideIn
          transitionKey={isDashboard ? 'dashboard' : `${tab}:${section || ''}:${browseStep}:${selectedSource || ''}:${subject?._id || ''}`}
          style={{ flex: 1, display: isDashboard ? 'none' : 'flex' }}
        >
          <View style={s.scrollSurface}>
          <Animated.FlatList<Subject | Material | LocalDocument>
            data={hideFlatListItems ? [] : records}
            extraData={`${scope}:${revision}:${loading}:${pullRefreshing}:${online}:${busy}:${storedKeys.size}:${savedKeys.size}:${savingIds.size}`}
            showsVerticalScrollIndicator={false}
            onLayout={browseViewport.onLayout}
            onContentSizeChange={browseViewport.onContentSizeChange}
            scrollEnabled
            alwaysBounceVertical
            bounces
            overScrollMode="always"
            refreshControl={
              <RefreshControl
                refreshing={pullRefreshing}
                onRefresh={handlePullRefresh}
                tintColor={palette.accent}
                colors={[palette.accent]}
                progressBackgroundColor={palette.card}
              />
            }
            onScroll={scrollHandler}
            scrollEventThrottle={16}
            onEndReached={loadMoreMaterials}
            onEndReachedThreshold={0.4}
            removeClippedSubviews={false}
            initialNumToRender={8}
            maxToRenderPerBatch={8}
            windowSize={5}
            updateCellsBatchingPeriod={50}
            keyExtractor={libraryKeyExtractor}
            contentContainerStyle={[s.list, s.fillList, { paddingBottom: dockClearance }]}
            ListFooterComponentStyle={s.listFooter}
            style={{ flex: 1 }}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={isDashboard ? null : <>
              {isBrowseTab && !isDashboard && !online ? (
                <OfflineStateCard
                  palette={palette}
                  theme={prefs.theme}
                  title="You’re offline"
                  body="Search and online catalogue browsing require an internet connection. Your downloaded PDFs are ready in Library."
                  onOpenLibrary={() => handleTabSelect('downloads')}
                />
              ) : <>
              {isBrowseTab && !isDashboard && <View style={{ marginHorizontal: -20 }}>{browseControls}</View>}
              {missingSyllabusYears.length > 0 && (
                <Text style={[s.muted, { color: palette.muted }]}>
                  Unavailable: {missingSyllabusYears.map(year => `Year ${year}`).join(', ')}.
                </Text>
              )}
              {!isDashboard && isBrowseTab && browseStep === 'sources' ? (
                <View style={s.flowList}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      collapse();
                      setBrowse((prev) => enterDirectSubjectBrowse(prev, prefs.year));
                      setNotesStyle('all');
                      clearBrowseSearch();
                    }}
                    style={({ pressed }) => [
                      s.card,
                      {
                        backgroundColor: palette.card,
                        borderColor: palette.mode === 'dark' ? palette.lineSoft : palette.bannerBorder
                      },
                      pressed && { opacity: 0.86, transform: [{ scale: 0.985 }] }
                    ]}
                  >
                    <View style={s.itemRow}>
                      <View
                        style={[
                          s.sourceDot,
                          palette.mode === 'dark'
                            ? { backgroundColor: palette.cardAlt, borderWidth: 1, borderColor: palette.lineSoft }
                            : { backgroundColor: palette.bannerBg, borderWidth: 1, borderColor: palette.bannerBorder }
                        ]}
                      >
                        <BookOpenIcon
                          color={palette.mode === 'dark' ? palette.text : palette.accentStrong}
                          size={19}
                        />
                      </View>
                      <View style={s.grow}>
                        <Text style={[s.cardTitle, { color: palette.text }]}>Browse by Subject</Text>
                        <Text style={[s.muted, { color: palette.muted }]}>
                          {activeEducatorYearKey ? `${YEAR_LABELS[activeEducatorYearKey]} notes from all educators` : 'Notes from all educators'}
                        </Text>
                      </View>
                      <ChevronRightIcon color={palette.faint} size={16} />
                    </View>
                  </Pressable>

                  <View style={s.educatorHeading}>
                    <Text style={[s.profileSectionLabel, { color: palette.faint, marginTop: 0 }]}>
                      {activeEducatorYearKey ? `OR CHOOSE BY EDUCATOR (${YEAR_LABELS[activeEducatorYearKey].toUpperCase()})` : 'OR CHOOSE BY EDUCATOR'}
                    </Text>
                    {sourcesLoading && !(sourcesBySection[`${section || 'notes'}:${activeEducatorYear ?? 'all'}`]?.length) && (
                      <LoadingIndicator size="small" accessibilityLabel="Updating educator counts" color={palette.accent} />
                    )}
                  </View>
                  {educatorCards.length > 0 ? educatorCards.map((item) => (
                    <EducatorCard
                      key={item.source}
                      item={item}
                      palette={palette}
                      onSelect={(chosen) => {
                        collapse();
                        setBrowse((prev) => selectEducatorSource(prev, chosen.source, prefs.year));
                        setNotesStyle('all');
                        clearBrowseSearch();
                      }}
                    />
                  )) : !sourcesLoading ? (
                    <View style={[s.emptyDashed, { backgroundColor: palette.card, borderColor: palette.line }]}>
                      <Text style={[s.muted, { color: palette.muted, textAlign: 'center' }]}>
                        {activeEducatorYearKey
                          ? `No featured educators for ${YEAR_LABELS[activeEducatorYearKey]} yet — tap Browse by Subject above for all notes.`
                          : 'No educators have uploaded notes yet.'}
                      </Text>
                    </View>
                  ) : null}

                  {section === 'notes' && (
                    <>
                      <View style={s.educatorHeading}>
                        <Text style={[s.profileSectionLabel, { color: palette.faint, marginTop: 0 }]}>
                          {activeEducatorYearKey
                            ? `OR BROWSE PYQS OF ${YEAR_LABELS[activeEducatorYearKey].toUpperCase()}`
                            : 'OR BROWSE AKTU PYQS'}
                        </Text>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => openSection('pyq')}
                        style={({ pressed }) => [
                          s.card,
                          {
                            backgroundColor: palette.card,
                            borderColor: palette.lineSoft
                          },
                          pressed && { opacity: 0.86 }
                        ]}
                      >
                        <View style={s.itemRow}>
                          <View
                            style={[
                              s.sourceDot,
                              palette.mode === 'dark'
                                ? { backgroundColor: palette.cardAlt, borderWidth: 1, borderColor: palette.lineSoft }
                                : { backgroundColor: 'rgba(22, 163, 74, 0.12)', borderWidth: 1, borderColor: 'rgba(22, 163, 74, 0.28)' }
                            ]}
                          >
                            <PyqPapersIcon color={palette.greenInk} size={19} />
                          </View>
                          <View style={s.grow}>
                            <Text style={[s.cardTitle, { color: palette.text }]}>
                              {activeEducatorYearKey ? `Browse ${YEAR_LABELS[activeEducatorYearKey]} PYQs` : 'Browse AKTU PYQs'}
                            </Text>
                            <Text style={[s.muted, { color: palette.muted }]}>
                              {activeEducatorYearKey
                                ? `Open ${YEAR_LABELS[activeEducatorYearKey]} previous-year question papers`
                                : 'Open previous-year question papers by year'}
                            </Text>
                          </View>
                          <ChevronRightIcon color={palette.faint} size={16} />
                        </View>
                      </Pressable>

                      {labNotes.length > 0 && (
                        <View style={s.highlightSection}>
                          <View style={s.sectionHeaderRow}>
                            <View style={s.grow}>
                              <Text style={[s.heading, { color: palette.text }]}>
                                {activeEducatorYearKey ? `${YEAR_LABELS[activeEducatorYearKey]} Lab Notes` : 'Lab Notes'}
                              </Text>
                              <Text style={[s.muted, { color: palette.muted }]}>
                                Tap any lab to open its PDF directly
                              </Text>
                            </View>
                          </View>
                          <View style={s.compactList}>
                            {labNotes.map((item) => renderMaterialRow(item, 'lab', true))}
                          </View>
                        </View>
                      )}

                    <View style={s.highlightSection}>
                      <View style={s.sectionHeaderRow}>
                        <View style={s.grow}>
                          <Text style={[s.heading, { color: palette.text }]}>One Shot & Handwritten Notes</Text>
                          <Text style={[s.muted, { color: palette.muted }]}>
                            {activeEducatorYearKey
                              ? `${YEAR_LABELS[activeEducatorYearKey]} · choose an educator and subject for the complete list`
                              : 'Preview · choose an educator and subject for the complete list'}
                          </Text>
                        </View>
                      </View>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                        <View style={s.chipRow}>
                          {(
                            [
                              ['one-shot', `One Shot (${highlightCounts.oneShot})`],
                              ['handwritten', `Handwritten (${highlightCounts.handwritten})`]
                            ] as const
                          ).map(([key, label]) => (
                            <Chip
                              key={key}
                              label={label}
                              active={highlightFilter === key}
                              palette={palette}
                              onPress={() => setHighlightFilter(previous => previous === key ? 'all' : key)}
                            />
                          ))}
                        </View>
                      </ScrollView>
                      {highlightLoading ? (
                        <SkeletonList count={3} palette={palette} />
                      ) : visibleHighlightNotes.length > 0 ? (
                        <View style={s.compactList}>
                          {visibleHighlightNotes.map((item) => renderMaterialRow(item, 'hl', true))}
                        </View>
                      ) : (
                        <View style={[s.emptyDashed, { backgroundColor: palette.card, borderColor: palette.line }]}>
                          <Text style={[s.muted, { color: palette.muted, textAlign: 'center' }]}>
                            No {highlightFilter === 'one-shot' ? 'One Shot' : highlightFilter === 'handwritten' ? 'Handwritten' : 'One Shot or Handwritten'} notes uploaded yet.
                          </Text>
                        </View>
                      )}
                    </View>
                    </>
                  )}
                </View>
              ) : !isDashboard && isBrowseTab && browseStep === 'subject-sources' && subject ? (
                <View style={s.flowList}>
                  <Text style={[s.muted, { color: palette.muted }]}>
                    Choose an educator for {subject.name} to view Handwritten and One Shot notes.
                  </Text>
                  {subjectSourcesLoading && subjectEducatorCards.length === 0 ? (
                    <SkeletonList count={3} palette={palette} />
                  ) : subjectEducatorCards.length > 0 ? (
                    subjectEducatorCards.map((item) => (
                      <EducatorCard
                        key={item.source}
                        item={item}
                        palette={palette}
                        onSelect={(chosen) => {
                          collapse();
                          setBrowse((prev) => selectSubjectEducator(prev, chosen.source));
                          setNotesStyle('all');
                          clearBrowseSearch();
                        }}
                      />
                    ))
                  ) : (
                    <View style={[s.emptyDashed, { backgroundColor: palette.card, borderColor: palette.line }]}>
                      <Text style={[s.muted, { color: palette.muted, textAlign: 'center' }]}>
                        No educators have notes for {subject.name} yet.
                      </Text>
                    </View>
                  )}
                </View>
              ) : !isDashboard && isBrowseTab && browseStep === 'years' ? (
                <View style={s.flowList}>
                  <Text style={[s.muted, { color: palette.muted }]}>
                    {selectedSource
                      ? `Select academic year for ${selectedSource}.`
                      : `Select academic year for ${section ? SECTION_META[section].title : 'subjects'}.`}
                  </Text>
                  {(['1', '2', '3', '4'] as const)
                    .filter((yr) => !selectedEducatorInfo || (selectedEducatorInfo.years[yr]?.materials ?? 0) > 0)
                    .map((yr) => {
                      const yearStats = selectedEducatorInfo?.years[yr];
                      return (
                        <YearCard
                          key={yr}
                          year={yr}
                          stats={yearStats}
                          palette={palette}
                          onSelect={(chosenYear) => {
                            setBrowse((prev) => selectBrowseYear(prev, chosenYear));
                            clearBrowseSearch();
                          }}
                        />
                      );
                    })}
                </View>
              ) : !isDashboard && isBrowseTab && browseStep === 'subjects' && search.trim() && remote.scope === scope && (remote.matchedMaterials?.length ?? 0) > 0 ? (
                <View style={s.flowList}>
                  <Text style={[s.heading, { color: palette.text, marginTop: 0 }]}>
                    {isExplicitOneShotQuery(search)
                      ? `One Shot Notes (${remote.matchedMaterials!.length})`
                      : isExplicitHandwrittenQuery(search)
                        ? `Handwritten Notes (${remote.matchedMaterials!.length})`
                        : `Matching Materials (${remote.matchedMaterials!.length})`}
                  </Text>
                  {remote.matchedMaterials!.map((item) => renderMaterialRow(item, 'search-mat', true))}
                  {records.length > 0 && (
                    <Text style={[s.heading, { color: palette.text }]}>Matching Subjects</Text>
                  )}
                </View>
              ) : !isDashboard && isBrowseTab && materialsView && showMaterialStyleFilter ? (
                <View style={s.flowList}>
                  <Text style={[s.muted, { color: palette.muted }]}>
                    {notesStyle === 'all'
                      ? 'Showing all available files.'
                      : 'Tap the selected filter again to show all files.'}
                  </Text>
                </View>
              ) : null}
              </>}
            </>}
            ListEmptyComponent={
              hideFlatListItems ||
              (!materialsView &&
                browseStep === 'subjects' &&
                remote.scope === scope &&
                (remote.matchedMaterials?.length ?? 0) > 0) ? null : isFetchingScope ? (
                section === 'pyq' ? (
                  <View style={{ padding: 28, alignItems: 'center' }}>
                    <LoadingIndicator accessibilityLabel="Loading question papers" color={palette.accent} />
                  </View>
                ) : <SkeletonList count={4} palette={palette} />
              ) : tab === 'downloads' ? (
                <View style={[s.libEmptyCard, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
                  <View style={[s.libEmptyIcon, { backgroundColor: palette.bannerBg }]}>
                    {libTab === 'saved' ? (
                      <BookmarkIcon color={palette.accentStrong} size={22} />
                    ) : (
                      <DownloadIcon color={palette.accentStrong} size={22} />
                    )}
                  </View>
                  <Text style={[s.libEmptyTitle, { color: palette.text }]}>
                    {!owner
                      ? libTab === 'saved'
                        ? 'Save notes to your Library'
                        : 'Download PDFs for offline study'
                      : libTab === 'saved'
                        ? 'No saved files yet'
                        : 'No offline downloads yet'}
                  </Text>
                  <Text style={[s.muted, { color: palette.muted, textAlign: 'center' }]}>
                    {!owner
                      ? libTab === 'saved'
                        ? 'Create a free account to bookmark notes, PYQs, and syllabuses across sessions.'
                        : 'Create a free account to save PDFs privately for offline reading.'
                      : libTab === 'saved'
                        ? 'Tap the bookmark icon on any file to keep it handy here.'
                        : 'Browse study materials and tap Download to read offline.'}
                  </Text>
                  {!owner ? (
                    <Action
                      label="Sign in free"
                      shape="pill"
                      theme={prefs.theme}
                      onPress={() => onSignIn(libTab === 'saved' ? GUEST_REASON_NOTES : GUEST_REASON_OFFLINE)}
                    />
                  ) : (
                    <Action
                      label="Browse Notes"
                      shape="pill"
                      theme={prefs.theme}
                      onPress={() => handleTabSelect('search')}
                    />
                  )}
                </View>
              ) : (
                <View style={[s.emptyDashed, { backgroundColor: palette.card, borderColor: palette.line, gap: 10 }]}>
                  <Text style={[s.muted, { color: palette.muted, textAlign: 'center' }]}>
                    {syllabusView
                      ? search ? 'No syllabus PDFs match your search.' : 'No syllabus PDFs are available right now. Try the official syllabus website.'
                      : showMaterialStyleFilter && notesStyle !== 'all'
                        ? `No ${notesStyle === 'one-shot' ? 'One Shot' : notesStyle === 'handwritten' ? 'Handwritten' : 'matching'} notes found for this subject yet.`
                        : selectedSource
                          ? `No ${section ? SECTION_META[section].title.toLowerCase() : 'materials'} found for ${selectedSource}${browseYear && browseYear !== 'all' ? ` in ${YEAR_LABELS[browseYear]}` : ''} yet.`
                          : 'No matching subjects or materials yet. Try another year/semester or search query.'}
                  </Text>
                  {syllabusView && online && (
                    <Action label="Refresh" shape="pill" secondary theme={prefs.theme} onPress={() => setRevision(value => value + 1)} />
                  )}
                  {isBrowseTab && hasActiveFilters && (
                    <Action
                      label="Reset Filters"
                      shape="pill"
                      theme={prefs.theme}
                      onPress={clearAllFilters}
                    />
                  )}
                  {isBrowseTab && browseStep === 'subjects' && selectedSource && (
                    <View style={s.emptyActions}>
                      <Action
                        label="Choose year"
                        secondary
                        theme={prefs.theme}
                        onPress={openYearList}
                      />
                      <Action
                        label="Other educators"
                        secondary
                        theme={prefs.theme}
                        onPress={() => {
                          setBrowse((prev) => ({
                            ...prev,
                            step: 'sources',
                            selectedSource: null,
                            semester: null,
                            subject: null
                          }));
                          setNotesStyle('all');
                          setPage(1);
                        }}
                      />
                    </View>
                  )}
                </View>
              )
            }
            ListFooterComponent={
              hideFlatListItems ? null : tab === 'downloads' ? (
                <Text style={[s.privateNote, { color: palette.muted }]}>
                  {displaySize(totalSavedBytes)} stored offline · Only inside this app
                </Text>
              ) : remote.scope !== scope ? null : materialsView ? (
                loadingMore ? (
                  <View style={s.pagination}>
                    <LoadingIndicator accessibilityLabel="Loading more files" color={palette.accent} />
                  </View>
                ) : browsePageBounds(remote.loadedThrough, remote.total).canGoForward ? (
                  <View style={s.pagination}>
                    <IconButton label="Load more files" palette={palette} disabled={busy || loading} onPress={loadMoreMaterials}
                      icon={color => <ChevronIcon direction="down" color={color} />} />
                  </View>
                ) : null
              ) : page > 1 || pageBounds.canGoForward ? (
                <View style={s.pagination}>
                  <IconButton label="Previous page" palette={palette} disabled={busy || loading || !pageBounds.canGoBack}
                    onPress={() => setPage(page - 1)} icon={color => <ChevronIcon direction="left" color={color} />} />
                  <Text accessibilityLabel={`Page ${page} of ${pageBounds.lastPage}`} style={[s.muted, { color: palette.muted }]}>
                    {page} / {pageBounds.lastPage}
                  </Text>
                  <IconButton label="Next page" palette={palette} disabled={busy || loading || !pageBounds.canGoForward}
                    onPress={() => setPage(page + 1)} icon={color => <ChevronIcon direction="right" color={color} />} />
                </View>
              ) : null
            }
            renderItem={({ item }) => {
              if (isBrowseTab && !materialsView) {
                return (
                  <SubjectCard
                    value={item as Subject}
                    isPyq={section === 'pyq'}
                    palette={palette}
                    onSelect={handleSelectSubject}
                  />
                );
              }

              const localDoc = 'material' in item ? item : null;
              const material = localDoc ? localDoc.material : (item as Material);
              const stored = storedKeys.has(`${material._id}:${material.contentHash}`);
              return (
                <MaterialCard
                  compact={isBrowseTab}
                  material={material}
                  subjectName={material.subjectName || (isBrowseTab ? subject?.name : undefined)}
                  subjectCode={material.subjectCode || (isBrowseTab ? subject?.code : undefined)}
                  subjectShortName={isBrowseTab ? subject?.shortName : undefined}
                  inSubjectView={isBrowseTab && materialsView && Boolean(subject)}
                  localDoc={localDoc}
                  stored={stored}
                  saved={savedKeys.has(`${material._id}:${material.contentHash}`)}
                  saving={savingIds.has(material._id)}
                  readingProgress={readingProgressById.get(material._id)}
                  owner={owner}
                  online={online}
                  busy={busy}
                  showRemove={tab === 'downloads' && libTab === 'downloaded'}
                  showBookmarkStats={!!localDoc && libTab === 'saved'}
                  palette={palette}
                  onOpen={open}
                  onDownload={downloadMaterial}
                  onShare={shareMaterial}
                  onSetSaved={setMaterialSaved}
                  onRemove={remove}
                  onInspect={setInspectedMaterial}
                />
              );
            }}
          />
          </View>
        </FadeSlideIn>
      )}

        <GlassTabBar tabs={tabs} activeKey={tab} onSelect={handleTabSelect} onProfileMenu={openAccountMenu} theme={prefs.theme} settingsTabRef={settingsTabRef} />
        <TransferProgressPill theme={prefs.theme} bottomOffset={dockClearance + 10} />
      </SafeAreaView>

      <Modal visible={accountMenuOpen} transparent animationType="fade" onRequestClose={() => setAccountMenuOpen(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', padding: 20, paddingBottom: insets.bottom + 90 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close account options"
            onPress={() => setAccountMenuOpen(false)}
            style={[StyleSheet.absoluteFillObject, { backgroundColor: palette.overlay }]}
          />
          <View
            accessibilityViewIsModal
            style={[
              s.quickMenuCard,
              {
                backgroundColor: palette.card,
                borderColor: palette.line
              }
            ]}
          >
            <View style={s.quickMenuHeader}>
              <AccountAvatar id={vectorAvatar} photo={avatarPhoto} initial={avatarInitial} size={40} background={palette.ink} color={palette.inkText} />
              <View style={s.grow}>
                <Text numberOfLines={1} accessibilityRole="header" style={[s.setRowTitle, { color: palette.text, fontWeight: '800' }]}>
                  {prefs.displayName || accountName}
                </Text>
                <Text numberOfLines={1} style={[s.setRowCopy, { color: palette.muted, marginTop: 1 }]}>
                  {owner ? accountEmail : `Guest · ${profileSummary}`}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close menu"
                hitSlop={6}
                onPress={() => setAccountMenuOpen(false)}
                style={({ pressed }) => [
                  s.quickMenuCloseBtn,
                  { backgroundColor: palette.cardAlt },
                  pressed && { opacity: 0.72 }
                ]}
              >
                <CloseIcon color={palette.muted} size={15} />
              </Pressable>
            </View>

            <View style={[s.quickMenuActions, { borderTopColor: palette.lineSoft, borderBottomColor: palette.lineSoft }]}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  const nextMode = prefs.theme === 'dark' ? 'light' : 'dark';
                  void Haptics.selectionAsync().catch(() => {});
                  onUpdatePref('theme', nextMode);
                  setAccountMenuOpen(false);
                }}
                style={({ pressed }) => [s.quickMenuRow, pressed && { opacity: 0.72 }]}
              >
                {prefs.theme === 'dark'
                  ? <SunIcon color="#FBBF24" size={17} />
                  : <MoonIcon color="#7C3AED" size={17} />}
                <Text style={[s.quickMenuRowText, { color: palette.text }]}>
                  {`Switch to ${prefs.theme === 'dark' ? 'Light' : 'AMOLED Dark'} mode`}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setAccountMenuOpen(false);
                  setEditingProfile(true);
                }}
                style={({ pressed }) => [
                  s.quickMenuRow,
                  { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.lineSoft },
                  pressed && { opacity: 0.72 }
                ]}
              >
                <PenToolIcon color={palette.accentStrong} size={17} />
                <Text style={[s.quickMenuRowText, { color: palette.text }]}>Edit study profile</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                disabled={busy || !avatarReady}
                onPress={() => {
                  setAccountMenuOpen(false);
                  openAvatarPicker();
                }}
                style={({ pressed }) => [
                  s.quickMenuRow,
                  { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.lineSoft },
                  pressed && { opacity: 0.72 }
                ]}
              >
                <VerifiedBadgeIcon color={palette.greenInk} size={17} />
                <Text style={[s.quickMenuRowText, { color: palette.text }]}>Change avatar</Text>
              </Pressable>
            </View>

            <View style={s.quickMenuFooter}>
              {owner ? <>
                {onChangePassword && (
                  <Action
                    label="Change password"
                    shape="pill"
                    secondary
                    theme={prefs.theme}
                    disabled={busy}
                    onPress={() => { setAccountMenuOpen(false); onChangePassword(); }}
                  />
                )}
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => { setAccountMenuOpen(false); signOut(); }}
                  style={({ pressed }) => [
                    s.quickMenuDangerBtn,
                    {
                      backgroundColor: palette.mode === 'dark' ? 'rgba(239, 68, 68, 0.16)' : 'rgba(220, 38, 38, 0.09)',
                      borderColor: palette.mode === 'dark' ? 'rgba(239, 68, 68, 0.32)' : 'rgba(220, 38, 38, 0.20)'
                    },
                    pressed && { opacity: 0.78 }
                  ]}
                >
                  <Text style={s.quickMenuDangerText}>Sign out</Text>
                </Pressable>
              </> : <>
                <Action label="Log in" shape="pill" theme={prefs.theme} onPress={() => { setAccountMenuOpen(false); onSignIn(); }} />
                <Action
                  label="Create free account"
                  shape="pill"
                  secondary
                  theme={prefs.theme}
                  onPress={() => {
                    setAccountMenuOpen(false);
                    if (onCreateAccount) onCreateAccount();
                    else onSignIn();
                  }}
                />
              </>}
            </View>
          </View>
        </View>
      </Modal>

      <FilterBottomSheet
        visible={filterSheetOpen}
        theme={prefs.theme}
        values={{
          browseYear: browseYear || 'all',
          semester,
          selectedSource,
          category: section || '',
          noteStyle: notesStyle === 'one-shot' || notesStyle === 'handwritten' ? notesStyle : 'all',
          sort: materialSort
        }}
        showEducator={showEducatorFilter}
        showCategory={tab === 'search' || !section}
        showNoteStyle={showMaterialStyleFilter}
        showSort={materialsView}
        educatorOptions={educatorOptions}
        onApply={(next: FilterDraftValues) => {
          setBrowse((prev) => {
            const nextSection = (next.category || null) as MaterialSection | null;
            const nextBranch =
              next.browseYear === '3' || next.browseYear === '4' ? prev.branch : undefined;
            if (next.category === 'syllabus') {
              return {
                ...prev,
                browseYear: next.browseYear,
                branch: nextBranch,
                semester: next.semester,
                section: 'syllabus',
                step: 'materials',
                subject: null,
                selectedSource: null
              };
            }
            const leavingSyllabusMaterials =
              prev.step === 'materials' && !prev.subject && next.category !== 'syllabus';
            if (next.category === 'pyq') {
              const nextStep = leavingSyllabusMaterials
                ? next.browseYear && next.browseYear !== 'all'
                  ? 'subjects'
                  : 'years'
                : prev.step === 'sources'
                  ? next.browseYear && next.browseYear !== 'all'
                    ? 'subjects'
                    : 'years'
                  : prev.step === 'subject-sources'
                    ? 'materials'
                    : prev.step;
              return {
                ...prev,
                browseYear: next.browseYear,
                branch: nextBranch,
                semester: next.semester,
                section: 'pyq',
                step: nextStep,
                selectedSource: null
              };
            }
            const nextStep = leavingSyllabusMaterials
              ? next.selectedSource
                ? 'subjects'
                : next.browseYear && next.browseYear !== 'all'
                  ? 'subjects'
                  : 'sources'
              : prev.step;
            return {
              ...prev,
              browseYear: next.browseYear,
              branch: nextBranch,
              semester: next.semester,
              section: nextSection,
              step: nextStep,
              selectedSource: next.selectedSource
            };
          });
          setNotesStyle(next.noteStyle);
          setMaterialSort(next.sort);
          setPage(1);
        }}
        onResetToProfile={() => {
          clearAllFilters();
          setMaterialSort('default');
          setPage(1);
        }}
        onClose={() => setFilterSheetOpen(false)}
      />

      <CustomizeFeedSheet
        visible={customizeFeedOpen}
        theme={prefs.theme}
        prefs={prefs}
        branchOptions={BRANCH_OPTIONS}
        semesterOptions={profileSemesterOptions}
        educatorOptions={profileEducatorOptions}
        typeOptions={profileTypeOptions}
        availableElectives={availableElectives}
        electives={electives}
        onUpdatePref={(key, value) => {
          onUpdatePref(key, value);
          if (key === 'year' && typeof value === 'string' && value) {
            pruneElectivesForYear(value);
          }
        }}
        onToggleElective={toggleElective}
        onClearElectives={() => {
          setElectives([]);
          void saveElectives([]);
        }}
        onClose={() => setCustomizeFeedOpen(false)}
      />

      <Modal visible={editingProfile} animationType="slide" onRequestClose={() => setEditingProfile(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: palette.panel }}>
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          >
            <View style={s.header}>
              <View style={s.grow}>
                <Text style={[s.title, { color: palette.text }]}>Edit profile</Text>
                <Text style={[s.setRowCopy, { color: palette.muted, marginTop: 1 }]}>Saves automatically</Text>
              </View>
              <Action label="Done" shape="pill" theme={prefs.theme} onPress={() => setEditingProfile(false)} />
            </View>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={[s.profileBody, { paddingBottom: 36 }]}>
              <Text style={[s.profileSectionLabel, { color: palette.faint }]}>IDENTITY</Text>
              <View style={[s.formCard, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Edit profile avatar"
                  disabled={busy || !avatarReady}
                  onPress={openAvatarPicker}
                  style={({ pressed }) => [s.row, { alignItems: 'center', gap: 14 }, pressed && { opacity: 0.82 }]}
                >
                  <View style={s.avatarBadgeWrap}>
                    <AccountAvatar id={vectorAvatar} photo={avatarPhoto} initial={avatarInitial} size={62} background={palette.ink} color={palette.inkText} />
                    <View style={[s.avatarEditBadge, { backgroundColor: palette.ink, borderColor: palette.card }]}>
                      <Text style={[s.avatarEditBadgeText, { color: palette.inkText }]}>✎</Text>
                    </View>
                  </View>
                  <View style={s.grow}>
                    <Text style={[s.setRowTitle, { color: palette.text }]}>{prefs.displayName || accountName}</Text>
                    <Text style={[s.setRowCopy, { color: palette.muted }]}>
                      {owner ? 'Tap avatar to customize' : 'Tap avatar · Sign in to save across sessions'}
                    </Text>
                  </View>
                </Pressable>

                <View style={s.formField}>
                  <Text style={[s.fieldLabel, { color: palette.faint }]}>DISPLAY NAME</Text>
                  <View
                    style={[
                      s.displayNameWrap,
                      {
                        backgroundColor: palette.panel,
                        borderColor: palette.line
                      }
                    ]}
                  >
                    <TextInput
                      accessibilityLabel="Display name"
                      maxLength={40}
                      placeholder={accountName || 'Your name'}
                      placeholderTextColor={palette.faint}
                      value={prefs.displayName}
                      onChangeText={(value) => onUpdatePref('displayName', value)}
                      style={[s.displayNameInput, { color: palette.text }]}
                    />
                    {prefs.displayName.length > 0 && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Clear display name"
                        hitSlop={6}
                        onPress={() => onUpdatePref('displayName', '')}
                        style={({ pressed }) => [
                          s.displayNameClearBtn,
                          { backgroundColor: palette.cardAlt },
                          pressed && { opacity: 0.7 }
                        ]}
                      >
                        <Text style={[s.displayNameClearText, { color: palette.muted }]}>×</Text>
                      </Pressable>
                    )}
                  </View>
                  <Text style={[s.displayNameHelper, { color: palette.faint }]}>
                    {`Shown as “Namaste, ${firstName}” on Home`}
                  </Text>
                </View>
              </View>

              <Text style={[s.profileSectionLabel, { color: palette.faint }]}>ACADEMIC SETUP</Text>
              <View style={[s.formCard, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
                <View style={s.formField}>
                  <Text style={[s.fieldLabel, { color: palette.faint }]}>ACADEMIC YEAR</Text>
                  <View style={s.segRow}>
                    {(['1', '2', '3', '4'] as const).map((yr) => {
                      const active = prefs.year === yr;
                      return (
                        <Pressable
                          key={yr}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          onPress={() => {
                            onUpdatePref('year', yr);
                            pruneElectivesForYear(yr);
                            if (prefs.semester !== null && !yearSemesters(yr).includes(prefs.semester)) {
                              onUpdatePref('semester', null);
                            }
                            setBrowse((prev) => ({ ...prev, browseYear: yr, semester: null }));
                          }}
                          style={[
                            s.segBtn,
                            {
                              backgroundColor: active ? palette.ink : palette.panel,
                              borderColor: active ? palette.ink : palette.line
                            }
                          ]}
                        >
                          <Text style={[s.segBtnText, { color: active ? palette.inkText : palette.muted }]}>
                            {YEAR_LABELS[yr]}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <Pressable
                    accessibilityRole="switch"
                    accessibilityState={{ checked: prefs.year === '' }}
                    onPress={() => {
                      if (prefs.year === '') {
                        onUpdatePref('year', '1');
                        setBrowse((prev) => ({ ...prev, browseYear: '1', semester: null }));
                      } else {
                        onUpdatePref('year', '');
                        onUpdatePref('semester', null);
                        setBrowse((prev) => ({ ...prev, browseYear: null, semester: null }));
                      }
                    }}
                    style={[
                      s.toggleRow,
                      {
                        backgroundColor: palette.panel,
                        borderColor: prefs.year === '' ? palette.ink : palette.line
                      }
                    ]}
                  >
                    <Text style={[s.toggleRowText, { color: palette.text }]}>Ask year every time in Browse</Text>
                    <View
                      style={[
                        s.toggleTrack,
                        { backgroundColor: prefs.year === '' ? palette.ink : palette.cardAlt }
                      ]}
                    >
                      <View
                        style={[
                          s.toggleThumb,
                          {
                            backgroundColor: prefs.year === '' ? palette.inkText : palette.muted,
                            alignSelf: prefs.year === '' ? 'flex-end' : 'flex-start'
                          }
                        ]}
                      />
                    </View>
                  </Pressable>
                </View>

                <View style={s.formField}>
                  <DropdownField
                    label="Branch"
                    value={prefs.branch}
                    options={BRANCH_OPTIONS.map((item) => ({ value: item.value, label: item.label }))}
                    palette={palette}
                    onSelect={(value) => onUpdatePref('branch', value)}
                  />
                </View>

                <View style={s.formField}>
                  <DropdownField
                    label="Preferred Semester"
                    value={prefs.semester === null ? '' : String(prefs.semester)}
                    options={profileSemesterOptions}
                    palette={palette}
                    onSelect={(value) => onUpdatePref('semester', value ? Number(value) : null)}
                  />
                </View>
              </View>

              <Text style={[s.profileSectionLabel, { color: palette.faint }]}>STUDY FEED &amp; ELECTIVES</Text>
              <View style={[s.formCard, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
                <View style={s.formField}>
                  <DropdownField
                    label="Preferred Educator"
                    value={prefs.preferredSource}
                    options={profileEducatorOptions}
                    palette={palette}
                    onSelect={(value) => onUpdatePref('preferredSource', value)}
                  />
                </View>

                <View style={s.formField}>
                  <DropdownField
                    label="Preferred Study Focus"
                    value={prefs.preferredType}
                    options={profileTypeOptions}
                    palette={palette}
                    onSelect={(value) => onUpdatePref('preferredType', (value || 'all') as PreferredMaterialType)}
                  />
                </View>

                {availableElectives.length > 0 && (
                  <View style={s.formField}>
                    <View style={s.electiveHeaderRow}>
                      <Text style={[s.fieldLabel, { color: palette.faint }]}>
                        ELECTIVE SUBJECTS {electives.length > 0 ? `(${electives.length})` : '(OPTIONAL)'}
                      </Text>
                      {electives.length > 0 && (
                        <Pressable
                          accessibilityRole="button"
                          hitSlop={6}
                          onPress={() => {
                            setElectives([]);
                            void saveElectives([]);
                          }}
                        >
                          <Text style={[s.electiveClearText, { color: palette.accentStrong }]}>Clear</Text>
                        </Pressable>
                      )}
                    </View>
                    <View style={s.electivesWrap}>
                      {availableElectives.map((subj) => {
                        const code = subj.code.toUpperCase();
                        const active = electives.includes(code);
                        const shortLabel = formatSubjectShortName(subj, subj.semester) || subj.name;
                        return (
                          <Pressable
                            key={subj.code}
                            accessibilityRole="button"
                            accessibilityState={{ selected: active }}
                            onPress={() => toggleElective(code)}
                            style={[
                              s.electiveChip,
                              {
                                backgroundColor: active ? palette.ink : palette.panel,
                                borderColor: active ? palette.ink : palette.line
                              }
                            ]}
                          >
                            <Text
                              numberOfLines={1}
                              style={[s.electiveChipText, { color: active ? palette.inkText : palette.text }]}
                            >
                              {`${active ? '✓ ' : ''}${subj.code}${shortLabel && shortLabel !== subj.name ? ` · ${shortLabel}` : ''}`}
                            </Text>
                            <Text
                              numberOfLines={1}
                              style={[
                                s.electiveChipSub,
                                { color: active ? 'rgba(255, 255, 255, 0.78)' : palette.muted }
                              ]}
                            >
                              {subj.name}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                )}

                <View
                  style={[
                    s.feedPreviewBox,
                    {
                      backgroundColor: palette.panel,
                      borderColor: palette.line
                    }
                  ]}
                >
                  <Text style={[s.feedPreviewLabel, { color: palette.faint }]}>Home feed preview</Text>
                  <Text numberOfLines={2} style={[s.feedPreviewValue, { color: palette.text }]}>
                    {profileSummary}
                  </Text>
                </View>

                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => {});
                    onUpdatePref('year', '3');
                    onUpdatePref('semester', null);
                    onUpdatePref('branch', 'CSE');
                    onUpdatePref('preferredSource', '');
                    onUpdatePref('preferredType', 'all');
                    setElectives([]);
                    void saveElectives([]);
                    setBrowse((prev) => ({ ...prev, browseYear: '3', semester: null }));
                  }}
                  style={({ pressed }) => [
                    s.resetPrefsBtn,
                    {
                      backgroundColor: palette.panel,
                      borderColor: palette.line
                    },
                    pressed && { opacity: 0.78 }
                  ]}
                >
                  <Text style={[s.resetPrefsBtnText, { color: palette.muted }]}>Reset study preferences</Text>
                </Pressable>

                <Text style={[s.muted, { color: palette.muted }]}>
                  Academic year, semester, branch, educator, and elective preferences customize Relevant for You on Home and prefill Browse filters.
                </Text>
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
          {avatarPickerModal}
        </SafeAreaView>
      </Modal>

      {!editingProfile && avatarPickerModal}

      <Modal
        visible={Boolean(confirmDialog)}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmDialog(null)}
      >
        <View style={s.inspectWrap}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss dialog"
            onPress={() => setConfirmDialog(null)}
            style={[s.inspectBackdrop, { backgroundColor: palette.overlay }]}
          />
          {confirmDialog && (
            <View style={[s.inspectCard, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
              <Text style={[s.heading, { color: palette.text, marginTop: 0 }]}>{confirmDialog.title}</Text>
              <Text style={[s.muted, { color: palette.muted }]}>{confirmDialog.message}</Text>
              <View style={s.row}>
                <Action label="Cancel" secondary theme={prefs.theme} onPress={() => setConfirmDialog(null)} />
                <Action
                  label={confirmDialog.confirmLabel}
                  destructive={confirmDialog.destructive}
                  theme={prefs.theme}
                  onPress={() => {
                    const action = confirmDialog.onConfirm;
                    setConfirmDialog(null);
                    action();
                  }}
                />
              </View>
            </View>
          )}
        </View>
      </Modal>

      <Modal
        visible={Boolean(inspectedMaterial)}
        transparent
        animationType="fade"
        onRequestClose={() => setInspectedMaterial(null)}
      >
        <View style={s.inspectWrap}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close full file name popup"
            onPress={() => setInspectedMaterial(null)}
            style={[s.inspectBackdrop, { backgroundColor: palette.overlay }]}
          />
          {inspectedMaterial && (
            <View style={[s.inspectCard, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
              <Text style={[s.fieldLabel, { color: palette.faint }]}>FULL FILE NAME</Text>
              <Text selectable style={[s.inspectTitle, { color: palette.text }]}>
                {formatFullMaterialName(inspectedMaterial)}
              </Text>
              <Text style={[s.muted, { color: palette.muted }]}>
                Educator: {inspectedMaterial.source} · Sem {inspectedMaterial.semester} · {displaySize(inspectedMaterial.size)}
                {inspectedMaterial.pageCount ? ` · ${formatPageCount(inspectedMaterial.pageCount)}` : ''}
              </Text>
              <View style={s.row}>
                <Action
                  label="Open PDF"
                  theme={prefs.theme}
                  onPress={() => {
                    const target = inspectedMaterial;
                    setInspectedMaterial(null);
                    open(target);
                  }}
                />
                <Action
                  label="Close"
                  secondary
                  theme={prefs.theme}
                  onPress={() => setInspectedMaterial(null)}
                />
              </View>
            </View>
          )}
        </View>
      </Modal>

      <Modal
        visible={showSubjectSyllabusModal && Boolean(subject && subjectSyllabusUnits)}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSubjectSyllabusModal(false)}
      >
        <View style={s.inspectWrap}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close subject syllabus"
            onPress={() => setShowSubjectSyllabusModal(false)}
            style={[s.inspectBackdrop, { backgroundColor: palette.overlay }]}
          />
          {subject && subjectSyllabusUnits && (
            <View style={[s.inspectCard, { backgroundColor: palette.card, borderColor: palette.lineSoft, maxHeight: '82%' }]}>
              <Text style={[s.fieldLabel, { color: palette.faint }]}>
                SYLLABUS · {subject.code} · SEM {subject.semester}
              </Text>
              <Text style={[s.inspectTitle, { color: palette.text }]}>{subject.name}</Text>
              <ScrollView style={{ maxHeight: 320 }} contentContainerStyle={{ gap: 8 }}>
                {Object.entries(subjectSyllabusUnits).map(([unitNum, unitTitle]) => (
                  <View
                    key={unitNum}
                    style={{
                      borderWidth: 1,
                      borderColor: palette.lineSoft,
                      backgroundColor: palette.cardAlt,
                      borderRadius: 12,
                      paddingHorizontal: 12,
                      paddingVertical: 9,
                      gap: 2
                    }}
                  >
                    <Text style={[s.fieldLabel, { color: palette.accentStrong }]}>UNIT {unitNum}</Text>
                    <Text style={[s.muted, { color: palette.text, lineHeight: 19 }]}>{unitTitle}</Text>
                  </View>
                ))}
              </ScrollView>
              <View style={s.row}>
                <Action
                  label="Year Syllabus PDFs"
                  theme={prefs.theme}
                  onPress={() => {
                    setShowSubjectSyllabusModal(false);
                    openSection('syllabus');
                  }}
                />
                <Action
                  label="Close"
                  secondary
                  theme={prefs.theme}
                  onPress={() => setShowSubjectSyllabusModal(false)}
                />
              </View>
            </View>
          )}
        </View>
      </Modal>

      {!!notice && !reader && !openingPdf && (
        <View pointerEvents="box-none" style={[s.toastWrap, { bottom: dockClearance + 10 }]}>
          <Pressable
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            onPress={() => setNotice('')}
            style={[
              s.toastCard,
              {
                backgroundColor: palette.mode === 'dark' ? palette.cardAlt : palette.ink,
                borderColor: palette.lineSoft
              }
            ]}
          >
            <InfoCircleIcon color={palette.mode === 'dark' ? palette.accent : palette.inkText} size={17} />
            <Text
              numberOfLines={3}
              style={[s.toastText, { color: palette.mode === 'dark' ? palette.text : palette.inkText }]}
            >
              {notice}
            </Text>
            <CloseIcon color={palette.mode === 'dark' ? palette.muted : palette.inkText} size={14} />
          </Pressable>
        </View>
      )}

      <ContextPickerModal
        visible={contextPicker === 'year'}
        title="Academic Year"
        subtitle="Personalize your Home feed and Browse defaults."
        options={homeYearPickerOptions}
        selected={prefs.year}
        theme={prefs.theme}
        onSelect={(nextYear) => {
          onUpdatePref('year', nextYear);
          if (nextYear) {
            pruneElectivesForYear(nextYear);
          }
          if (prefs.semester !== null && (!nextYear || !yearSemesters(nextYear).includes(prefs.semester))) {
            onUpdatePref('semester', null);
          }
        }}
        onClose={() => setContextPicker(null)}
      />

      <ContextPickerModal
        visible={contextPicker === 'semester'}
        title="Semester"
        subtitle={prefs.year ? `Choose a semester in ${YEAR_LABELS[prefs.year]}.` : 'Choose any B.Tech semester.'}
        options={homeSemesterPickerOptions}
        selected={prefs.semester === null ? '' : String(prefs.semester)}
        theme={prefs.theme}
        onSelect={(nextSem) => {
          onUpdatePref('semester', nextSem ? Number(nextSem) : null);
        }}
        onClose={() => setContextPicker(null)}
      />

      <ContextPickerModal
        visible={contextPicker === 'branch'}
        title="Branch"
        subtitle="Personalize subjects and recommendations for your branch."
        options={homeBranchPickerOptions}
        selected={prefs.branch}
        theme={prefs.theme}
        onSelect={(nextBranch) => {
          onUpdatePref('branch', nextBranch);
        }}
        onClose={() => setContextPicker(null)}
      />

      {openingPdf && (() => {
        const pct = Math.round(Math.max(0, Math.min(1, pyqTransferFraction)) * 100);
        return (
          <View style={[StyleSheet.absoluteFillObject, s.openingOverlay, { backgroundColor: palette.overlay }]}>
            <View style={[s.openingCard, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
              <LoadingIndicator accessibilityLabel="Opening PDF" color={palette.accent} />
              {openingMaterial ? (
                <>
                  <Text numberOfLines={2} style={[s.openingTitle, { color: palette.text }]}>
                    {formatSimpleMaterialTitle(openingMaterial)}
                  </Text>
                  <Text numberOfLines={1} style={[s.openingSubtitle, { color: palette.muted }]}>
                    {[openingMaterial.source, openingMaterial.size ? displaySize(openingMaterial.size) : '']
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </>
              ) : (
                <Text style={[s.openingTitle, { color: palette.text }]}>Opening PDF…</Text>
              )}
              <View style={s.openingProgressWrap}>
                <View style={[s.openingProgressTrack, { backgroundColor: palette.cardAlt }]}>
                  <View style={[s.openingProgressFill, { width: `${pct}%`, backgroundColor: palette.accent }]} />
                </View>
                <Text style={[s.openingPct, { color: palette.text }]}>{`${pct}%`}</Text>
              </View>
              <Action label="Cancel download" shape="pill" secondary theme={prefs.theme} onPress={cancelActiveTransfer} />
            </View>
          </View>
        );
      })()}
      {reader && (
        <View style={s.readerOverlay}>
          {reader.path === null ? (
            <GuestPyqPreview
              owner={readerOwner}
              material={reader.material}
              theme={prefs.theme}
              onClose={closeReader}
              onRequireSignIn={() => onSignIn(GUEST_REASON_PYQ)}
              onDownload={() => transferPyq(reader.material, 'download')}
              onChatGpt={() => transferPyq(reader.material, 'chatgpt')}
              busy={pyqTransferBusy && !openingPdf}
              fraction={pyqTransferFraction}
              notice={notice}
              onCancel={cancelActiveTransfer}
            />
          ) : <ReaderScreen
            owner={readerOwner}
            material={reader.material}
            path={reader.path}
            online={online}
            canSaveOffline={Boolean(owner)}
            onRequireSignIn={(savedPosition) => {
              const reason = reader.material.type === 'pyq' ? GUEST_REASON_PYQ : GUEST_REASON_NOTES;
              closeReader(savedPosition);
              onSignIn(reason);
            }}
            appTheme={prefs.theme}
            onClose={closeReader}
          />}
        </View>
      )}
    </>
  );
}
const OfflineStateCard = React.memo(function OfflineStateCard({
  palette,
  theme,
  title,
  body,
  onOpenLibrary,
  onOpenCalculator
}: {
  palette: ThemePalette;
  theme: 'light' | 'dark';
  title: string;
  body: string;
  onOpenLibrary: () => void;
  onOpenCalculator?: () => void;
}) {
  return (
    <View style={[s.offlineCard, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
      <View style={[s.offlinePill, { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }]}>
        <Text style={[s.offlinePillText, { color: palette.bannerText }]}>OFFLINE</Text>
      </View>
      <Text accessibilityRole="header" style={[s.offlineCardTitle, { color: palette.text }]}>
        {title}
      </Text>
      <Text style={[s.muted, { color: palette.muted }]}>{body}</Text>
      <View style={s.offlineActions}>
        <Action label="Open Library" theme={theme} onPress={onOpenLibrary} />
        {onOpenCalculator && (
          <Action label="SGPA Calculator" secondary theme={theme} onPress={onOpenCalculator} />
        )}
      </View>
    </View>
  );
});

const ThemeModeSwitch = React.memo(function ThemeModeSwitch({
  theme,
  palette,
  bg,
  style,
  onChange
}: {
  theme: 'light' | 'dark';
  palette: ThemePalette;
  bg: string;
  style?: StyleProp<ViewStyle>;
  onChange: (mode: 'light' | 'dark') => void;
}) {
  return (
    <View style={[s.themeSwitch, { backgroundColor: bg, borderColor: palette.lineSoft }, style]}>
      {(['light', 'dark'] as const).map((mode) => {
        const active = theme === mode;
        const iconColor = active ? palette.inkText : palette.muted;
        return (
          <Pressable
            key={mode}
            accessibilityRole="button"
            accessibilityLabel={`${mode === 'light' ? 'Light' : 'Dark'} theme`}
            accessibilityState={{ selected: active }}
            onPress={() => onChange(mode)}
            style={[s.themeSwitchBtn, active && { backgroundColor: palette.ink }]}
          >
            {mode === 'light' ? (
              <SunIcon color={iconColor} size={15} />
            ) : (
              <MoonIcon color={iconColor} size={15} />
            )}
          </Pressable>
        );
      })}
    </View>
  );
});

const ProfileSettingRow = React.memo(function ProfileSettingRow({
  icon,
  tileBg,
  badge,
  title,
  subtitle,
  divided = false,
  disabled = false,
  expanded,
  palette,
  onPress
}: {
  icon: React.ReactNode;
  tileBg?: string;
  badge?: string;
  title: string;
  subtitle: string;
  divided?: boolean;
  disabled?: boolean;
  expanded?: boolean;
  palette: ThemePalette;
  onPress: () => void;
}) {
  return (
    <>
      {divided && <View style={[s.setRowDivider, { backgroundColor: palette.lineSoft }]} />}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled, expanded }}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => [
          s.setRow,
          pressed && !disabled && { opacity: 0.78 }
        ]}
      >
        <View style={[s.tile, { backgroundColor: tileBg || palette.cardAlt }]}>{icon}</View>
        <View style={s.grow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <Text style={[s.setRowTitle, { color: palette.text, flexShrink: 1 }]} numberOfLines={1}>{title}</Text>
            {badge ? (
              <View style={[s.rowAccentBadge, { backgroundColor: palette.accent }]}>
                <Text style={s.rowAccentBadgeText}>{badge}</Text>
              </View>
            ) : null}
          </View>
          <Text style={[s.setRowCopy, { color: palette.muted }]}>{subtitle}</Text>
        </View>
        {expanded === true
          ? <ChevronIcon direction="down" color={palette.faint} size={16} />
          : <ChevronRightIcon color={palette.faint} size={16} />}
      </Pressable>
    </>
  );
});

const EducatorCard = React.memo(function EducatorCard({
  item,
  palette,
  onSelect
}: {
  item: EducatorCardItem;
  palette: ThemePalette;
  onSelect: (item: EducatorCardItem) => void;
}) {
  const initial = item.source.trim()[0]?.toUpperCase() || 'E';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => onSelect(item)}
      style={({ pressed }) => [
        s.card,
        { backgroundColor: palette.card, borderColor: palette.lineSoft },
        pressed && { opacity: 0.86, transform: [{ scale: 0.985 }] }
      ]}
    >
      <View style={s.itemRow}>
        <View style={[s.sourceDot, { backgroundColor: item.color }]}>
          <Text style={s.sourceDotText}>{initial}</Text>
        </View>
        <View style={s.grow}>
          <Text style={[s.cardTitle, { color: palette.text }]}>{item.source}</Text>
          <Text style={[s.muted, { color: palette.muted }]}>
            {item.materialCount > 0
              ? `${item.subjectCount > 0 ? `${item.subjectCount} ${item.subjectCount === 1 ? 'subject' : 'subjects'} · ` : ''}${item.materialCount} ${item.materialCount === 1 ? 'note' : 'notes'}`
              : item.subtitle}
          </Text>
        </View>
        <ChevronRightIcon color={palette.faint} size={16} />
      </View>
    </Pressable>
  );
});

const YearCard = React.memo(function YearCard({
  year,
  stats,
  palette,
  onSelect
}: {
  year: AcademicYear;
  stats?: { materials: number; subjects: number };
  palette: ThemePalette;
  onSelect: (year: AcademicYear) => void;
}) {
  const suffix = year === '1' ? 'st' : year === '2' ? 'nd' : year === '3' ? 'rd' : 'th';
  const countText =
    stats && stats.materials > 0
      ? `${stats.subjects} ${stats.subjects === 1 ? 'subject' : 'subjects'} · ${stats.materials} ${stats.materials === 1 ? 'file' : 'files'}`
      : stats
        ? 'No uploads yet'
        : YEAR_SEMESTER_RANGE[year];

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => onSelect(year)}
      style={({ pressed }) => [
        s.card,
        { backgroundColor: palette.card, borderColor: palette.lineSoft },
        pressed && { opacity: 0.86 }
      ]}
    >
      <View style={s.itemRow}>
        <View
          style={[
            s.thumbBadge,
            palette.mode === 'dark'
              ? { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }
              : { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }
          ]}
        >
          <Text style={[s.thumbText, { color: palette.mode === 'dark' ? palette.text : palette.accentStrong }]}>
            {year}
            {suffix}
          </Text>
        </View>
        <View style={s.grow}>
          <Text style={[s.cardTitle, { color: palette.text }]}>{YEAR_LABELS[year]}</Text>
          <Text style={[s.muted, { color: palette.muted }]}>
            {YEAR_SEMESTER_RANGE[year]} · {countText}
          </Text>
        </View>
        <ChevronRightIcon color={palette.faint} size={16} />
      </View>
    </Pressable>
  );
});

const SubjectCard = React.memo(function SubjectCard({
  value,
  isPyq = false,
  palette,
  onSelect
}: {
  value: Subject;
  isPyq?: boolean;
  palette: ThemePalette;
  onSelect: (value: Subject) => void;
}) {
  const shortName = formatSubjectShortName(value, value.semester);
  const count = typeof value.materialCount === 'number' ? value.materialCount : null;
  const countLabel = count !== null ? formatSubjectCountLabel(count, isPyq) : null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => onSelect(value)}
      style={({ pressed }) => [
        s.subjectCard,
        { backgroundColor: palette.card, borderColor: palette.lineSoft },
        pressed && { opacity: 0.84, transform: [{ scale: 0.985 }] }
      ]}
    >
      <View style={s.subjectRow}>
        <View
          style={[
            s.subjectSemBadge,
            palette.mode === 'dark'
              ? { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }
              : { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }
          ]}
        >
          <Text style={[s.thumbText, { color: palette.mode === 'dark' ? palette.text : palette.accentStrong }]}>
            SEM {value.semester}
          </Text>
        </View>
        <View style={s.grow}>
          <Text style={[s.subjectTitle, { color: palette.text }]}>{value.name}</Text>
          <View style={s.subjectMetaRow}>
            <Text style={[s.subjectMeta, { color: palette.muted }]}>
              {value.code}
            </Text>
            {shortName && (
              <View
                style={[
                  s.shortBadge,
                  palette.mode === 'dark'
                    ? { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }
                    : { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }
                ]}
              >
                <Text style={[s.shortBadgeText, { color: palette.mode === 'dark' ? palette.text : palette.accentStrong }]}>
                  {shortName}
                </Text>
              </View>
            )}
          </View>
        </View>
        {countLabel && (
          <View
            style={[
              s.subjectCountBadge,
              count && count > 0
                ? palette.mode === 'dark'
                  ? { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }
                  : { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }
                : { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }
            ]}
          >
            <Text
              style={[
                s.subjectCountText,
                {
                  color:
                    count && count > 0
                      ? palette.mode === 'dark' ? palette.text : palette.accentStrong
                      : palette.faint
                }
              ]}
            >
              {countLabel}
            </Text>
          </View>
        )}
        <ChevronRightIcon color={palette.faint} size={15} />
      </View>
    </Pressable>
  );
});

const MaterialCard = React.memo(function MaterialCard({
  material,
  compact = false,
  subjectName,
  subjectCode,
  subjectShortName,
  inSubjectView = false,
  localDoc,
  stored,
  saved,
  saving = false,
  readingProgress,
  owner,
  online,
  busy,
  showRemove,
  showBookmarkStats,
  palette,
  onOpen,
  onDownload,
  onShare,
  onSetSaved,
  onRemove,
  onInspect
}: {
  material: Material;
  compact?: boolean;
  subjectName?: string;
  subjectCode?: string;
  subjectShortName?: string;
  inSubjectView?: boolean;
  localDoc: LocalDocument | null;
  stored: boolean;
  saved: boolean;
  saving?: boolean;
  readingProgress?: ReadingProgressEntry;
  owner: string;
  online: boolean;
  busy: boolean;
  showRemove: boolean;
  showBookmarkStats: boolean;
  palette: ThemePalette;
  onOpen: (material: Material) => void;
  onDownload: (material: Material) => void;
  onShare: (material: Material) => void;
  onSetSaved: (material: Material, saved: boolean) => void;
  onRemove: (material: ReadableMaterial) => void;
  onInspect: (material: Material) => void;
}) {
  const freeForGuest = isGuestFreeMaterial(material);
  const badgeText = material.unit
    ? material.unit === 'ALL'
      ? 'ALL'
      : `U${material.unit}`
    : material.type.slice(0, 4).toUpperCase();
  const locked = !owner && !freeForGuest;
  const isPyq = material.type === 'pyq';
  const downloaded = stored && !isPyq;
  const displayTitle = formatSimpleMaterialTitle(material, {
    subjectName,
    subjectCode,
    subjectShortName,
    inSubjectView
  });
  const pageLabel = formatPageCount(material.pageCount);
  const syllabusYear = material.type === 'syllabus' ? syllabusYearForSemester(material.semester) : null;
  const badges = getMaterialStyleBadges(material, {
    hidePyqBadge: inSubjectView && material.type === 'pyq'
  });

  return (
    <View style={[s.materialRowCard, compact && s.relevantRow, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${displayTitle}`}
        accessibilityHint="Hold to view the full file name"
        disabled={busy}
        onPress={() => onOpen(material)}
        onLongPress={() => onInspect(material)}
        delayLongPress={320}
        style={({ pressed }) => [
          s.materialTapArea,
          pressed && !busy && { opacity: 0.76, transform: [{ scale: 0.985 }] }
        ]}
      >
        {!compact && <View
          style={[
            s.thumbBadge,
            freeForGuest && !owner
              ? { backgroundColor: 'rgba(22, 163, 74, 0.12)', borderColor: 'rgba(22, 163, 74, 0.35)' }
              : { backgroundColor: palette.cardAlt, borderColor: palette.line }
          ]}
        >
          <Text style={[s.thumbText, { color: freeForGuest && !owner ? palette.greenInk : palette.muted }]}>
            {badgeText}
          </Text>
        </View>}
        <View style={s.grow}>
          <Text numberOfLines={2} style={[s.materialTitle, compact && s.relevantTitle, { color: palette.text }]}>
            {displayTitle}
          </Text>
          <View style={s.materialMetaRow}>
            <Text numberOfLines={1} style={[s.materialMetaText, compact && s.relevantMetaText, { color: palette.muted }]}>
              {material.type === 'syllabus'
                ? `${syllabusYear ? `Year ${syllabusYear}` : 'Year unavailable'} · ${material.syllabusVersion} · `
                : compact && !inSubjectView ? `Sem ${material.semester} · ` : ''}
              {!inSubjectView && isPyq && material.paperCode ? `${material.paperCode} · ` : ''}
              {displaySize(material.size)}
              {pageLabel ? ` · ${pageLabel}` : ''}
              {localDoc && showBookmarkStats
                ? ` · P.${localDoc.page} · ${localDoc.bookmarkCount}★`
                : ''}
              {readingProgress ? (
                <Text style={{ color: palette.accentStrong, fontWeight: '700' }}>
                  {` · ${readingProgress.label}`}
                </Text>
              ) : null}
            </Text>
            {badges.map((badge) => {
              const styleColors =
                badge.kind === 'one-shot'
                  ? palette.mode === 'dark'
                    ? { bg: 'rgba(251, 191, 36, 0.14)', border: 'rgba(251, 191, 36, 0.35)', text: '#FBBF24' }
                    : { bg: 'rgba(217, 119, 6, 0.11)', border: 'rgba(217, 119, 6, 0.28)', text: '#D97706' }
                  : badge.kind === 'handwritten'
                    ? palette.mode === 'dark'
                      ? { bg: 'rgba(96, 165, 250, 0.14)', border: 'rgba(96, 165, 250, 0.35)', text: '#60A5FA' }
                      : { bg: 'rgba(37, 99, 235, 0.1)', border: 'rgba(37, 99, 235, 0.26)', text: '#2563EB' }
                    : palette.mode === 'dark'
                      ? { bg: 'rgba(74, 222, 128, 0.14)', border: 'rgba(74, 222, 128, 0.32)', text: palette.greenInk }
                      : { bg: 'rgba(22, 163, 74, 0.1)', border: 'rgba(22, 163, 74, 0.28)', text: palette.greenInk };
              return (
                <View
                  key={badge.kind}
                  style={[s.styleBadgePill, { backgroundColor: styleColors.bg, borderColor: styleColors.border }]}
                >
                  <Text style={[s.styleBadgeText, { color: styleColors.text }]}>{badge.label}</Text>
                </View>
              );
            })}
            {downloaded && !showRemove && (
              <View
                style={[
                  s.styleBadgePill,
                  {
                    backgroundColor: palette.mode === 'dark' ? 'rgba(74, 222, 128, 0.14)' : 'rgba(22, 163, 74, 0.10)',
                    borderColor: palette.mode === 'dark' ? 'rgba(74, 222, 128, 0.32)' : 'rgba(22, 163, 74, 0.28)'
                  }
                ]}
              >
                <Text style={[s.styleBadgeText, { color: palette.greenInk }]}>OFFLINE</Text>
              </View>
            )}
            {!owner && freeForGuest && (
              <View style={[s.freePill, { borderColor: palette.greenInk }]}>
                <Text style={[s.freePillText, { color: palette.greenInk }]}>FREE</Text>
              </View>
            )}
            {locked && <LockIcon color={palette.accentStrong} size={13} />}
          </View>
        </View>
      </Pressable>

      {showRemove ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Remove ${material.title} from downloads`}
          disabled={busy || saving}
          hitSlop={compact ? 6 : undefined}
          onPress={() => onRemove(readableMaterial(material))}
          style={({ pressed }) => [
            compact ? s.materialIconBtnCompact : s.materialIconBtn,
            { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
            (busy || saving) && { opacity: 0.45 },
            pressed && !busy && !saving && { opacity: 0.72 }
          ]}
        >
          <TrashIcon color={palette.danger} size={compact ? 16 : 18} />
        </Pressable>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isPyq
            ? `${owner || freeForGuest ? 'Download' : 'Sign in to download'} ${displayTitle} as a PDF`
            : downloaded ? `${material.title} downloaded` : saving ? `Downloading ${material.title}` : `Download ${material.title} for offline reading`}
          disabled={saving || downloaded || !online}
          hitSlop={compact ? 6 : undefined}
          onPress={() => onDownload(material)}
          style={({ pressed }) => [
            compact ? s.materialIconBtnCompact : s.materialIconBtn,
            downloaded
              ? { backgroundColor: 'rgba(22, 163, 74, 0.12)', borderColor: 'rgba(22, 163, 74, 0.32)' }
              : { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
            !downloaded && !online && { opacity: 0.42 },
            pressed && !saving && !downloaded && online && { opacity: 0.72 }
          ]}
        >
          {saving ? (
            <LoadingIndicator color={palette.accent} size={compact ? 15 : 17} accessibilityLabel="Downloading" />
          ) : downloaded ? (
            <DownloadedIcon color={palette.greenInk} size={compact ? 17 : 20} />
          ) : (
            <DownloadIcon color={palette.text} size={compact ? 17 : 20} />
          )}
        </Pressable>
      )}
      {isPyq && (
        <IconButton
          label={`${owner || freeForGuest ? 'Share' : 'Sign in to share'} ${displayTitle} as a PDF`}
          palette={palette}
          disabled={saving || !online}
          onPress={() => onShare(material)}
          icon={color => <ShareIcon color={color} size={18} />}
        />
      )}
      <IconButton
        label={saved ? `Remove ${displayTitle} from Saved` : `Save ${displayTitle}`}
        palette={palette}
        disabled={busy}
        selected={saved}
        onPress={() => onSetSaved(material, !saved)}
        icon={color => <BookmarkIcon color={color} filled={saved} size={18} />}
      />
    </View>
  );
});

const Chip = React.memo(function Chip({
  label,
  active,
  palette,
  onPress
}: {
  label: string;
  active: boolean;
  palette: ThemePalette;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={() => {
        void Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      style={({ pressed }) => [
        s.chip,
        {
          backgroundColor: active ? palette.ink : palette.card,
          borderColor: active ? palette.ink : palette.line
        },
        pressed && { opacity: 0.82 }
      ]}
    >
      <Text style={[s.chipText, { color: active ? palette.inkText : palette.muted }]}>{label}</Text>
    </Pressable>
  );
});

const s = StyleSheet.create({
  root: { flex: 1 },
  readerOverlay: { ...StyleSheet.absoluteFillObject, zIndex: 20, elevation: 20 },
  header: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingHorizontal: 20, paddingTop: 10, paddingBottom: 6 },
  headerBrandInline: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0 },
  headerUtilityInline: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
  grow: { flex: 1, minWidth: 0 },
  title: { fontSize: 25, fontWeight: '800', letterSpacing: -0.4 },
  titleDashboard: { fontSize: 22 },
  titleSubject: { fontSize: 19, lineHeight: 24 },
  offlineBannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 8
  },
  offlineBannerText: { flex: 1, fontWeight: '600', fontSize: 13 },
  offlineCard: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 20,
    gap: 10
  },
  offlinePill: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4
  },
  offlinePillText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8 },
  offlineCardTitle: { fontSize: 20, fontWeight: '800' },
  offlineActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 4 },
  updateBanner: {
    marginHorizontal: 20,
    marginTop: 4,
    marginBottom: 8,
    borderWidth: 1,
    borderBottomWidth: 3.5,
    borderRadius: 16,
    padding: 14,
    gap: 10
  },
  updateTopRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  updateIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    borderBottomWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center'
  },
  updateHeadingWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    minWidth: 0
  },
  updateTitle: { fontSize: 14.5, fontWeight: '800' },
  updateVersionPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2.5
  },
  updateVersionText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums']
  },
  updateCloseBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center'
  },
  updateBody: { fontSize: 12.5, fontWeight: '500', lineHeight: 18 },
  updateActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  ctxRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  ctxChipsGroup: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, flexShrink: 1 },
  ctxChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6
  },
  ctxChipInner: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ctxChipText: { fontSize: 12, fontWeight: '700' },
  homeSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 15,
    height: 48,
    gap: 10
  },
  homeSearchInput: { flex: 1, fontSize: 14.5, fontWeight: '500' },
  clearBtn: { padding: 6 },
  searchHitsWrap: { gap: 10 },
  browseHitsScroll: { maxHeight: 280 },
  highlightSection: { gap: 12, marginTop: 10 },
  devMiniPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 24,
    paddingLeft: 13,
    paddingRight: 8,
    paddingVertical: 9,
    gap: 8,
    shadowColor: '#0F1115',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3
  },
  devMiniTap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0 },
  devMiniDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#EF4444' },
  devMiniTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  devMiniTitle: { fontSize: 13, fontWeight: '700' },
  devMiniTagPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    flexShrink: 0
  },
  devMiniTagText: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.4 },
  devMiniSub: { fontSize: 11.5, fontWeight: '400', marginTop: 1 },
  devMiniClose: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center'
  },
  hitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 16,
    padding: 13
  },
  hitTitle: { fontSize: 14, fontWeight: '700' },
  hitMeta: { fontSize: 12, fontWeight: '600', marginTop: 2 },
  thumbBadge: {
    width: 44,
    height: 50,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4
  },
  thumbText: { fontSize: 10.5, fontWeight: '800', textAlign: 'center' },
  freePill: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  freePillText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  styleBadgePill: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  styleBadgeText: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.5 },
  shortBadge: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  shortBadgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
  subjectCard: {
    borderWidth: 1,
    borderRadius: 15,
    paddingVertical: 10,
    paddingHorizontal: 12
  },
  subjectRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  subjectSemBadge: {
    minWidth: 46,
    paddingHorizontal: 7,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  subjectTitle: { fontSize: 13.5, fontWeight: '700', lineHeight: 18.5 },
  subjectMetaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 3 },
  subjectMeta: { fontSize: 11.5, fontWeight: '500', flexShrink: 1 },
  subjectCountBadge: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4
  },
  subjectCountText: { fontSize: 11, fontWeight: '700' },
  searchBox: { paddingHorizontal: 20, gap: 12, paddingBottom: 10 },
  navRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  crumb: { flex: 1, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  crumbText: { fontSize: 12, fontWeight: '700' },
  heading: { fontSize: 16.5, fontWeight: '800', marginTop: 4 },
  input: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 13, paddingVertical: 12, fontSize: 14.5 },
  chipRow: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 8 },
  chipText: { fontSize: 12.5, fontWeight: '700' },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 4 },
  libTabsWrap: { paddingHorizontal: 20, paddingVertical: 6 },
  pillTabs: { flexDirection: 'row', gap: 8 },
  pillTab: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9 },
  pillTabText: { fontSize: 13, fontWeight: '700' },
  scrollSurface: { flex: 1 },
  list: { paddingHorizontal: 20, paddingTop: 6, gap: 12 },
  fillList: { flexGrow: 1 },
  listFooter: { marginTop: 'auto' },
  profileBody: { padding: 20, paddingBottom: 116, gap: 16 },
  dashboard: { gap: 12 },
  entries: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  entry: {
    flexGrow: 1,
    flexBasis: '46%',
    minHeight: 116,
    borderWidth: 1,
    borderBottomWidth: 3.5,
    borderRadius: 16,
    padding: 13,
    gap: 5
  },
  entryHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2
  },
  entryIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderBottomWidth: 2.5,
    borderBottomColor: 'rgba(0, 0, 0, 0.22)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  entryCopy: { fontSize: 12, lineHeight: 16, fontWeight: '500' },
  entryMetaTag: { fontSize: 12, fontWeight: '700' },
  credit: { textAlign: 'center', lineHeight: 20, paddingHorizontal: 6, paddingVertical: 2, fontSize: 12.5 },
  resumeHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  resumeCountPill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  resumeCountText: { fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] },
  resume: {
    minHeight: 138,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    justifyContent: 'space-between',
    gap: 6,
    overflow: 'hidden'
  },
  resumeTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  resumeTopRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  resumeDismissBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(10, 10, 12, 0.45)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  resumeTag: { color: '#FBBF24', fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8 },
  resumeBadge: {
    backgroundColor: 'rgba(10, 10, 12, 0.65)',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 4
  },
  resumeBadgeText: { color: '#FFFFFF', fontSize: 10.5, fontWeight: '700', fontVariant: ['tabular-nums'] },
  resumeTitle: { color: '#FFFFFF', fontWeight: '800', fontSize: 17 },
  resumeCopy: { color: 'rgba(255, 255, 255, 0.82)', fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  offlineGroupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 16
  },
  offlineGroupBadge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center'
  },
  offlineInsetDivider: { height: StyleSheet.hairlineWidth, marginLeft: 64 },
  setRowDivider: { height: StyleSheet.hairlineWidth, marginLeft: 68 },
  resumeBarTrack: { height: 4, borderRadius: 99, backgroundColor: 'rgba(255, 255, 255, 0.22)', overflow: 'hidden' },
  resumeBarFill: { height: '100%', backgroundColor: '#FFFFFF', borderRadius: 99 },
  card: { borderWidth: 1, borderRadius: 20, padding: 17, gap: 10 },
  compactToolBadge: {
    position: 'relative',
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  badgeDot: {
    position: 'absolute',
    top: -3,
    right: -3,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#EF4444',
    borderWidth: 2
  },
  compactToolTitle: { fontSize: 14.5, fontWeight: '600' },
  compactToolSub: { fontSize: 12, fontWeight: '400', marginTop: 1 },
  relevantList: { gap: 10 },
  compactList: { gap: 10 },
  relevantRow: { paddingVertical: 8, paddingHorizontal: 11, borderRadius: 13 },
  relevantTitle: { fontSize: 13, lineHeight: 17.5 },
  relevantMetaText: { fontSize: 11 },
  relevantSummary: { fontSize: 11, lineHeight: 16 },
  relevantEmpty: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', borderWidth: 1, borderRadius: 12, padding: 10, gap: 8 },
  materialRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 18,
    paddingVertical: 12,
    paddingHorizontal: 13,
    gap: 10
  },
  materialTapArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minWidth: 0
  },
  materialTitle: { fontSize: 15, fontWeight: '700', lineHeight: 20 },
  materialMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 4,
    flexWrap: 'wrap'
  },
  materialMetaText: { fontSize: 12, fontWeight: '600', flexShrink: 1, fontVariant: ['tabular-nums'] },
  materialIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  materialIconBtnCompact: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  electivesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  electiveChip: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8
  },
  electiveChipText: {
    fontSize: 12,
    fontWeight: '700'
  },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardTitle: { fontSize: 16, fontWeight: '700' },
  muted: { lineHeight: 20, fontSize: 13 },
  fieldLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  segRow: { flexDirection: 'row', gap: 8 },
  segBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center'
  },
  segBtnText: { fontSize: 12.5, fontWeight: '700' },
  emptyDashed: { borderWidth: 1, borderStyle: 'dashed', borderRadius: 16, padding: 18 },
  emptyActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  flowList: { gap: 9, paddingBottom: 6 },
  educatorHeading: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  formCard: { borderWidth: 1, borderRadius: 24, padding: 20, gap: 15 },
  formField: { gap: 7 },
  groupCard: { borderWidth: 1, borderRadius: 20, overflow: 'hidden' },
  themeSwitch: { flexDirection: 'row', alignItems: 'center', height: 38, borderWidth: 1, borderRadius: 11, padding: 3, gap: 3 },
  themeSwitchBtn: { borderRadius: 8, width: 32, height: 30, alignItems: 'center', justifyContent: 'center' },
  avatarPicker: { borderWidth: 1, borderRadius: 22, padding: 18, gap: 14, maxHeight: '88%' },
  avatarPickerHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatarPickerTitle: { fontSize: 17, fontWeight: '800' },
  avatarPickerSub: { fontSize: 12, marginTop: 1 },
  avatarCloseBtn: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  avatarOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  avatarOption: { minWidth: 78, padding: 8, gap: 4, borderRadius: 16, borderWidth: 1, alignItems: 'center' },
  avatarCheck: { position: 'absolute', right: -3, bottom: -3, width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  avatarCheckText: { color: '#FFFFFF', fontSize: 9.5, fontWeight: '800', lineHeight: 11 },
  libEmptyCard: { borderWidth: 1, borderRadius: 22, padding: 24, alignItems: 'center', gap: 10 },
  libEmptyIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  libEmptyTitle: { fontSize: 16, fontWeight: '800', textAlign: 'center' },
  electiveChipSub: { fontSize: 11, fontWeight: '500', marginTop: 1 },
  avatarInitial: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  profileSectionLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.9, paddingHorizontal: 6, marginTop: 4 },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 16 },
  tile: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  setRowTitle: { fontSize: 15, fontWeight: '600' },
  setRowCopy: { fontSize: 12.5, fontWeight: '400', lineHeight: 17.5, marginTop: 2 },
  inspectWrap: { flex: 1, justifyContent: 'center', paddingHorizontal: 22 },
  inspectBackdrop: { ...StyleSheet.absoluteFillObject },
  inspectCard: { borderWidth: 1, borderRadius: 22, padding: 20, gap: 12 },
  inspectTitle: { fontSize: 16, fontWeight: '800', lineHeight: 23 },
  sourceDot: {
    width: 44,
    height: 44,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center'
  },
  sourceDotText: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  toastWrap: {
    position: 'absolute',
    left: 20,
    right: 20,
    alignItems: 'center',
    zIndex: 45,
    elevation: 45
  },
  toastCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    maxWidth: 460,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 14,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8
  },
  toastText: { flex: 1, fontSize: 13, fontWeight: '600', lineHeight: 18 },
  privateNote: { textAlign: 'center', padding: 12, fontSize: 12.5 },
  pagination: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 14, paddingVertical: 4 },
  relevantHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 0 },
  relevantViewAll: { fontSize: 12.5, fontWeight: '700' },
  customizePill: { borderWidth: 1, borderRadius: 99, paddingHorizontal: 11, paddingVertical: 6 },
  customizePillText: { fontSize: 12, fontWeight: '700' },
  noticeBannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderWidth: 1,
    borderRadius: 16,
    paddingVertical: 11,
    paddingHorizontal: 13
  },
  quickToolsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10
  },
  quickToolCard: {
    flexBasis: '46%',
    flexGrow: 1,
    borderWidth: 1,
    borderRadius: 18,
    padding: 13,
    gap: 6
  },
  quickToolIconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center'
  },
  quickToolTitle: { fontSize: 14, fontWeight: '700', marginTop: 2 },
  quickToolSub: { fontSize: 11.5, fontWeight: '500' },
  openingOverlay: {
    zIndex: 60,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24
  },
  openingCard: {
    width: '100%',
    maxWidth: 320,
    borderWidth: 1,
    borderRadius: 24,
    padding: 22,
    alignItems: 'center',
    gap: 12,
    shadowColor: '#000000',
    shadowOpacity: 0.22,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12
  },
  openingTitle: { fontSize: 15, fontWeight: '800', textAlign: 'center', lineHeight: 20 },
  openingSubtitle: { fontSize: 12, fontWeight: '500', textAlign: 'center' },
  openingProgressWrap: { width: '100%', gap: 6, alignItems: 'center' },
  openingProgressTrack: { width: '100%', height: 6, borderRadius: 99, overflow: 'hidden' },
  openingProgressFill: { height: '100%', borderRadius: 99 },
  openingPct: { fontSize: 12, fontWeight: '700' },
  avatarBadgeWrap: { position: 'relative' },
  avatarEditBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center'
  },
  avatarEditBadgeText: { fontSize: 11, fontWeight: '800', lineHeight: 13 },
  heroDisplayName: { fontSize: 18, fontWeight: '800', lineHeight: 23 },
  heroSubRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 2 },
  heroMiniBadge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  heroMiniBadgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  heroContextWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  heroContextPill: { borderWidth: 1, borderRadius: 9, paddingHorizontal: 9, paddingVertical: 4 },
  heroContextPillText: { fontSize: 11.5, fontWeight: '600' },
  heroStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    overflow: 'hidden'
  },
  heroStatCell: { flex: 1, paddingVertical: 10, paddingHorizontal: 12, alignItems: 'center', gap: 2 },
  heroStatDivider: { width: 1, alignSelf: 'stretch' },
  heroStatValue: { fontSize: 16, fontWeight: '800' },
  heroStatLabel: { fontSize: 11, fontWeight: '600' },
  heroActionRow: { flexDirection: 'row', gap: 10 },
  rowAccentBadge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  rowAccentBadgeText: { color: '#FFFFFF', fontSize: 9.5, fontWeight: '800', letterSpacing: 0.5 },
  settingsFooter: { textAlign: 'center', fontSize: 11.5, fontWeight: '500', marginTop: 4, marginBottom: 6 },
  quickMenuCard: {
    alignSelf: 'flex-end',
    width: '100%',
    maxWidth: 310,
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.24,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 14
  },
  quickMenuHeader: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 14 },
  quickMenuCloseBtn: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  quickMenuActions: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  quickMenuRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 12, paddingHorizontal: 15 },
  quickMenuRowText: { fontSize: 13.5, fontWeight: '600' },
  quickMenuFooter: { padding: 14, gap: 8 },
  quickMenuDangerBtn: {
    borderWidth: 1,
    borderRadius: 99,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center'
  },
  quickMenuDangerText: { color: '#EF4444', fontSize: 13.5, fontWeight: '700' },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 10
  },
  toggleRowText: { fontSize: 13, fontWeight: '600', flexShrink: 1 },
  toggleTrack: { width: 40, height: 22, borderRadius: 11, padding: 2, justifyContent: 'center' },
  toggleThumb: { width: 18, height: 18, borderRadius: 9 },
  electiveHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  electiveClearText: { fontSize: 12, fontWeight: '700' },
  displayNameWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingLeft: 13,
    paddingRight: 8,
    gap: 8
  },
  displayNameInput: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 14.5
  },
  displayNameClearBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center'
  },
  displayNameClearText: { fontSize: 16, fontWeight: '700', lineHeight: 18 },
  displayNameHelper: { fontSize: 11.5, fontWeight: '500', marginTop: 2 },
  feedPreviewBox: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 10,
    gap: 3
  },
  feedPreviewLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.7,
    textTransform: 'uppercase'
  },
  feedPreviewValue: { fontSize: 13, fontWeight: '700', lineHeight: 18 },
  resetPrefsBtn: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8
  },
  resetPrefsBtnText: { fontSize: 12.5, fontWeight: '700' }
});
