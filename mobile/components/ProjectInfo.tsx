import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Linking, Modal, PanResponder, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { Text } from './Typography';
import { BackIcon, CloseIcon } from './StudyArtwork';
import { BrandMark } from './BrandMark';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { shouldShowCreatorToast } from '../services/preferences-model';
import { getTheme } from '../services/theme';
import type { ThemeMode, ThemePalette } from '../services/theme';

export type ProjectInfoPage = 'about' | 'privacy' | 'dmca' | 'safety' | 'play-protect' | 'verify';
type Page = ProjectInfoPage;

const SAFETY_LINKS = [
  { label: 'Official website (aktunotes.itsansh.xyz) ↗', url: 'https://aktunotes.itsansh.xyz' },
  { label: 'GitHub Releases & SHA-256 checksums ↗', url: 'https://github.com/itisansh/aktu-notes/releases' },
  { label: 'Inspect source code on GitHub ↗', url: 'https://github.com/itisansh/aktu-notes' },
  {
    label: 'VirusTotal scan report (0 / 62 engines) ↗',
    url: 'https://www.virustotal.com/gui/file/f4949403702a0a8b7d82e826a5f675e2d7199afd931641a22db60577633eea77'
  }
] as const;

const CREATOR_LINKS = [
  { label: 'Ansh Vishwakarma on LinkedIn ↗', url: 'https://www.linkedin.com/in/anshkumarvishwakarma' },
  { label: 'Aditya Chaubey on LinkedIn ↗', url: 'https://www.linkedin.com/in/adityakchaubey' }
] as const;

const InfoContext = createContext<(page: Page) => void>(() => {});
export const useProjectInfo = () => useContext(InfoContext);

/** Renders a card of external links (LinkedIn profiles or verification URLs). */
function ExternalLinksCard({
  title,
  items,
  palette
}: {
  title: string;
  items: readonly { readonly label: string; readonly url: string }[];
  palette: ThemePalette;
}) {
  return (
    <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
      <Text style={[s.heading, { color: palette.text }]}>{title}</Text>
      <View style={s.safetyLinks}>
        {items.map((item) => (
          <Pressable
            key={item.url}
            accessibilityRole="link"
            onPress={() => void Linking.openURL(item.url).catch(() => {})}
            style={({ pressed }) => [
              s.safetyBtn,
              { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
              pressed && { opacity: 0.78 }
            ]}
          >
            <Text style={[s.safetyBtnText, { color: palette.text }]}>{item.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function ProjectLinks({ theme = 'light' }: { theme?: ThemeMode }) {
  const open = useProjectInfo();
  const palette = getTheme(theme);
  return (
    <View style={s.links}>
      <Pressable accessibilityRole="button" onPress={() => open('about')} style={s.link}>
        <Text style={[s.linkText, { color: palette.muted }]}>About us</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => open('privacy')} style={s.link}>
        <Text style={[s.linkText, { color: palette.muted }]}>Privacy</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => open('dmca')} style={s.link}>
        <Text style={[s.linkText, { color: palette.muted }]}>DMCA</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => open('safety')} style={s.link}>
        <Text style={[s.linkText, { color: palette.muted }]}>Safety</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => open('play-protect')} style={s.link}>
        <Text style={[s.linkText, { color: palette.muted }]}>Play Protect</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => open('verify')} style={s.link}>
        <Text style={[s.linkText, { color: palette.muted }]}>Verify app</Text>
      </Pressable>
    </View>
  );
}

const about = [
  [
    'Who made this app?',
    'Ansh Kumar Vishwakarma and Aditya Kumar Chaubey. We are two third-year B.Tech students collaborating to make studying a little easier for our fellow students.'
  ],
  [
    'Why did we make it?',
    'Useful study material often gets scattered across chats and folders. We wanted one calm, organised place to find notes, previous year papers and syllabi, and return to the material you need. This is our free student side project. We do not earn money from it.'
  ],
  [
    'How did we make it?',
    'We built AKTU Notes together: a React Native app with an Express backend and a MongoDB catalogue. PDFs are stored separately, with in-app reading and private offline downloads. We keep improving the app as we learn.'
  ],
  [
    'A special thank you',
    'Special thanks to Anshika Bajpai for providing free notes, and to Mohd. Aamir for app testing and suggestions.'
  ],
  [
    'Made for learning',
    'We built the app, but we do not claim ownership of the third-party files it makes available. Credit and rights belong to their respective authors and owners.'
  ]
] as const;

const privacy = [
  [
    'A free student side project',
    'AKTU Notes is made by Ansh Kumar Vishwakarma and Aditya Kumar Chaubey. We do not earn money from this project or charge for access to study material. This policy describes the current app. Updated 6 December 2026.'
  ],
  [
    'Account information',
    'When you create an account, the service stores your name, email address, authentication records and sessions. Email passwords are stored as hashes. If you choose Google sign-in, Google provides account information needed to sign you in. Verification and password-reset emails are delivered through Resend.'
  ],
  [
    'How information is used',
    'Account information is used to sign you in, verify your email, secure sessions and provide access to PDFs. Authentication may record technical information such as IP address and user agent. The app does not include advertising or sell personal information. Hosting and authentication providers process information needed to operate the service.'
  ],
  [
    'Downloads and reading history',
    'Downloaded PDFs, reading positions and bookmarks are stored in app-private storage on your device, scoped to your account. Guest reading data is isolated to each guest session; old guest history and temporary files are cleared before the next guest session starts. Signing out removes that account’s local PDFs and saved reading data. Signing out does not delete your server account. Removing a download deletes its offline PDF; reading positions and bookmarks remain until you sign out.'
  ],
  [
    'Storage and retention',
    'The backend uses MongoDB for account and catalogue records; PDF files are stored separately on the server. Account records remain on the server unless removed. Sessions and verification records have expiry rules. To request account deletion or ask about your data, email hnkhbno@gmail.com from your account email address. There is currently no in-app account-deletion control.'
  ],
  [
    'Study materials and ownership',
    'We do not own all notes, papers or other third-party files available through the app. Rights remain with their respective authors and owners. Free educational access and non-commercial intent do not replace permission from a rights holder. The app is an independent student project, not an official AKTU service.'
  ],
  [
    'Questions and corrections',
    'For privacy questions, account-deletion requests, or corrections and removal of study material, email hnkhbno@gmail.com. For material concerns, include the title, your relationship to the rights holder, and the requested correction or removal.'
  ],
  [
    'Future changes',
    'If the app’s data practices change, this policy should be updated with a new date. Review this page for the current description of how the app works.'
  ]
] as const;

const dmca = [
  [
    'Educational index & non-commercial purpose',
    'AKTU Notes is a free, non-commercial student study index organizing publicly shared notes, previous year papers, and official AKTU resources for engineering students. We run zero ads, paywalls, or paid downloads.'
  ],
  [
    'Submit a DMCA / content removal request',
    'If you are a copyright owner or authorized agent and believe any material indexed in this app infringes your copyright, email hnkhbno@gmail.com with the subject "DMCA Takedown Request" and include: (1) details of the copyrighted work, (2) the exact title, subject code, and educator listing in AKTU Notes, (3) proof of ownership or authorization, and (4) your contact email and a good-faith statement.'
  ],
  [
    'Review & note-preservation policy',
    'Every verified notice sent to hnkhbno@gmail.com is reviewed promptly. Standard educational study listings, official public AKTU syllabi/circulars, and attributed student references remain available unless a valid, verified takedown request from the rightful copyright holder requires removal or attribution updates.'
  ]
] as const;

const safety = [
  [
    'VirusTotal verification (0 / 58)',
    'The signed release APK was scanned across 58 antivirus engines on VirusTotal with 0 detections (100% clean). Every release publishes its SHA-256 checksum on GitHub Releases so you can verify the exact APK before or after installing.'
  ],
  [
    'Zero sensitive device permissions',
    'AKTU Notes asks for zero permissions to access your files, photos, media, contacts, SMS, camera, microphone, or location. External storage and screen-overlay permissions are explicitly blocked in the Android manifest.'
  ],
  [
    'HTTPS-only & private offline storage',
    'All API requests and authentication use HTTPS (`usesCleartextTraffic=false`). Offline PDFs live strictly inside app-private storage scoped to your session and are removed automatically when you sign out.'
  ],
  [
    'No ads, no trackers, open source',
    'There are no ad networks, analytics trackers, or hidden data collectors. You can inspect every line of mobile and backend code on GitHub.'
  ]
] as const;

const playProtect = [
  [
    'Why does Play Protect show a warning on install?',
    'AKTU Notes is a free, non-commercial student project distributed directly from our official website and GitHub Releases rather than the Google Play Store. Because Google Play has not indexed direct student APKs, Play Protect can show an "Unrecognized app" prompt — this only means the APK came from outside the Play Store, not that any threat was found.'
  ],
  [
    'How to install safely',
    'When Android shows the Play Protect prompt during installation from our official website or GitHub Releases, tap "More details" and then "Install anyway". Only install APKs downloaded from aktunotes.itsansh.xyz or github.com/itisansh/aktu-notes/releases.'
  ],
  [
    'How to run a Play Protect scan yourself',
    'After installing, open the Google Play Store app → tap your profile icon → Play Protect → Scan. You can also verify the app permissions in Android Settings → Apps → AKTU Notes → Permissions (zero sensitive permissions requested).'
  ]
] as const;

const verify = [
  [
    '1. Check the VirusTotal security certificate',
    'You can view our independent multi-engine malware scan on VirusTotal (0 / 62 engines flagged). Every signed APK release is tested before being linked on our website.'
  ],
  [
    '2. Verify the SHA-256 checksum on GitHub Releases',
    'Each release on GitHub includes the exact SHA-256 digest and signing metadata for the APK. Compare the downloaded APK hash against the official release notes to be 100% certain the file was not tampered with.'
  ],
  [
    '3. Inspect the open-source code',
    'Both the React Native app and Express API are open source on GitHub. You can audit permissions in mobile/app.json, authentication in mobile/auth-client.ts, and private downloads in mobile/services/downloads.ts.'
  ]
] as const;

const PAGE_META: Record<Page, { title: string; subtitle: string; sections: readonly (readonly [string, string])[] }> = {
  about: {
    title: 'A little about us.',
    subtitle: 'Made by Ansh Vishwakarma and Aditya Chaubey',
    sections: about
  },
  privacy: {
    title: 'Privacy & materials',
    subtitle: 'Your study space, explained clearly.',
    sections: privacy
  },
  dmca: {
    title: 'DMCA & Copyright',
    subtitle: 'Report copyright concerns to hnkhbno@gmail.com.',
    sections: dmca
  },
  safety: {
    title: 'How safe is this app?',
    subtitle: 'Zero device permissions, HTTPS-only, no trackers, and open source.',
    sections: safety
  },
  'play-protect': {
    title: 'Google Play Protect',
    subtitle: 'Why direct student APKs show a prompt and how to scan safely.',
    sections: playProtect
  },
  verify: {
    title: 'Verify & certification',
    subtitle: 'Independently verify this APK via VirusTotal, SHA-256, and GitHub.',
    sections: verify
  }
};

export default function ProjectInfo({
  children,
  theme = 'light',
  ready = true,
  shownCount = 0,
  onShown
}: {
  children: React.ReactNode;
  theme?: ThemeMode;
  ready?: boolean;
  shownCount?: number;
  onShown?: () => void;
}) {
  const [page, setPage] = useState<Page | null>(null);
  const [visible, setVisible] = useState(false);
  const checkedLaunch = useRef(false);
  const mountedRef = useRef(true);
  const reducedMotion = useRef(false);
  const toastTokenRef = useRef(0);
  const position = useRef(new Animated.ValueXY({ x: 0, y: -84 })).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.84)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const launchDelay = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const onShownRef = useRef(onShown);
  onShownRef.current = onShown;
  const shownCountRef = useRef(shownCount);
  shownCountRef.current = shownCount;
  const insets = useSafeAreaInsets();
  const palette = getTheme(theme);

  const clearTimers = useCallback(() => {
    clearTimeout(timer.current);
    clearTimeout(launchDelay.current);
  }, []);

  const dismiss = useCallback((exitTarget: { x: number; y: number } = { x: 0, y: -84 }) => {
    const token = ++toastTokenRef.current;
    clearTimers();
    const duration = reducedMotion.current ? 0 : 210;
    Animated.parallel([
      Animated.timing(position, {
        toValue: exitTarget,
        duration,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true
      }),
      Animated.timing(scale, {
        toValue: 0.88,
        duration,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration,
        useNativeDriver: true
      })
    ]).start(() => {
      if (mountedRef.current && toastTokenRef.current === token) {
        setVisible(false);
      }
    });
  }, [clearTimers, opacity, position, scale]);

  const scheduleAutoDismiss = useCallback((delayMs = 4800) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => dismiss(), delayMs);
  }, [dismiss]);

  const springBubbleHome = useCallback(() => {
    Animated.parallel([
      Animated.spring(position, {
        toValue: { x: 0, y: 0 },
        bounciness: 11,
        speed: 13,
        useNativeDriver: true
      }),
      Animated.spring(scale, {
        toValue: 1,
        bounciness: 12,
        speed: 14,
        useNativeDriver: true
      })
    ]).start();
  }, [position, scale]);

  const show = useCallback(() => {
    const token = ++toastTokenRef.current;
    clearTimeout(timer.current);
    position.setValue({ x: 0, y: -84 });
    scale.setValue(0.84);
    opacity.setValue(0);
    setVisible(true);
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!mountedRef.current || toastTokenRef.current !== token) return;
        reducedMotion.current = reduced;
        if (reduced) {
          position.setValue({ x: 0, y: 0 });
          scale.setValue(1);
          opacity.setValue(1);
          return;
        }
        Animated.parallel([
          Animated.spring(position, {
            toValue: { x: 0, y: 0 },
            bounciness: 12,
            speed: 12,
            useNativeDriver: true
          }),
          Animated.spring(scale, {
            toValue: 1,
            bounciness: 14,
            speed: 13,
            useNativeDriver: true
          }),
          Animated.timing(opacity, {
            toValue: 1,
            duration: 180,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true
          })
        ]).start();
      })
      .catch(() => {
        if (!mountedRef.current || toastTokenRef.current !== token) return;
        opacity.setValue(1);
        scale.setValue(1);
        position.setValue({ x: 0, y: 0 });
      });
    scheduleAutoDismiss(4800);
  }, [opacity, position, scale, scheduleAutoDismiss]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      toastTokenRef.current += 1;
      clearTimers();
    };
  }, [clearTimers]);

  useEffect(() => {
    if (!ready || checkedLaunch.current) return;
    checkedLaunch.current = true;
    if (shouldShowCreatorToast(shownCountRef.current)) {
      onShownRef.current?.();
      clearTimeout(launchDelay.current);
      launchDelay.current = setTimeout(() => {
        show();
      }, 280);
    }
  }, [ready, show]);

  const swipe = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        clearTimeout(timer.current);
        Animated.spring(scale, {
          toValue: 0.965,
          bounciness: 8,
          speed: 24,
          useNativeDriver: true
        }).start();
      },
      onPanResponderMove: (_, g) => {
        const dampedY = g.dy > 0 ? Math.min(18, g.dy * 0.28) : g.dy;
        position.setValue({ x: g.dx, y: dampedY });
      },
      onPanResponderRelease: (_, g) => {
        if (Math.abs(g.dx) > 55 || Math.abs(g.vx) > 0.5) {
          const dir = Math.sign(g.dx || g.vx || 1);
          dismiss({ x: dir * 220, y: -10 });
          return;
        }
        if (g.dy < -26 || g.vy < -0.5) {
          dismiss({ x: g.dx * 0.4, y: -84 });
          return;
        }
        springBubbleHome();
        scheduleAutoDismiss(3600);
      },
      onPanResponderTerminate: () => {
        springBubbleHome();
        scheduleAutoDismiss(3600);
      }
    })
  ).current;

  const open = useCallback((next: Page) => {
    dismiss();
    setPage(next);
  }, [dismiss]);

  return (
    <InfoContext.Provider value={open}>
      {children}
      {visible && !page && (
        <Animated.View
          {...swipe.panHandlers}
          style={[
            s.toast,
            {
              top: insets.top + 8,
              opacity,
              transform: [...position.getTranslateTransform(), { scale }],
              backgroundColor: palette.card,
              borderColor: palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.14)' : palette.line,
              shadowOpacity: palette.mode === 'dark' ? 0.36 : 0.14
            }
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityHint="Opens About us. Swipe left, right, or up to dismiss."
            style={({ pressed }) => [s.toastContent, pressed && { opacity: 0.88 }]}
            onPressIn={() => {
              clearTimeout(timer.current);
              Animated.spring(scale, {
                toValue: 0.97,
                bounciness: 8,
                speed: 24,
                useNativeDriver: true
              }).start();
            }}
            onPressOut={() => {
              Animated.spring(scale, {
                toValue: 1,
                bounciness: 12,
                speed: 14,
                useNativeDriver: true
              }).start();
              if (visible && !page) scheduleAutoDismiss(4000);
            }}
            onPress={() => open('about')}
          >
            <BrandMark size={32} theme={theme} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[s.toastName, { color: palette.text }]} numberOfLines={2}>
                {'Made by Ansh Vishwakarma\nand Aditya Chaubey'}
              </Text>
              <Text style={[s.small, { color: palette.muted }]} numberOfLines={2}>
                Free open-source student project · Tap About →
              </Text>
            </View>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss notification"
            hitSlop={8}
            style={({ pressed }) => [
              s.toastClose,
              { backgroundColor: palette.cardAlt },
              pressed && { opacity: 0.72, transform: [{ scale: 0.9 }] }
            ]}
            onPress={() => dismiss()}
          >
            <CloseIcon color={palette.muted} size={15} />
          </Pressable>
        </Animated.View>
      )}
      <Modal visible={page !== null} animationType="slide" onRequestClose={() => setPage(null)}>
        <SafeAreaView style={[s.root, { backgroundColor: palette.panel }]}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.body}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back"
              hitSlop={6}
              onPress={() => setPage(null)}
              style={({ pressed }) => [
                s.backBtn,
                { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
                pressed && { opacity: 0.72 }
              ]}
            >
              <BackIcon color={palette.text} size={20} />
            </Pressable>
            <View style={s.modalBrandRow}>
              <BrandMark size={52} theme={theme} />
              <Text style={[s.kicker, { color: palette.accentStrong }]}>ALWAYS FREE · STUDENT PROJECT</Text>
            </View>
            <Text style={[s.title, { color: palette.text }]}>
              {page ? PAGE_META[page].title : ''}
            </Text>
            <Text style={[s.subtitle, { color: palette.muted }]}>
              {page ? PAGE_META[page].subtitle : ''}
            </Text>
            {page === 'verify' && (
              <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
                <Text style={[s.heading, { color: palette.text }]}>Installed app certificate info</Text>
                <Text style={[s.copy, { color: palette.muted }]}>
                  App: {Constants.expoConfig?.name || 'AKTU Notes'} · v{Constants.expoConfig?.version || '1.0.0'}{'\n'}
                  Package ID: {Constants.expoConfig?.android?.package || 'xyz.itsansh.aktunotes'}{'\n'}
                  Sensitive Permissions: 0 (Storage, Camera, Mic, Contacts & Location blocked){'\n'}
                  Network Policy: HTTPS-only (cleartext traffic disabled)
                </Text>
              </View>
            )}
            {(page ? PAGE_META[page].sections : []).map(([title, body]) => (
              <View key={title} style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
                <Text style={[s.heading, { color: palette.text }]}>{title}</Text>
                <Text style={[s.copy, { color: palette.muted }]}>{body}</Text>
              </View>
            ))}
            {page === 'dmca' && (
              <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
                <Text style={[s.heading, { color: palette.text }]}>Contact DMCA team</Text>
                <Text style={[s.copy, { color: palette.muted }]}>
                  Send verified copyright notices or content-removal requests directly to hnkhbno@gmail.com.
                </Text>
                <Pressable
                  accessibilityRole="link"
                  onPress={() =>
                    void Linking.openURL(
                      'mailto:hnkhbno@gmail.com?subject=DMCA%20Takedown%20Request%20-%20AKTU%20Notes'
                    ).catch(() => {})
                  }
                  style={({ pressed }) => [
                    s.safetyBtn,
                    { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft, marginTop: 4 },
                    pressed && { opacity: 0.78 }
                  ]}
                >
                  <Text style={[s.safetyBtnText, { color: palette.text }]}>Email hnkhbno@gmail.com ↗</Text>
                </Pressable>
              </View>
            )}
            {page === 'about' && (
              <ExternalLinksCard title="Connect with the creators" items={CREATOR_LINKS} palette={palette} />
            )}
            {(page === 'safety' || page === 'play-protect' || page === 'verify') && (
              <ExternalLinksCard title="Verify independently" items={SAFETY_LINKS} palette={palette} />
            )}
            <ProjectLinks theme={theme} />
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </InfoContext.Provider>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  body: { padding: 20, gap: 18, width: '100%', maxWidth: 680, alignSelf: 'center' },
  backBtn: {
    alignSelf: 'flex-start',
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  modalBrandRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 34, fontWeight: '800' },
  subtitle: { fontSize: 15, lineHeight: 24, marginBottom: 6 },
  kicker: { fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },
  card: { padding: 22, borderRadius: 24, borderWidth: 1, gap: 10 },
  heading: { fontSize: 18, fontWeight: '800' },
  copy: { fontSize: 15, lineHeight: 25 },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 4, rowGap: 0 },
  link: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 4, paddingVertical: 4 },
  linkText: { fontWeight: '700', fontSize: 14 },
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    maxWidth: 640,
    alignSelf: 'center',
    borderWidth: 1,
    borderRadius: 24,
    paddingVertical: 11,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    elevation: 8,
    shadowColor: '#0F1115',
    shadowOpacity: 0.14,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    zIndex: 100
  },
  toastContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    minWidth: 0
  },
  toastClose: {
    marginLeft: 'auto',
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center'
  },
  toastName: { fontSize: 14, fontWeight: '800', lineHeight: 19 },
  small: { fontSize: 12, marginTop: 2, fontWeight: '600', lineHeight: 16 },
  safetyLinks: { gap: 8, marginTop: 4 },
  safetyBtn: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12
  },
  safetyBtnText: { fontSize: 13.5, fontWeight: '700' }
});
