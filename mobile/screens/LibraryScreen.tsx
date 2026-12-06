import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  InteractionManager,
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  View
} from 'react-native';
import { Text, TextInput } from '../components/Typography';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProjectLinks, useProjectInfo } from '../components/ProjectInfo';
import Action from '../components/Action';
import { BrandMark } from '../components/BrandMark';
import DropdownField from '../components/DropdownField';
import type { DropdownOption } from '../components/DropdownField';
import { FadeSlideIn, SkeletonList } from '../components/SkeletonList';
import {
  CalendarIcon,
  DownloadedIcon,
  DownloadIcon,
  LockIcon,
  MoonIcon,
  TrashIcon,
  UserIcon
} from '../components/StudyArtwork';
import { GlassTabBar, TabBarProvider, useTabBarScroll } from '../components/glass-tab-bar';
import type { GlassTabConfig } from '../components/glass-tab-bar';
import ReaderScreen from './ReaderScreen';
import ResultsScreen from './ResultsScreen';
import { ApiError, fetchMaterials, fetchSources, fetchSubjects } from '../services/api';
import { libraryStore } from '../services/library-store';
import { downloads } from '../services/downloads';
import {
  createInitialBrowseState,
  enterBrowseSection,
  mergeEducatorSources,
  sectionHasEducator,
  selectBrowseYear,
  selectEducatorSource,
  stepBackBrowseFlow
} from '../services/browse-flow';
import type { BrowseFlowState, EducatorCardItem, MaterialSection } from '../services/browse-flow';
import {
  formatFullMaterialName,
  formatPageCount,
  formatSimpleMaterialTitle
} from '../services/material-labels';
import { displaySize, GUEST_ACCOUNT_ID, isGuestFreeMaterial, LibraryError, readableMaterial } from '../services/types';
import type { CataloguePage, LocalDocument, Material, ReadableMaterial, SourceSummary, Subject } from '../services/types';
import { BRANCH_OPTIONS, relevantMaterialQuery } from '../services/preferences';
import type { PreferredMaterialType, UserPreferences } from '../services/preferences';
import type { AppUpdateState } from '../services/app-update';
import { getTheme, YEAR_LABELS, YEAR_SEMESTER_RANGE, yearSemesters } from '../services/theme';
import type { AcademicYear, ThemePalette } from '../services/theme';

type TabKey = 'home' | 'search' | 'downloads' | 'profile';
type LibraryViewTab = 'saved' | 'downloaded';

type HomeSearchHit =
  | { kind: 'subject'; item: Subject }
  | { kind: 'material'; item: Material };

const SECTION_META: Record<
  MaterialSection,
  { title: string; icon: string; colorKey: 'accent' | 'green' | 'blue' | 'purple'; copy: string }
> = {
  notes: { title: 'Notes', icon: '▤', colorKey: 'accent', copy: 'By educator & subject' },
  pyq: { title: 'AKTU PYQs', icon: '?', colorKey: 'green', copy: 'Previous year papers' },
  handwritten: { title: 'Handwritten', icon: '✎', colorKey: 'blue', copy: 'Student revision notes' },
  syllabus: { title: 'Syllabus', icon: '≡', colorKey: 'purple', copy: 'Subject-wise syllabus' }
};

export default function LibraryScreen(props: {
  owner: string;
  accountName: string;
  accountEmail: string;
  online: boolean;
  prefs: UserPreferences;
  onUpdatePref: <K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) => void;
  externalNotice: string;
  onClearExternalNotice: () => void;
  appUpdate?: Extract<AppUpdateState, { status: 'optional' }> | null;
  onOpenUpdate?: () => void;
  onDismissUpdate?: () => void;
  onSignIn: () => void;
  onSignOut: () => Promise<void>;
}) {
  return (
    <TabBarProvider>
      <LibraryContent {...props} />
    </TabBarProvider>
  );
}

function LibraryContent({
  owner,
  accountName,
  accountEmail,
  online,
  prefs,
  onUpdatePref,
  externalNotice,
  onClearExternalNotice,
  appUpdate,
  onOpenUpdate,
  onDismissUpdate,
  onSignIn,
  onSignOut
}: {
  owner: string;
  accountName: string;
  accountEmail: string;
  online: boolean;
  prefs: UserPreferences;
  onUpdatePref: <K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) => void;
  externalNotice: string;
  onClearExternalNotice: () => void;
  appUpdate?: Extract<AppUpdateState, { status: 'optional' }> | null;
  onOpenUpdate?: () => void;
  onDismissUpdate?: () => void;
  onSignIn: () => void;
  onSignOut: () => Promise<void>;
}) {
  const palette = getTheme(prefs.theme);
  const openInfo = useProjectInfo();
  const [tab, setTab] = useState<TabKey>(online ? 'home' : 'downloads');
  const [libTab, setLibTab] = useState<LibraryViewTab>('downloaded');
  const [browse, setBrowse] = useState<BrowseFlowState>(() => createInitialBrowseState(prefs.year));
  const [sourcesBySection, setSourcesBySection] = useState<Record<string, SourceSummary[]>>({});
  const [sourcesLoading, setSourcesLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [homeQuery, setHomeQuery] = useState('');
  const [homeHits, setHomeHits] = useState<HomeSearchHit[]>([]);
  const [homeSearching, setHomeSearching] = useState(false);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [remote, setRemote] = useState<{ scope: string; items: (Subject | Material)[]; total: number }>({
    scope: '',
    items: [],
    total: 0
  });
  const [recent, setRecent] = useState<LocalDocument[]>([]);
  const [local, setLocal] = useState<LocalDocument[]>([]);
  const [savedDocs, setSavedDocs] = useState<LocalDocument[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fraction, setFraction] = useState(0);
  const [notice, setNotice] = useState('');
  const [reader, setReader] = useState<{ material: ReadableMaterial; path: string } | null>(null);
  const [inspectedMaterial, setInspectedMaterial] = useState<Material | null>(null);
  const [relevantItems, setRelevantItems] = useState<Material[]>([]);
  const [relevantLoading, setRelevantLoading] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const alive = useRef(true);
  const catalogueCache = useRef(new Map<string, { items: (Subject | Material)[]; total: number }>());
  const sourceCache = useRef(new Map<string, SourceSummary[]>());
  const lastHandledRevision = useRef(0);
  const { scrollHandler, expand } = useTabBarScroll();

  const cacheResult = useCallback((key: string, value: { items: (Subject | Material)[]; total: number }) => {
    const cache = catalogueCache.current;
    if (cache.has(key)) cache.delete(key);
    else if (cache.size >= 30) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(key, value);
  }, []);

  const { section, step: browseStep, selectedSource, browseYear, semester, subject } = browse;
  const isBrowseTab = tab === 'home' || tab === 'search';
  const materialsView = browseStep === 'materials' && !!subject;
  const isDashboard = tab === 'home' && !section && !subject && !search;
  const readerOwner = owner || GUEST_ACCOUNT_ID;
  const scope = `${browseStep}:${section || 'all'}:${selectedSource || 'all'}:${subject?._id || 'subjects'}:${browseYear || 'none'}:${semester ?? 'all'}:${search}:${page}`;

  useEffect(() => {
    if (externalNotice) {
      setNotice(externalNotice);
      onClearExternalNotice();
    }
  }, [externalNotice, onClearExternalNotice]);

  const refresh = useCallback(async () => {
    const [downloaded, saved, history] = owner
      ? await Promise.all([
          (await downloads()).list(owner),
          (await libraryStore()).list(owner, 'saved'),
          (await libraryStore()).list(owner)
        ])
      : [[], [], await (await libraryStore()).list(GUEST_ACCOUNT_ID)];
    if (alive.current) {
      setLocal(downloaded);
      setSavedDocs(saved);
      setRecent(history.filter((item) => item.lastRead > 0).slice(0, 6));
    }
  }, [owner]);
  useEffect(() => {
    alive.current = true;
    void refresh().catch(() => setNotice('Could not load Library. Please try again.'));
    return () => {
      alive.current = false;
      void downloads()
        .then((manager) => manager.cancel(readerOwner))
        .catch(() => {});
    };
  }, [readerOwner, refresh]);

  // Live Home search across subjects and materials
  useEffect(() => {
    const trimmed = homeQuery.trim();
    if (!isDashboard || !online || !trimmed) {
      setHomeHits([]);
      setHomeSearching(false);
      return;
    }
    const controller = new AbortController();
    let active = true;
    setHomeSearching(true);
    const timer = setTimeout(() => {
      Promise.all([
        fetchSubjects({ q: trimmed, limit: 4 }, controller.signal),
        fetchMaterials({ q: trimmed, limit: 4 }, controller.signal)
      ])
        .then(([subjRes, matRes]) => {
          if (!active) return;
          const hits: HomeSearchHit[] = [
            ...subjRes.items.map((item) => ({ kind: 'subject' as const, item })),
            ...matRes.items.map((item) => ({ kind: 'material' as const, item }))
          ].slice(0, 6);
          setHomeHits(hits);
        })
        .catch(() => {
          if (active) setHomeHits([]);
        })
        .finally(() => {
          if (active) setHomeSearching(false);
        });
    }, 240);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [homeQuery, isDashboard, online]);

  // Load relevant materials tailored to the user's saved academic profile
  useEffect(() => {
    if (!isDashboard || !online) return;
    const controller = new AbortController();
    let active = true;
    setRelevantLoading(true);
    fetchMaterials(relevantMaterialQuery(prefs), controller.signal)
      .then((res) => {
        if (active) setRelevantItems(res.items);
      })
      .catch(() => {
        if (active) setRelevantItems([]);
      })
      .finally(() => {
        if (active) setRelevantLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [isDashboard, online, prefs.year, prefs.semester, prefs.branch, prefs.preferredSource, prefs.preferredType]);

  // Background prefetch Notes educator counts so first Home -> Notes or Browse switch is instant
  useEffect(() => {
    if (!online) return;
    if (sourceCache.current.has('notes')) return;
    const controller = new AbortController();
    let active = true;
    const task = InteractionManager.runAfterInteractions(() => {
      fetchSources({ type: 'notes' }, controller.signal)
        .then((res) => {
          if (!active) return;
          sourceCache.current.set('notes', res.items);
          setSourcesBySection((prev) => ({ ...prev, notes: res.items }));
        })
        .catch(() => {});
    });
    return () => {
      active = false;
      task.cancel();
      controller.abort();
    };
  }, [online]);

  // Ensure educator options stay available when searching/filtering subjects or materials
  useEffect(() => {
    if (!isBrowseTab || isDashboard || !online) return;
    const targetSection = section || 'notes';
    if (browseStep === 'sources' || browseStep === 'years') return;
    if (sourceCache.current.has(targetSection)) return;
    const controller = new AbortController();
    let active = true;
    fetchSources({ type: targetSection }, controller.signal)
      .then((res) => {
        if (!active) return;
        sourceCache.current.set(targetSection, res.items);
        setSourcesBySection((prev) => ({ ...prev, [targetSection]: res.items }));
      })
      .catch(() => {});
    return () => {
      active = false;
      controller.abort();
    };
  }, [isBrowseTab, isDashboard, online, browseStep, section]);

  // Browse / Section catalogue fetch (sources, subjects, or materials + in-memory cache)
  useEffect(() => {
    if (!isBrowseTab || isDashboard || !online) return;
    const forceRefresh = revision !== lastHandledRevision.current;

    if (browseStep === 'sources' || browseStep === 'years') {
      const sourceSection = section || 'notes';
      if (!sectionHasEducator(sourceSection) && browseStep === 'sources') return;
      if (!forceRefresh && sourceCache.current.has(sourceSection)) {
        const cachedSources = sourceCache.current.get(sourceSection)!;
        setSourcesBySection((prev) => (prev[sourceSection] ? prev : { ...prev, [sourceSection]: cachedSources }));
        setSourcesLoading(false);
        setNotice('');
        return;
      }
      lastHandledRevision.current = revision;
      const controller = new AbortController();
      let active = true;
      setSourcesLoading(true);
      setNotice('');
      fetchSources({ type: sourceSection }, controller.signal)
        .then((data) => {
          if (!active) return;
          sourceCache.current.set(sourceSection, data.items);
          setSourcesBySection((prev) => ({ ...prev, [sourceSection]: data.items }));
        })
        .catch(() => {
          if (active) setNotice('Could not reach the library. Your downloaded PDFs still work offline.');
        })
        .finally(() => {
          if (active) setSourcesLoading(false);
        });
      return () => {
        active = false;
        controller.abort();
      };
    }

    if (!forceRefresh) {
      const cached = catalogueCache.current.get(scope);
      if (cached) {
        setRemote({ scope, items: cached.items, total: cached.total });
        setLoading(false);
        setNotice('');
        return;
      }
    }
    lastHandledRevision.current = revision;

    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setNotice('');

    const yearArg =
      !subject && semester === null && browseYear && browseYear !== 'all' ? Number(browseYear) : undefined;
    const semesterArg = !subject && semester !== null ? semester : undefined;

    const load = async (): Promise<CataloguePage<Subject | Material>> => {
      if (materialsView) {
        return fetchMaterials(
          {
            page,
            limit: 20,
            subjectId: subject?._id,
            q: search || undefined,
            type: section ?? undefined,
            source: selectedSource ?? undefined,
            year: yearArg,
            semester: semesterArg
          },
          controller.signal
        );
      }
      return fetchSubjects(
        {
          page,
          limit: 20,
          q: search || undefined,
          type: section ?? undefined,
          source: selectedSource ?? undefined,
          year: yearArg,
          semester: semesterArg
        },
        controller.signal
      );
    };

    load()
      .then((data) => {
        if (!active) return;
        const entry = { items: data.items, total: data.total };
        cacheResult(scope, entry);
        setRemote({ scope, ...entry });
      })
      .catch(() => {
        if (active) {
          setRemote({ scope, items: [], total: 0 });
          setNotice('Could not reach the library. Your downloaded PDFs still work offline.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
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
    subject,
    browseYear,
    semester,
    search,
    page,
    scope,
    materialsView,
    cacheResult
  ]);

  useEffect(() => {
    if (!online && isBrowseTab) setTab('downloads');
  }, [online, isBrowseTab]);

  const clearBrowseSearch = useCallback(() => {
    setPage(1);
    setSearch('');
    setQuery('');
  }, []);

  // Step-by-step Android hardware back navigation
  useEffect(() => {
    if (showResults) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (reader) return false;
      if (!isBrowseTab || isDashboard) return false;
      const previous = stepBackBrowseFlow(browse);
      if (previous) {
        setBrowse(previous);
        clearBrowseSearch();
        return true;
      }
      if (tab === 'home') {
        setBrowse(createInitialBrowseState(prefs.year));
        clearBrowseSearch();
        return true;
      }
      return false;
    });
    return () => listener.remove();
  }, [showResults, reader, isBrowseTab, isDashboard, browse, tab, prefs.year, clearBrowseSearch]);

  const tabs: GlassTabConfig[] = useMemo(
    () => [
      { key: 'home', label: 'Home', icon: 'home' },
      { key: 'search', label: 'Browse', icon: 'search' },
      { key: 'downloads', label: 'Library', icon: 'library' },
      { key: 'profile', label: 'Profile', icon: 'profile', avatarText: accountName.trim()[0] || 'A' }
    ],
    [accountName]
  );

  const handleTabSelect = useCallback(
    (nextKey: string) => {
      const next = nextKey as TabKey;
      expand();
      if (!online && (next === 'home' || next === 'search')) {
        startTransition(() => {
          setTab('downloads');
        });
        setNotice('You are offline. Showing your Library.');
        return;
      }
      startTransition(() => {
        setTab(next);
        if (next === 'home') {
          setBrowse(createInitialBrowseState(prefs.year));
          clearBrowseSearch();
        } else if (next === 'search') {
          setBrowse(enterBrowseSection('notes', prefs.year));
          clearBrowseSearch();
        } else if (next === 'downloads') {
          void refresh().catch(() => setNotice('Could not refresh Library.'));
        }
      });
    },
    [online, expand, refresh, prefs.year, clearBrowseSearch]
  );

  const run = useCallback(async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setFraction(0);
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

  const open = useCallback((input: Material) => {
    if (!owner && !isGuestFreeMaterial(input)) {
      onSignIn();
      return;
    }
    void run(async () => {
      const material = readableMaterial(input);
      const path = await (await downloads()).readable(readerOwner, material, online, (value) => {
        if (alive.current) setFraction(value);
      });
      if (alive.current) setReader({ material, path });
    });
  }, [owner, readerOwner, onSignIn, run, online]);

  const save = useCallback((input: Material) => {
    if (!owner) {
      onSignIn();
      return;
    }
    void run(async () => {
      await (await downloads()).save(owner, readableMaterial(input), (value) => {
        if (alive.current) setFraction(value);
      });
      await refresh();
      if (alive.current) setNotice('Saved in Library → Downloaded. You can read it offline.');
    });
  }, [owner, onSignIn, run, refresh]);

  const remove = useCallback((material: ReadableMaterial) =>
    Alert.alert('Remove download?', 'You can download it again when online.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () =>
          void run(async () => {
            await (await downloads()).remove(owner, material);
            await refresh();
          })
      }
    ]), [owner, run, refresh]);

  function signOut() {
    Alert.alert('Sign out?', 'Your offline PDFs and saved reading data on this phone will be removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', onPress: () => void run(onSignOut) }
    ]);
  }

  const closeReader = useCallback(() => {
    setReader(null);
    void refresh().catch(() => {});
  }, [refresh]);

  const storedKeys = useMemo(
    () => new Set(local.map((value) => `${value.material._id}:${value.material.contentHash}`)),
    [local]
  );
  const handleSelectSubject = useCallback((value: Subject) => {
    setBrowse((prev) => ({
      ...prev,
      subject: value,
      step: 'materials'
    }));
    clearBrowseSearch();
  }, [clearBrowseSearch]);
  const totalSavedBytes = useMemo(
    () => local.reduce((sum, item) => sum + item.material.size, 0),
    [local]
  );
  const educatorCards = useMemo(
    () => (sectionHasEducator(section) ? mergeEducatorSources(section, sourcesBySection[section!] || []) : []),
    [section, sourcesBySection]
  );
  const selectedEducatorInfo = useMemo(
    () => educatorCards.find((item) => item.source === selectedSource) || null,
    [educatorCards, selectedSource]
  );

  if (showResults) {
    return (
      <ResultsScreen
        theme={prefs.theme}
        initialRollNumber={prefs.rollNumber}
        online={online}
        onClose={() => setShowResults(false)}
      />
    );
  }

  const libraryRecords = libTab === 'saved' ? savedDocs : local;
  const isFlowSelectionView = isBrowseTab && (browseStep === 'sources' || browseStep === 'years');
  const hideFlatListItems = isDashboard || isFlowSelectionView;
  const records: (Subject | Material | LocalDocument)[] =
    tab === 'downloads'
      ? libraryRecords
      : browseStep === 'subjects' || browseStep === 'materials'
        ? remote.scope === scope
          ? remote.items
          : []
        : [];
  const isFetchingScope =
    isBrowseTab &&
    !isDashboard &&
    online &&
    (isFlowSelectionView ? sourcesLoading : loading || remote.scope !== scope);
  const firstName = accountName.trim().split(' ')[0] || 'Student';
  const activeSems = !browseYear || browseYear === 'all' ? [1, 2, 3, 4, 5, 6, 7, 8] : yearSemesters(browseYear);
  const profileSems = prefs.year ? yearSemesters(prefs.year) : [1, 2, 3, 4, 5, 6, 7, 8];

  const educatorOptions: DropdownOption[] = useMemo(() => {
    const baseSection = section || 'notes';
    const merged = mergeEducatorSources(baseSection, sourcesBySection[baseSection] || []);
    const allKnown = new Map<string, string>();
    for (const item of merged) {
      allKnown.set(item.source, item.materialCount > 0 ? `${item.materialCount} ${item.materialCount === 1 ? 'file' : 'files'}` : 'No uploads yet');
    }
    return [
      { value: '', label: 'All educators', subtitle: 'Search across all uploaded sources' },
      ...Array.from(allKnown.entries()).map(([src, sub]) => ({ value: src, label: src, subtitle: sub }))
    ];
  }, [section, sourcesBySection]);

  const yearOptions: DropdownOption[] = useMemo(
    () => [
      { value: 'all', label: 'All years' },
      ...(['1', '2', '3', '4'] as const).map((yr) => ({
        value: yr,
        label: `${YEAR_LABELS[yr]}${yr === prefs.year ? ' · yours' : ''}`,
        subtitle: YEAR_SEMESTER_RANGE[yr]
      }))
    ],
    [prefs.year]
  );

  const semesterOptions: DropdownOption[] = useMemo(
    () => [
      { value: '', label: 'All semesters' },
      ...activeSems.map((value) => ({ value: String(value), label: `Semester ${value}` }))
    ],
    [activeSems]
  );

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

  const profileEducatorOptions: DropdownOption[] = useMemo(() => {
    const merged = [
      ...mergeEducatorSources('notes', sourcesBySection.notes || []),
      ...mergeEducatorSources('handwritten', sourcesBySection.handwritten || [])
    ];
    const seen = new Set<string>();
    const options: DropdownOption[] = [
      { value: '', label: 'All educators', subtitle: 'Show notes from every educator' }
    ];
    for (const item of merged) {
      const key = item.source.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      options.push({
        value: item.source,
        label: item.source,
        subtitle: item.materialCount > 0 ? `${item.materialCount} ${item.materialCount === 1 ? 'file' : 'files'}` : undefined
      });
    }
    return options;
  }, [sourcesBySection]);

  const profileSemesterOptions: DropdownOption[] = useMemo(
    () => [
      { value: '', label: 'All semesters in year' },
      ...profileSems.map((value) => ({ value: String(value), label: `Semester ${value}` }))
    ],
    [profileSems]
  );

  const profileSummary = useMemo(() => {
    const parts: string[] = [];
    if (prefs.year) parts.push(YEAR_LABELS[prefs.year]);
    if (prefs.semester) parts.push(`Sem ${prefs.semester}`);
    if (prefs.branch && prefs.branch !== 'ALL') parts.push(prefs.branch);
    if (prefs.preferredSource) parts.push(prefs.preferredSource);
    return parts.length ? parts.join(' · ') : 'All B.Tech materials';
  }, [prefs.year, prefs.semester, prefs.branch, prefs.preferredSource]);

  const hasActiveFilters = Boolean(
    query.trim() ||
      search ||
      semester !== null ||
      (browseYear && browseYear !== (prefs.year || 'all')) ||
      (!section && selectedSource)
  );

  const clearAllFilters = () => {
    clearBrowseSearch();
    setBrowse((prev) => ({
      ...prev,
      browseYear: section ? prefs.year || 'all' : 'all',
      semester: null,
      selectedSource: sectionHasEducator(section) ? prev.selectedSource : null
    }));
  };

  const openRelevantInBrowse = () => {
    const targetType: MaterialSection =
      prefs.preferredType !== 'all' ? prefs.preferredType : 'notes';
    setTab('search');
    setBrowse({
      section: targetType,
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

  const openSection = (nextSection: MaterialSection) => {
    setBrowse(enterBrowseSection(nextSection, prefs.year));
    clearBrowseSearch();
  };

  const openYearList = () => {
    setBrowse((prev) => ({
      ...prev,
      step: 'years',
      enteredViaYearList: true,
      semester: null
    }));
    setPage(1);
  };

  const stepBack = () => {
    const previous = stepBackBrowseFlow(browse);
    if (previous) {
      setBrowse(previous);
      clearBrowseSearch();
      return;
    }
    if (tab === 'home') {
      setBrowse(createInitialBrowseState(prefs.year));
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
    if (browseYear && browseYear !== 'all') parts.push(YEAR_LABELS[browseYear]);
    if (subject) parts.push(subject.name);
    return parts.join(' › ');
  })();

  const renderDashboardHeader = () => (
    <View style={s.dashboard}>
      <View style={s.ctxRow}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setTab('profile')}
          style={[s.ctxChip, { backgroundColor: palette.ink }]}
        >
          <Text style={[s.ctxChipText, { color: palette.inkText }]}>
            {prefs.year ? YEAR_LABELS[prefs.year] : 'All Years'}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => setTab('profile')}
          style={[s.ctxChip, { backgroundColor: palette.card, borderWidth: 1, borderColor: palette.line }]}
        >
          <Text style={[s.ctxChipText, { color: palette.text }]}>
            {prefs.semester
              ? `Sem ${prefs.semester}`
              : prefs.year
                ? YEAR_SEMESTER_RANGE[prefs.year]
                : 'All sems'}
            {prefs.branch && prefs.branch !== 'ALL' ? ` · ${prefs.branch}` : ''}
          </Text>
        </Pressable>
        {!!prefs.preferredSource && (
          <Pressable
            accessibilityRole="button"
            onPress={() => setTab('profile')}
            style={[s.ctxChip, { backgroundColor: palette.card, borderWidth: 1, borderColor: palette.line }]}
          >
            <Text style={[s.ctxChipText, { color: palette.text }]}>{prefs.preferredSource}</Text>
          </Pressable>
        )}
        {!owner && (
          <Pressable
            accessibilityRole="button"
            onPress={onSignIn}
            style={[s.ctxChip, { backgroundColor: palette.bannerBg, borderWidth: 1, borderColor: palette.bannerBorder }]}
          >
            <Text style={[s.ctxChipText, { color: palette.bannerText }]}>Guest · Log in</Text>
          </Pressable>
        )}
      </View>

      <View style={[s.homeSearchBox, { backgroundColor: palette.card, borderColor: palette.line }]}>
        <Text style={[s.searchGlyph, { color: palette.faint }]}>⌕</Text>
        <TextInput
          accessibilityLabel="Search subjects, notes, and PYQs"
          placeholder="Search subjects, notes, PYQs…"
          placeholderTextColor={palette.faint}
          value={homeQuery}
          onChangeText={setHomeQuery}
          style={[s.homeSearchInput, { color: palette.text }]}
          returnKeyType="search"
          onSubmitEditing={() => {
            if (!homeQuery.trim()) return;
            setTab('search');
            setBrowse({
              section: null,
              step: 'subjects',
              selectedSource: null,
              browseYear: 'all',
              enteredViaYearList: false,
              fromDashboardHit: false,
              semester: null,
              subject: null
            });
            setQuery(homeQuery.trim());
            setSearch(homeQuery.trim());
            setPage(1);
          }}
        />
        {homeQuery.length > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            onPress={() => setHomeQuery('')}
            style={s.clearBtn}
          >
            <Text style={{ color: palette.muted, fontWeight: '700' }}>×</Text>
          </Pressable>
        )}
      </View>

      {homeQuery.trim().length > 0 && (
        <View style={s.searchHitsWrap}>
          {homeSearching ? (
            <ActivityIndicator color={palette.accent} style={{ paddingVertical: 12 }} />
          ) : homeHits.length === 0 ? (
            <View style={[s.emptyDashed, { backgroundColor: palette.card, borderColor: palette.line }]}>
              <Text style={[s.cardTitle, { color: palette.text }]}>No matches for “{homeQuery.trim()}”</Text>
              <Text style={[s.muted, { color: palette.muted }]}>
                Try a keyword like “database”, “network”, or browse by category below.
              </Text>
            </View>
          ) : (
            homeHits.map((hit) =>
              hit.kind === 'subject' ? (
                <Pressable
                  key={`subj-${hit.item._id}`}
                  accessibilityRole="button"
                  onPress={() => {
                    setBrowse({
                      section: null,
                      step: 'materials',
                      selectedSource: null,
                      browseYear: prefs.year || null,
                      enteredViaYearList: false,
                      fromDashboardHit: true,
                      semester: null,
                      subject: hit.item
                    });
                    setPage(1);
                    setSearch('');
                    setQuery('');
                  }}
                  style={[s.hitRow, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}
                >
                  <View style={[s.thumbBadge, { backgroundColor: palette.cardAlt, borderColor: palette.line }]}>
                    <Text style={[s.thumbText, { color: palette.muted }]}>SUBJ</Text>
                  </View>
                  <View style={s.grow}>
                    <Text style={[s.hitTitle, { color: palette.text }]}>{hit.item.name}</Text>
                    <Text style={[s.hitMeta, { color: palette.muted }]}>
                      {hit.item.code} · Sem {hit.item.semester} · {hit.item.syllabusVersion}
                    </Text>
                  </View>
                  <Text style={{ color: palette.faint, fontWeight: '700' }}>›</Text>
                </Pressable>
              ) : (
                <Pressable
                  key={`mat-${hit.item._id}`}
                  accessibilityRole="button"
                  onPress={() => open(hit.item)}
                  onLongPress={() => setInspectedMaterial(hit.item)}
                  delayLongPress={320}
                  style={[s.hitRow, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}
                >
                  <View style={[s.thumbBadge, { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }]}>
                    <Text style={[s.thumbText, { color: palette.accentStrong }]}>
                      {hit.item.type.slice(0, 4).toUpperCase()}
                    </Text>
                  </View>
                  <View style={s.grow}>
                    <Text numberOfLines={2} style={[s.hitTitle, { color: palette.text }]}>
                      {formatSimpleMaterialTitle(hit.item)}
                    </Text>
                    <Text style={[s.hitMeta, { color: palette.muted }]}>
                      Sem {hit.item.semester} · {displaySize(hit.item.size)}
                      {hit.item.pageCount ? ` · ${formatPageCount(hit.item.pageCount)}` : ''}
                    </Text>
                  </View>
                  {owner ? (
                    <Text style={{ color: palette.faint, fontWeight: '700', fontSize: 18 }}>›</Text>
                  ) : isGuestFreeMaterial(hit.item) ? (
                    <View style={[s.freePill, { borderColor: palette.greenInk }]}>
                      <Text style={[s.freePillText, { color: palette.greenInk }]}>FREE</Text>
                    </View>
                  ) : (
                    <LockIcon color={palette.accentStrong} size={16} />
                  )}
                </Pressable>
              )
            )
          )}
          {!homeSearching && (
            <Action
              label="Filter by educator in Browse →"
              secondary
              theme={prefs.theme}
              onPress={() => {
                setTab('search');
                setBrowse({
                  section: null,
                  step: 'subjects',
                  selectedSource: null,
                  browseYear: 'all',
                  enteredViaYearList: false,
                  fromDashboardHit: false,
                  semester: null,
                  subject: null
                });
                setQuery(homeQuery.trim());
                setSearch(homeQuery.trim());
                setPage(1);
              }}
            />
          )}
        </View>
      )}

      <View style={s.sectionHeaderRow}>
        <Text style={[s.heading, { color: palette.text, marginTop: 0 }]}>Browse Library</Text>
        <Text style={[s.entryMetaTag, { color: palette.muted }]}>
          {prefs.year ? YEAR_LABELS[prefs.year] : 'All Years'}
        </Text>
      </View>
      <View style={s.entries}>
        {(['notes', 'pyq', 'handwritten', 'syllabus'] as const).map((key) => {
          const meta = SECTION_META[key];
          const iconBg = palette[meta.colorKey];
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              onPress={() => openSection(key)}
              style={({ pressed }) => [
                s.entry,
                { backgroundColor: palette.card, borderColor: palette.lineSoft },
                pressed && { opacity: 0.86 }
              ]}
            >
              <View style={s.entryHead}>
                <View style={[s.entryIconBox, { backgroundColor: iconBg }]}>
                  <Text style={s.entryIconText}>{meta.icon}</Text>
                </View>
                <Text style={[s.entryArrow, { color: key === 'pyq' ? palette.greenInk : palette.accentStrong }]}>
                  →
                </Text>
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

      {recent.length > 0 && (
        <>
          <Text style={[s.heading, { color: palette.text }]}>Continue Reading</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {recent.map((item, idx) => {
              const pagesLeft = Math.max(0, item.material.pageCount - item.page);
              const pct = Math.max(4, Math.min(100, Math.round((item.page / Math.max(1, item.material.pageCount)) * 100)));
              const cardBg = idx % 2 === 0 ? '#2E2410' : '#0F2E21';
              return (
                <Pressable
                  key={`${item.material._id}:${item.material.contentHash}`}
                  accessibilityRole="button"
                  onPress={() => open(item.material)}
                  onLongPress={() => setInspectedMaterial(item.material)}
                  delayLongPress={320}
                  style={[s.resume, { backgroundColor: cardBg }]}
                >
                  <View style={s.resumeTop}>
                    <Text style={s.resumeTag}>{item.material.type.toUpperCase()}</Text>
                    <View style={s.resumeBadge}>
                      <Text style={s.resumeBadgeText}>
                        {pagesLeft === 0 ? 'Finished' : `${formatPageCount(pagesLeft)} left`}
                      </Text>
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
            })}
          </ScrollView>
        </>
      )}

      <View style={s.sectionHeaderRow}>
        <View style={s.grow}>
          <Text style={[s.heading, { color: palette.text }]}>Relevant for You</Text>
          <Text style={[s.muted, { color: palette.muted }]}>{profileSummary}</Text>
        </View>
        <Action label="Customize" secondary theme={prefs.theme} onPress={() => setTab('profile')} />
      </View>
      {relevantLoading ? (
        <SkeletonList count={3} palette={palette} />
      ) : relevantItems.length > 0 ? (
        <View style={s.flowList}>
          {relevantItems.slice(0, 4).map((item) => (
            <MaterialCard
              key={`rel-${item._id}`}
              material={item}
              localDoc={null}
              stored={storedKeys.has(`${item._id}:${item.contentHash}`)}
              owner={owner}
              online={online}
              busy={busy}
              showRemove={false}
              showBookmarkStats={false}
              palette={palette}
              onOpen={open}
              onSave={save}
              onRemove={remove}
              onInspect={setInspectedMaterial}
            />
          ))}
        </View>
      ) : (
        <View style={[s.emptyDashed, { backgroundColor: palette.card, borderColor: palette.line, gap: 8 }]}>
          <Text style={[s.muted, { color: palette.muted }]}>
            No uploads match {profileSummary} yet. Adjust your profile filters or browse all materials.
          </Text>
          <View style={s.row}>
            <Action label="Adjust profile" secondary theme={prefs.theme} onPress={() => setTab('profile')} />
            <Action label="Browse notes" secondary theme={prefs.theme} onPress={() => openSection('notes')} />
          </View>
        </View>
      )}

      <Text style={[s.heading, { color: palette.text }]}>AKTU Tools</Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => setShowResults(true)}
        style={({ pressed }) => [
          s.card,
          { backgroundColor: palette.card, borderColor: palette.lineSoft },
          pressed && { opacity: 0.86 }
        ]}
      >
        <View style={s.itemRow}>
          <View style={[s.thumbBadge, { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }]}>
            <Text style={[s.thumbText, { color: palette.accentStrong }]}>LIVE</Text>
          </View>
          <View style={s.grow}>
            <Text style={[s.cardTitle, { color: palette.text }]}>Check AKTU Results</Text>
            <Text style={[s.muted, { color: palette.muted }]}>
              Official OneView (with DOB) &amp; fast No-DOB lookup.
            </Text>
          </View>
          <Text style={{ color: palette.faint, fontWeight: '700' }}>›</Text>
        </View>
      </Pressable>

      <Pressable accessibilityRole="button" onPress={() => openInfo('about')}>
        <Text style={[s.credit, { color: palette.muted }]}>
          Made with love by Ansh Vishwakarma and Aditya Chaubey ♥
        </Text>
      </Pressable>
      <ProjectLinks theme={prefs.theme} />
    </View>
  );

  return (
    <>
      <SafeAreaView edges={['top', 'left', 'right']} style={[s.root, { backgroundColor: palette.panel }]}>
        <StatusBar barStyle={prefs.theme === 'dark' ? 'light-content' : 'dark-content'} />
      <View style={s.header}>
        <BrandMark size={46} theme={prefs.theme} />
        <View style={s.grow}>
          <Text style={[s.title, { color: palette.text }]} numberOfLines={1}>
            {tab === 'home'
              ? isDashboard
                ? `Namaste, ${firstName}`
                : subject?.name || selectedSource || (section ? SECTION_META[section].title : 'Library')
              : tab === 'profile'
                ? 'Profile'
                : tab === 'downloads'
                  ? 'Library'
                  : subject?.name || selectedSource || (section ? SECTION_META[section].title : 'Browse')}
          </Text>
        </View>
        <Action
          label={owner ? 'About' : 'Log in'}
          secondary
          theme={prefs.theme}
          onPress={owner ? () => openInfo('about') : onSignIn}
          disabled={busy}
        />
      </View>

      {!online && (
        <Text style={[s.banner, { backgroundColor: palette.bannerBg, color: palette.bannerText }]}>
          You’re offline. Downloaded PDFs are available in Library.
        </Text>
      )}

      {appUpdate && onOpenUpdate && onDismissUpdate && (
        <View style={[s.updateBanner, { backgroundColor: palette.card, borderColor: palette.bannerBorder }]}>
          <View style={s.grow}>
            <Text style={[s.updateTitle, { color: palette.text }]}>
              Update available · v{appUpdate.latestVersion}
            </Text>
            <Text style={[s.updateBody, { color: palette.muted }]} numberOfLines={2}>
              {appUpdate.releaseNotes || 'A newer version of AKTU Notes is ready to download.'}
            </Text>
          </View>
          <View style={s.updateActions}>
            <Action label="Update" theme={prefs.theme} onPress={onOpenUpdate} />
            <Action label="Later" secondary theme={prefs.theme} onPress={onDismissUpdate} />
          </View>
        </View>
      )}

      {isBrowseTab && !isDashboard && (
        <View style={s.searchBox}>
          <View style={s.navRow}>
            <Action
              label={browseStep === 'sources' && tab === 'home' ? '← Home' : '← Back'}
              secondary
              theme={prefs.theme}
              disabled={busy}
              onPress={stepBack}
            />
            {!!breadcrumbText && (
              <View style={[s.crumb, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
                <Text numberOfLines={1} style={[s.crumbText, { color: palette.muted }]}>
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

          {(browseStep === 'subjects' || browseStep === 'materials') && (
            <>
              <TextInput
                accessibilityLabel={materialsView ? 'Search material titles' : 'Search subjects'}
                placeholder={materialsView ? 'Search material titles' : 'Search subjects by name or code'}
                placeholderTextColor={palette.faint}
                value={query}
                onChangeText={setQuery}
                style={[s.input, { backgroundColor: palette.card, borderColor: palette.line, color: palette.text }]}
                editable={!busy}
                returnKeyType="search"
                onSubmitEditing={() => {
                  setPage(1);
                  setSearch(query.trim());
                }}
              />

              {subject && (sectionHasEducator(section) || !section) && (
                <View style={s.filterGrid}>
                  <DropdownField
                    compact
                    label="Educator"
                    value={selectedSource || ''}
                    options={educatorOptions}
                    palette={palette}
                    disabled={busy}
                    onSelect={(nextSource) => {
                      setBrowse((prev) => ({
                        ...prev,
                        selectedSource: nextSource || null
                      }));
                      setPage(1);
                    }}
                  />
                </View>
              )}

              {!subject && (
                <View style={s.filterGrid}>
                  {(sectionHasEducator(section) || !section) && (
                    <DropdownField
                      compact
                      label="Educator"
                      value={selectedSource || ''}
                      options={educatorOptions}
                      palette={palette}
                      disabled={busy}
                      onSelect={(nextSource) => {
                        setBrowse((prev) => ({
                          ...prev,
                          selectedSource: nextSource || null
                        }));
                        setPage(1);
                      }}
                    />
                  )}
                  <DropdownField
                    compact
                    label="Year"
                    value={browseYear || 'all'}
                    options={yearOptions}
                    palette={palette}
                    disabled={busy}
                    onSelect={(nextYear) => {
                      setBrowse((prev) => ({
                        ...prev,
                        browseYear: nextYear === 'all' ? 'all' : (nextYear as AcademicYear),
                        semester: null
                      }));
                      setPage(1);
                    }}
                  />
                  <DropdownField
                    compact
                    label="Semester"
                    value={semester === null ? '' : String(semester)}
                    options={semesterOptions}
                    palette={palette}
                    disabled={busy}
                    onSelect={(nextSem) => {
                      setBrowse((prev) => ({
                        ...prev,
                        semester: nextSem ? Number(nextSem) : null
                      }));
                      setPage(1);
                    }}
                  />
                  {(tab === 'search' || !section) && (
                    <DropdownField
                      compact
                      label="Category"
                      value={section || ''}
                      options={typeOptions}
                      palette={palette}
                      disabled={busy}
                      onSelect={(nextType) => {
                        setBrowse((prev) => ({
                          ...prev,
                          section: (nextType || null) as MaterialSection | null,
                          selectedSource:
                            nextType === 'pyq' || nextType === 'syllabus' ? null : prev.selectedSource
                        }));
                        setPage(1);
                      }}
                    />
                  )}
                </View>
              )}

              <View style={s.row}>
                <Action
                  label="Search"
                  secondary
                  theme={prefs.theme}
                  disabled={busy || loading}
                  onPress={() => {
                    setPage(1);
                    setSearch(query.trim());
                    setRevision((v) => v + 1);
                  }}
                />
                {subject && (sectionHasEducator(section) || !section) && (
                <View style={s.filterGrid}>
                  <DropdownField
                    compact
                    label="Educator"
                    value={selectedSource || ''}
                    options={educatorOptions}
                    palette={palette}
                    disabled={busy}
                    onSelect={(nextSource) => {
                      setBrowse((prev) => ({
                        ...prev,
                        selectedSource: nextSource || null
                      }));
                      setPage(1);
                    }}
                  />
                </View>
              )}

              {!subject && (
                  <Action
                    label="Year list"
                    secondary
                    theme={prefs.theme}
                    disabled={busy || loading}
                    onPress={openYearList}
                  />
                )}
                {hasActiveFilters && (
                  <Action
                    label="Clear filters"
                    secondary
                    theme={prefs.theme}
                    disabled={busy || loading}
                    onPress={clearAllFilters}
                  />
                )}
                <Action
                  label="Refresh"
                  secondary
                  theme={prefs.theme}
                  disabled={busy || loading}
                  onPress={() => setRevision((v) => v + 1)}
                />
              </View>
            </>
          )}
        </View>
      )}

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

      {busy && (
        <View style={s.status}>
          <ActivityIndicator color={palette.accent} />
          <Text style={[s.muted, { color: palette.muted }]}>
            {fraction > 0 ? `${Math.round(fraction * 100)}%` : 'Please wait…'}
          </Text>
          <Action
            label="Cancel download"
            secondary
            theme={prefs.theme}
            onPress={() =>
              void downloads().then((manager) => manager.cancel(readerOwner))
            }
          />
        </View>
      )}

      {!!notice && (
        <Text accessibilityLiveRegion="polite" style={[s.notice, { color: palette.bannerText }]}>
          {notice}
        </Text>
      )}

      {sourcesLoading && isFlowSelectionView && (
        <ActivityIndicator accessibilityLabel="Updating educator counts" color={palette.accent} style={{ marginTop: 6 }} />
      )}

      {tab === 'profile' ? (
        <FadeSlideIn transitionKey="profile" style={{ flex: 1 }}>
          <Animated.ScrollView
            onScroll={scrollHandler}
            scrollEventThrottle={16}
            contentContainerStyle={s.profileBody}
          >
          <View style={[s.formCard, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
            <View style={s.formField}>
              <Text style={[s.fieldLabel, { color: palette.faint }]}>NAME</Text>
              <TextInput
                accessibilityLabel="Name"
                placeholder="Your name"
                placeholderTextColor={palette.faint}
                value={owner ? accountName : prefs.displayName}
                editable={!owner}
                onChangeText={(value) => onUpdatePref('displayName', value)}
                style={[
                  s.input,
                  {
                    backgroundColor: palette.panel,
                    borderColor: palette.line,
                    color: owner ? palette.muted : palette.text
                  }
                ]}
              />
            </View>

            <View style={s.formField}>
              <Text style={[s.fieldLabel, { color: palette.faint }]}>ROLL NUMBER — OPTIONAL</Text>
              <TextInput
                accessibilityLabel="Roll number"
                placeholder="Optional — add it if you want it on your profile"
                placeholderTextColor={palette.faint}
                value={prefs.rollNumber}
                onChangeText={(value) => onUpdatePref('rollNumber', value)}
                style={[s.input, { backgroundColor: palette.panel, borderColor: palette.line, color: palette.text }]}
              />
            </View>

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
                accessibilityRole="button"
                accessibilityState={{ selected: prefs.year === '' }}
                onPress={() => {
                  onUpdatePref('year', '');
                  onUpdatePref('semester', null);
                  setBrowse((prev) => ({ ...prev, browseYear: null, semester: null }));
                }}
                style={[
                  s.askYearPill,
                  {
                    backgroundColor: prefs.year === '' ? palette.ink : palette.panel,
                    borderColor: prefs.year === '' ? palette.ink : palette.line
                  }
                ]}
              >
                <Text style={[s.segBtnText, { color: prefs.year === '' ? palette.inkText : palette.muted }]}>
                  {prefs.year === '' ? '✓ Ask year when browsing' : 'Ask year every time in Browse'}
                </Text>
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
                options={typeOptions.map((opt) =>
                  opt.value === '' ? { ...opt, value: 'all', label: 'All study materials' } : opt
                )}
                palette={palette}
                onSelect={(value) => onUpdatePref('preferredType', (value || 'all') as PreferredMaterialType)}
              />
            </View>

            <View style={s.formField}>
              <Text style={[s.fieldLabel, { color: palette.faint }]}>APPEARANCE</Text>
              <View style={s.segRow}>
                {(['light', 'dark'] as const).map((mode) => {
                  const active = prefs.theme === mode;
                  return (
                    <Pressable
                      key={mode}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => onUpdatePref('theme', mode)}
                      style={[
                        s.segBtn,
                        {
                          backgroundColor: active ? palette.ink : palette.panel,
                          borderColor: active ? palette.ink : palette.line
                        }
                      ]}
                    >
                      <Text style={[s.segBtnText, { color: active ? palette.inkText : palette.muted }]}>
                        {mode === 'light' ? 'Light' : 'Dark'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <Text style={[s.muted, { color: palette.muted }]}>
              Academic year, semester, branch, and educator preferences customize the Relevant for You section on Home and prefill Browse filters.
            </Text>
          </View>

          <View style={[s.groupCard, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
            <View style={s.setRow}>
              <View style={[s.tile, { backgroundColor: palette.cardAlt }]}>
                <UserIcon color={palette.text} size={20} />
              </View>
              <View style={s.grow}>
                <Text style={[s.setRowTitle, { color: palette.text }]}>
                  {owner ? accountName : 'Guest mode'}
                </Text>
                <Text style={[s.setRowCopy, { color: palette.muted }]}>
                  {!owner
                    ? 'Browsing free — Unit 1 notes of every subject are free as a guest; Unit 2+ needs an account.'
                    : `${accountEmail ? `${accountEmail} · ` : ''}${online ? 'Online · Full catalogue access' : 'Offline · Saved PDFs only'}`}
                </Text>
              </View>
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={() => handleTabSelect('downloads')}
              style={({ pressed }) => [
                s.setRow,
                { borderTopWidth: 1, borderTopColor: palette.lineSoft },
                pressed && { opacity: 0.78 }
              ]}
            >
              <View style={[s.tile, { backgroundColor: palette.cardAlt }]}>
                <DownloadIcon color={palette.text} size={20} />
              </View>
              <View style={s.grow}>
                <Text style={[s.setRowTitle, { color: palette.text }]}>Downloads</Text>
                <Text style={[s.setRowCopy, { color: palette.muted }]}>
                  {local.length} {local.length === 1 ? 'document' : 'documents'} · {displaySize(totalSavedBytes)} stored privately inside the app.
                </Text>
              </View>
              <Text style={[s.chevGlyph, { color: palette.faint }]}>›</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={owner ? signOut : onSignIn}
              style={({ pressed }) => [
                s.setRow,
                { borderTopWidth: 1, borderTopColor: palette.lineSoft },
                pressed && !busy && { opacity: 0.78 }
              ]}
            >
              <View style={[s.tile, { backgroundColor: palette.cardAlt }]}>
                <LockIcon color={palette.text} size={20} />
              </View>
              <View style={s.grow}>
                <Text style={[s.setRowTitle, { color: palette.text }]}>
                  {owner ? 'Sign out' : 'Sign in / Create account'}
                </Text>
                <Text style={[s.setRowCopy, { color: palette.muted }]}>
                  {owner ? 'Removes local offline PDFs on this device.' : 'Google or email — unlocks Unit 2+ notes.'}
                </Text>
              </View>
              <Text style={[s.chevGlyph, { color: palette.faint }]}>›</Text>
            </Pressable>
          </View>

          <View style={[s.groupCard, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
            <Pressable
              accessibilityRole="button"
              onPress={openRelevantInBrowse}
              style={({ pressed }) => [s.setRow, pressed && { opacity: 0.78 }]}
            >
              <View style={[s.tile, { backgroundColor: palette.cardAlt }]}>
                <CalendarIcon color={palette.text} size={20} />
              </View>
              <View style={s.grow}>
                <Text style={[s.setRowTitle, { color: palette.text }]}>Relevant notes shortcut</Text>
                <Text style={[s.setRowCopy, { color: palette.muted }]}>
                  Open Browse filtered to {profileSummary}.
                </Text>
              </View>
              <Text style={[s.chevGlyph, { color: palette.faint }]}>›</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => openInfo('about')}
              style={({ pressed }) => [
                s.setRow,
                { borderTopWidth: 1, borderTopColor: palette.lineSoft },
                pressed && { opacity: 0.78 }
              ]}
            >
              <View style={[s.tile, { backgroundColor: palette.cardAlt }]}>
                <MoonIcon color={palette.text} size={20} />
              </View>
              <View style={s.grow}>
                <Text style={[s.setRowTitle, { color: palette.text }]}>Who made this app?</Text>
                <Text style={[s.setRowCopy, { color: palette.muted }]}>
                  Two third-year B.Tech students (Ansh & Aditya). Tap to read About.
                </Text>
              </View>
              <Text style={[s.chevGlyph, { color: palette.faint }]}>›</Text>
            </Pressable>
          </View>

          <ProjectLinks theme={prefs.theme} />
          </Animated.ScrollView>
        </FadeSlideIn>
      ) : null}

      <Animated.ScrollView
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        contentContainerStyle={s.list}
        style={{ flex: 1, display: isDashboard ? 'flex' : 'none' }}
      >
        {renderDashboardHeader()}
      </Animated.ScrollView>

      {tab !== 'profile' && (
        <FadeSlideIn
          transitionKey={isDashboard ? 'dashboard' : `${tab}:${browseStep}:${selectedSource || ''}:${subject?._id || ''}`}
          style={{ flex: 1, display: isDashboard ? 'none' : 'flex' }}
        >
          <Animated.FlatList<Subject | Material | LocalDocument>
            data={hideFlatListItems ? [] : records}
            onScroll={scrollHandler}
            scrollEventThrottle={16}
            removeClippedSubviews
            initialNumToRender={8}
            maxToRenderPerBatch={8}
            windowSize={5}
            updateCellsBatchingPeriod={50}
            keyExtractor={(item) =>
              'material' in item ? `${item.material._id}:${item.material.contentHash}` : item._id
            }
            contentContainerStyle={s.list}
            style={{ flex: 1 }}
            ListHeaderComponent={
              !isDashboard && isBrowseTab && browseStep === 'sources' ? (
                <View style={s.flowList}>
                  <Text style={[s.muted, { color: palette.muted }]}>
                    Choose an educator to open their {section ? SECTION_META[section].title.toLowerCase() : 'study materials'}.
                  </Text>
                  {educatorCards.map((item) => (
                    <EducatorCard
                      key={item.source}
                      item={item}
                      palette={palette}
                      onSelect={(chosen) => {
                        setBrowse((prev) => selectEducatorSource(prev, chosen.source, prefs.year));
                        clearBrowseSearch();
                      }}
                    />
                  ))}
                </View>
              ) : !isDashboard && isBrowseTab && browseStep === 'years' ? (
                <View style={s.flowList}>
                  <Text style={[s.muted, { color: palette.muted }]}>
                    {selectedSource
                      ? `Select academic year for ${selectedSource}.`
                      : `Select academic year for ${section ? SECTION_META[section].title : 'subjects'}.`}
                  </Text>
                  {(['1', '2', '3', '4'] as const).map((yr) => {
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
              ) : null
            }
            ListEmptyComponent={
              hideFlatListItems ? null : isFetchingScope ? (
                <SkeletonList count={4} palette={palette} />
              ) : (
                <View style={[s.emptyDashed, { backgroundColor: palette.card, borderColor: palette.line, gap: 10 }]}>
                  <Text style={[s.muted, { color: palette.muted, textAlign: 'center' }]}>
                    {tab === 'downloads'
                      ? libTab === 'saved'
                        ? owner
                          ? 'No bookmarked pages yet. Bookmark a page inside the reader and it will appear here.'
                          : 'Sign in to bookmark pages and save PDFs inside the app.'
                        : owner
                          ? 'No downloaded PDFs yet. Browse materials and tap Download to read offline.'
                          : 'Sign in to download PDFs for offline reading.'
                      : selectedSource
                        ? `No ${section ? SECTION_META[section].title.toLowerCase() : 'materials'} found for ${selectedSource}${browseYear && browseYear !== 'all' ? ` in ${YEAR_LABELS[browseYear]}` : ''} yet.`
                        : 'No matching subjects or materials yet. Try another year/semester or search query.'}
                  </Text>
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
              ) : records.length > 0 || page > 1 ? (
                <View style={s.pagination}>
                  <Action
                    label="Previous"
                    secondary
                    theme={prefs.theme}
                    disabled={busy || loading || page === 1}
                    onPress={() => setPage((value) => value - 1)}
                  />
                  <Text style={[s.muted, { color: palette.muted }]}>Page {page}</Text>
                  <Action
                    label="Next"
                    secondary
                    theme={prefs.theme}
                    disabled={busy || loading || page * 20 >= remote.total}
                    onPress={() => setPage((value) => value + 1)}
                  />
                </View>
              ) : null
            }
            renderItem={({ item }) => {
              if (isBrowseTab && !materialsView) {
                return (
                  <SubjectCard
                    value={item as Subject}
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
                  material={material}
                  subjectName={subject?.name}
                  localDoc={localDoc}
                  stored={stored}
                  owner={owner}
                  online={online}
                  busy={busy}
                  showRemove={tab === 'downloads' && libTab === 'downloaded'}
                  showBookmarkStats={!!localDoc && libTab === 'saved'}
                  palette={palette}
                  onOpen={open}
                  onSave={save}
                  onRemove={remove}
                  onInspect={setInspectedMaterial}
                />
              );
            }}
          />
        </FadeSlideIn>
      )}

        <GlassTabBar tabs={tabs} activeKey={tab} onSelect={handleTabSelect} theme={prefs.theme} />
      </SafeAreaView>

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

      {reader && (
        <View style={s.readerOverlay}>
          <ReaderScreen
            owner={readerOwner}
            material={reader.material}
            path={reader.path}
            online={online}
            canSaveOffline={Boolean(owner)}
            onRequireSignIn={() => {
              setReader(null);
              onSignIn();
            }}
            appTheme={prefs.theme}
            onClose={closeReader}
          />
        </View>
      )}
    </>
  );
}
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
        pressed && { opacity: 0.86 }
      ]}
    >
      <View style={s.itemRow}>
        <View style={[s.sourceDot, { backgroundColor: item.color }]}>
          <Text style={s.sourceDotText}>{initial}</Text>
        </View>
        <View style={s.grow}>
          <Text style={[s.cardTitle, { color: palette.text }]}>{item.source}</Text>
          <Text style={[s.muted, { color: palette.muted }]}>
            {item.subtitle} · {item.materialCount} {item.materialCount === 1 ? 'note' : 'notes'}
            {item.subjectCount > 0 ? ` · ${item.subjectCount} ${item.subjectCount === 1 ? 'subject' : 'subjects'}` : ''}
          </Text>
        </View>
        <Text style={{ color: palette.faint, fontWeight: '700', fontSize: 18 }}>›</Text>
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
        <View style={[s.thumbBadge, { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }]}>
          <Text style={[s.thumbText, { color: palette.accentStrong }]}>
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
        <Text style={{ color: palette.faint, fontWeight: '700', fontSize: 18 }}>›</Text>
      </View>
    </Pressable>
  );
});

const SubjectCard = React.memo(function SubjectCard({
  value,
  palette,
  onSelect
}: {
  value: Subject;
  palette: ThemePalette;
  onSelect: (value: Subject) => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => onSelect(value)}
      style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}
    >
      <View style={s.itemRow}>
        <View style={[s.thumbBadge, { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }]}>
          <Text style={[s.thumbText, { color: palette.accentStrong }]}>SEM {value.semester}</Text>
        </View>
        <View style={s.grow}>
          <Text style={[s.cardTitle, { color: palette.text }]}>{value.name}</Text>
          <Text style={[s.muted, { color: palette.muted }]}>
            {value.code} · {value.syllabusVersion}
            {typeof value.materialCount === 'number'
              ? ` · ${value.materialCount} ${value.materialCount === 1 ? 'file' : 'files'}`
              : ''}
          </Text>
        </View>
        <Text style={{ color: palette.faint, fontWeight: '700' }}>›</Text>
      </View>
    </Pressable>
  );
});

const MaterialCard = React.memo(function MaterialCard({
  material,
  subjectName,
  localDoc,
  stored,
  owner,
  online,
  busy,
  showRemove,
  showBookmarkStats,
  palette,
  onOpen,
  onSave,
  onRemove,
  onInspect
}: {
  material: Material;
  subjectName?: string;
  localDoc: LocalDocument | null;
  stored: boolean;
  owner: string;
  online: boolean;
  busy: boolean;
  showRemove: boolean;
  showBookmarkStats: boolean;
  palette: ThemePalette;
  onOpen: (material: Material) => void;
  onSave: (material: Material) => void;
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
  const displayTitle = formatSimpleMaterialTitle(material, subjectName);
  const pageLabel = formatPageCount(material.pageCount);

  return (
    <View style={[s.materialRowCard, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${displayTitle}`}
        accessibilityHint="Hold to view the full file name"
        disabled={busy}
        onPress={() => onOpen(material)}
        onLongPress={() => onInspect(material)}
        delayLongPress={320}
        style={({ pressed }) => [s.materialTapArea, pressed && !busy && { opacity: 0.72 }]}
      >
        <View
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
        </View>
        <View style={s.grow}>
          <Text numberOfLines={2} style={[s.materialTitle, { color: palette.text }]}>
            {displayTitle}
          </Text>
          <View style={s.materialMetaRow}>
            <Text numberOfLines={1} style={[s.materialMetaText, { color: palette.muted }]}>
              {displaySize(material.size)}
              {pageLabel ? ` · ${pageLabel}` : ''}
              {localDoc && showBookmarkStats
                ? ` · P.${localDoc.page} · ${localDoc.bookmarkCount}★`
                : ''}
            </Text>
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
          disabled={busy}
          onPress={() => onRemove(readableMaterial(material))}
          style={({ pressed }) => [
            s.materialIconBtn,
            { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
            busy && { opacity: 0.45 },
            pressed && !busy && { opacity: 0.72 }
          ]}
        >
          <TrashIcon color={palette.danger} size={18} />
        </Pressable>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={stored ? `${material.title} saved offline` : `Download ${material.title}`}
          disabled={busy || stored || !online}
          onPress={() => onSave(material)}
          style={({ pressed }) => [
            s.materialIconBtn,
            stored
              ? { backgroundColor: 'rgba(22, 163, 74, 0.12)', borderColor: 'rgba(22, 163, 74, 0.32)' }
              : { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
            (busy || (!stored && !online)) && { opacity: 0.42 },
            pressed && !busy && !stored && online && { opacity: 0.72 }
          ]}
        >
          {stored ? (
            <DownloadedIcon color={palette.greenInk} size={20} />
          ) : (
            <DownloadIcon color={palette.text} size={20} />
          )}
        </Pressable>
      )}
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
      onPress={onPress}
      style={[
        s.chip,
        {
          backgroundColor: active ? palette.ink : palette.card,
          borderColor: active ? palette.ink : palette.line
        }
      ]}
    >
      <Text style={[s.chipText, { color: active ? palette.inkText : palette.muted }]}>{label}</Text>
    </Pressable>
  );
});

const s = StyleSheet.create({
  root: { flex: 1 },
  readerOverlay: { ...StyleSheet.absoluteFillObject, zIndex: 20, elevation: 20 },
  header: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingHorizontal: 20, paddingTop: 14, paddingBottom: 8 },
  grow: { flex: 1, minWidth: 0 },
  title: { fontSize: 24, fontWeight: '800' },
  banner: { paddingHorizontal: 20, paddingVertical: 10, fontWeight: '600', fontSize: 13 },
  updateBanner: {
    marginHorizontal: 20,
    marginTop: 4,
    marginBottom: 8,
    borderWidth: 1,
    borderRadius: 16,
    padding: 13,
    gap: 10
  },
  updateTitle: { fontSize: 14, fontWeight: '800' },
  updateBody: { fontSize: 12.5, fontWeight: '600', marginTop: 2, lineHeight: 18 },
  updateActions: { flexDirection: 'row', gap: 8 },
  ctxRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  ctxChip: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  ctxChipText: { fontSize: 12, fontWeight: '700' },
  homeSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 48,
    gap: 8
  },
  searchGlyph: { fontSize: 17, fontWeight: '700' },
  homeSearchInput: { flex: 1, fontSize: 14, fontWeight: '600' },
  clearBtn: { padding: 6 },
  searchHitsWrap: { gap: 8 },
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
  searchBox: { paddingHorizontal: 20, gap: 10, paddingBottom: 4 },
  navRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  crumb: { flex: 1, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  crumbText: { fontSize: 12, fontWeight: '700' },
  heading: { fontSize: 17.5, fontWeight: '800', marginTop: 4 },
  input: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 13, paddingVertical: 12, fontSize: 14.5 },
  chipRow: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 8 },
  chipText: { fontSize: 12.5, fontWeight: '700' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  libTabsWrap: { paddingHorizontal: 20, paddingVertical: 6 },
  pillTabs: { flexDirection: 'row', gap: 8 },
  pillTab: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9 },
  pillTabText: { fontSize: 13, fontWeight: '700' },
  list: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 112, gap: 12 },
  profileBody: { padding: 20, paddingBottom: 112, gap: 14 },
  dashboard: { gap: 13 },
  entries: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  entry: {
    flexGrow: 1,
    flexBasis: 142,
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
    gap: 6
  },
  entryHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2
  },
  entryIconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center'
  },
  entryIconText: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  entryArrow: { fontSize: 15, fontWeight: '800' },
  entryCopy: { fontSize: 12.5, lineHeight: 17, fontWeight: '500' },
  entryMetaTag: { fontSize: 12, fontWeight: '700' },
  credit: { textAlign: 'center', lineHeight: 22, padding: 8, fontSize: 13 },
  resume: {
    width: 252,
    minHeight: 156,
    marginRight: 13,
    borderRadius: 16,
    padding: 16,
    justifyContent: 'space-between',
    gap: 8,
    overflow: 'hidden'
  },
  resumeTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  resumeTag: { color: '#FBBF24', fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8 },
  resumeBadge: {
    backgroundColor: 'rgba(10, 10, 12, 0.65)',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 4
  },
  resumeBadgeText: { color: '#FFFFFF', fontSize: 10.5, fontWeight: '700' },
  resumeTitle: { color: '#FFFFFF', fontWeight: '800', fontSize: 17 },
  resumeCopy: { color: 'rgba(255, 255, 255, 0.82)', fontSize: 12, fontWeight: '600' },
  resumeBarTrack: { height: 4, borderRadius: 99, backgroundColor: 'rgba(255, 255, 255, 0.22)', overflow: 'hidden' },
  resumeBarFill: { height: '100%', backgroundColor: '#FFFFFF', borderRadius: 99 },
  card: { borderWidth: 1, borderRadius: 22, padding: 18, gap: 10 },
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
  materialMetaText: { fontSize: 12, fontWeight: '600', flexShrink: 1 },
  materialIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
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
  flowList: { gap: 13 },
  filterGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  formCard: { borderWidth: 1, borderRadius: 24, padding: 20, gap: 15 },
  formField: { gap: 7 },
  askYearPill: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 9,
    paddingHorizontal: 12,
    alignItems: 'center'
  },
  groupCard: { borderWidth: 1, borderRadius: 24, overflow: 'hidden' },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingVertical: 16, paddingHorizontal: 18 },
  tile: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  setRowTitle: { fontSize: 15, fontWeight: '700' },
  setRowCopy: { fontSize: 12.5, fontWeight: '500', lineHeight: 18, marginTop: 2 },
  chevGlyph: { fontSize: 20, fontWeight: '700' },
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
  status: { padding: 12, gap: 8, alignItems: 'center' },
  notice: { paddingHorizontal: 20, lineHeight: 20, marginTop: 6, fontWeight: '600', fontSize: 13 },
  privateNote: { textAlign: 'center', padding: 12, fontSize: 12.5 },
  pagination: { padding: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }
});
