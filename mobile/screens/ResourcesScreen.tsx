import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ResourceCard from '../components/ResourceCard';
import ResourceSection from '../components/ResourceSection';
import { BackIcon } from '../components/StudyArtwork';
import { Text } from '../components/Typography';
import resourcesData from '../data/resources.json';
import {
  groupResourcesBySection,
  isAllowedResourceUrl,
  parseResourcesConfig,
  RESOURCES_FOOTER_COPY
} from '../services/resources';
import type { ResourceItem } from '../services/resources';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';
import ResourceWebViewScreen, { openExternalResourceUrl } from './ResourceWebViewScreen';

type ActiveWebViewState = {
  title: string;
  url: string;
  note?: string;
  isPayment?: boolean;
};

/**
 * Resources hub screen rendered strictly from mobile/data/resources.json.
 * Routes native targets to existing screens, official external links to
 * ResourceWebViewScreen, and Contact AKTU to phone/website actions.
 */
export default function ResourcesScreen({
  theme,
  onClose,
  onOpenCalculator,
  onOpenResult,
  onOpenNotes,
  onOpenPyq
}: {
  theme: ThemeMode;
  onClose: () => void;
  onOpenCalculator: () => void;
  onOpenResult: () => void;
  onOpenNotes: () => void;
  onOpenPyq: () => void;
}) {
  const palette = getTheme(theme);
  const [activeWebView, setActiveWebView] = useState<ActiveWebViewState | null>(null);
  const [contactExpanded, setContactExpanded] = useState(false);
  const [actionError, setActionError] = useState('');

  const sections = useMemo(() => {
    const items = parseResourcesConfig(resourcesData);
    return groupResourcesBySection(items);
  }, []);

  const handleBackPress = useCallback(() => {
    if (activeWebView) {
      return false;
    }
    onClose();
    return true;
  }, [activeWebView, onClose]);

  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', handleBackPress);
    return () => {
      listener.remove();
    };
  }, [handleBackPress]);

  async function openExternalUrl(rawUrl: string | null) {
    if (!rawUrl) return;
    setActionError('');
    const opened = await openExternalResourceUrl(rawUrl, palette);
    if (!opened) {
      setActionError('Could not open this link in your browser.');
    }
  }

  async function handleCallPhone(phoneNumber: string) {
    setActionError('');
    try {
      await Linking.openURL(`tel:${phoneNumber}`);
    } catch {
      setActionError(`Could not open phone dialer for ${phoneNumber}.`);
    }
  }

  function handleResourcePress(item: ResourceItem) {
    if (item.disabled) return;
    setActionError('');

    if (item.type === 'native' && item.target === 'calculator') {
      onOpenCalculator();
      return;
    }
    if (item.type === 'result' || item.target === 'result') {
      onOpenResult();
      return;
    }
    if (item.type === 'notes' || item.target === 'notes') {
      onOpenNotes();
      return;
    }
    if (item.type === 'pyq' || item.target === 'pyq') {
      onOpenPyq();
      return;
    }
    if (item.type === 'phone') {
      setContactExpanded((prev) => !prev);
      return;
    }
    if (item.type === 'webview' && item.url && isAllowedResourceUrl(item.url)) {
      setActiveWebView({
        title: item.title,
        url: item.url,
        note: item.subtitle,
        isPayment: Boolean(item.isPayment)
      });
    }
  }

  if (activeWebView) {
    return (
      <ResourceWebViewScreen
        theme={theme}
        title={activeWebView.title}
        url={activeWebView.url}
        note={activeWebView.note}
        isPayment={activeWebView.isPayment}
        onClose={() => setActiveWebView(null)}
      />
    );
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[s.root, { backgroundColor: palette.panel }]}>
      <View style={[s.header, { borderBottomColor: palette.lineSoft }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={6}
          onPress={onClose}
          style={({ pressed }) => [
            s.backIconBtn,
            { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
            pressed && { opacity: 0.72 }
          ]}
        >
          <BackIcon color={palette.text} size={20} />
        </Pressable>
        <View style={s.grow}>
          <Text style={[s.brand, { color: palette.accentStrong }]}>AKTU NOTES</Text>
          <Text style={[s.title, { color: palette.text }]}>AKTU Tools</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
        {actionError ? (
          <View style={[s.errorBanner, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
            <Text style={[s.errorText, { color: palette.danger }]}>{actionError}</Text>
          </View>
        ) : null}

        {sections.map((section) => (
          <ResourceSection key={section.id} title={section.title} theme={theme}>
            {section.items.map((item) => {
              const isContact = item.type === 'phone';
              return (
                <View key={item.id} style={s.cardGroup}>
                  <ResourceCard
                    item={item}
                    theme={theme}
                    expanded={isContact && contactExpanded}
                    onPress={() => handleResourcePress(item)}
                    onOpenExternal={item.url ? () => void openExternalUrl(item.url) : undefined}
                  />

                  {isContact && contactExpanded ? (
                    <View
                      style={[
                        s.contactPanel,
                        { backgroundColor: palette.card, borderColor: palette.lineSoft }
                      ]}
                    >
                      {item.phoneNumber ? (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => void handleCallPhone(item.phoneNumber!)}
                          style={({ pressed }) => [
                            s.contactRow,
                            { borderBottomColor: palette.lineSoft, borderBottomWidth: item.url ? 1 : 0 },
                            pressed && { opacity: 0.78 }
                          ]}
                        >
                          <View style={s.contactTextWrap}>
                            <Text style={[s.contactRowLabel, { color: palette.muted }]}>
                              Student Grievance Help Desk
                            </Text>
                            <Text style={[s.contactRowValue, { color: palette.text }]}>
                              {item.phoneNumber}
                            </Text>
                          </View>
                          <Text style={[s.contactAction, { color: palette.accentStrong }]}>Call</Text>
                        </Pressable>
                      ) : null}

                      {item.url && isAllowedResourceUrl(item.url) ? (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() =>
                            setActiveWebView({
                              title: 'AKTU Official Website',
                              url: item.url!,
                              note: 'Official AKTU portal'
                            })
                          }
                          style={({ pressed }) => [s.contactRow, pressed && { opacity: 0.78 }]}
                        >
                          <View style={s.contactTextWrap}>
                            <Text style={[s.contactRowValue, { color: palette.text }]}>
                              Visit aktu.ac.in
                            </Text>
                            <Text style={[s.contactRowLabel, { color: palette.muted }]}>
                              Opens official AKTU website in WebView
                            </Text>
                          </View>
                          <Text style={[s.contactAction, { color: palette.blue }]}>Open</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </ResourceSection>
        ))}

        <Text style={[s.footer, { color: palette.faint }]}>{RESOURCES_FOOTER_COPY}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: {
    flex: 1
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 12,
    borderBottomWidth: 1
  },
  backIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  grow: {
    flex: 1,
    minWidth: 0
  },
  brand: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.5
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    marginTop: 2
  },
  body: {
    padding: 20,
    gap: 20,
    paddingBottom: 36
  },
  cardGroup: {
    gap: 8
  },
  contactPanel: {
    borderWidth: 1,
    borderRadius: 16,
    overflow: 'hidden'
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12
  },
  contactTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  contactRowLabel: {
    fontSize: 12,
    fontWeight: '600'
  },
  contactRowValue: {
    fontSize: 14.5,
    fontWeight: '700'
  },
  contactAction: {
    fontSize: 13,
    fontWeight: '800'
  },
  errorBanner: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600'
  },
  footer: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    paddingHorizontal: 8,
    paddingTop: 4
  }
});
