import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAnnouncementSection } from './AnnouncementSection';
import type { ReleasePanelProps } from './DeveloperNotificationBell';
import { useDeveloperNotifications } from './DeveloperNotificationBell';
import IconButton from './IconButton';
import { BackIcon, BellIcon } from './StudyArtwork';
import { Text } from './Typography';
import type { Announcement } from '../services/announcements-model';
import type { DeveloperNotice } from '../services/developer-notices-model';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';

type NoticeTab = 'Official' | 'Developer';
type Trigger = React.MutableRefObject<(() => void) | null>;

export default function NotificationCenter({
  theme, online, openOfficial, openDeveloper, onLatestItem, onLatestChange, onOfficialUnreadChange, ...release
}: ReleasePanelProps & {
  theme: ThemeMode;
  online: boolean;
  openOfficial: Trigger;
  openDeveloper: Trigger;
  onLatestItem: (item: Announcement | null) => void;
  onLatestChange: (info: { latest: DeveloperNotice | null; unreadCount: number }) => void;
  onOfficialUnreadChange?: (count: number) => void;
}) {
  const palette = getTheme(theme);
  const [tab, setTab] = useState<NoticeTab | null>(null);
  const official = useAnnouncementSection({ theme, online, expanded: tab === 'Official', onLatestItem });
  const developer = useDeveloperNotifications({ theme, online, expanded: tab === 'Developer', onLatestChange, ...release });
  const unread = official.unreadCount + developer.unreadCount;
  const close = () => setTab(null);

  useEffect(() => {
    onOfficialUnreadChange?.(official.unreadCount);
  }, [official.unreadCount, onOfficialUnreadChange]);

  useEffect(() => {
    openOfficial.current = () => setTab('Official');
    openDeveloper.current = () => setTab('Developer');
    return () => {
      openOfficial.current = null;
      openDeveloper.current = null;
    };
  }, [openOfficial, openDeveloper]);

  return (
    <>
      <IconButton
        label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        palette={palette}
        onPress={() => setTab(developer.unreadCount > 0 && official.unreadCount === 0 ? 'Developer' : 'Official')}
        icon={color => (
          <View>
            <BellIcon color={color} />
            {unread > 0 && <View style={[s.dot, { backgroundColor: palette.danger, borderColor: palette.cardAlt }]} />}
          </View>
        )}
      />
      <Modal visible={tab !== null} animationType="slide" onRequestClose={close}>
        <SafeAreaView style={[s.screen, { backgroundColor: palette.panel }]}>
          <View style={s.row}>
            <IconButton label="Close notifications" palette={palette} onPress={close} icon={color => <BackIcon color={color} />} />
            <Text accessibilityRole="header" style={[s.heading, { color: palette.text }]}>Notifications</Text>
          </View>
          <View
            style={[s.tabTrack, { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }]}
            accessibilityRole="tablist"
          >
            {(['Official', 'Developer'] as const).map(name => {
              const count = name === 'Official' ? official.unreadCount : developer.unreadCount;
              const selected = name === tab;
              return (
                <Pressable
                  key={name}
                  accessibilityRole="tab"
                  accessibilityLabel={count ? `${name}, ${count} unread` : name}
                  accessibilityState={{ selected }}
                  onPress={() => setTab(name)}
                  style={[
                    s.tab,
                    selected && [
                      s.tabActive,
                      {
                        backgroundColor: palette.card,
                        shadowColor: '#0F1115',
                        shadowOpacity: theme === 'dark' ? 0.28 : 0.08
                      }
                    ]
                  ]}
                >
                  <Text
                    style={[
                      { color: selected ? palette.text : palette.muted, fontWeight: '700' },
                      count > 0 && s.tabularNums
                    ]}
                  >
                    {name}{count > 0 ? ` · ${count}` : ''}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {tab === 'Official' ? official.content : developer.content}
        </SafeAreaView>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 18, paddingTop: 6, paddingBottom: 8, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tabTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: 14,
    padding: 4
  },
  heading: { fontSize: 18, fontWeight: '800', flexShrink: 1 },
  tab: { flex: 1, minHeight: 40, borderRadius: 10, justifyContent: 'center', alignItems: 'center', padding: 8 },
  tabActive: { elevation: 2, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  tabularNums: { fontVariant: ['tabular-nums'] },
  dot: { position: 'absolute', top: -2, right: -4, width: 10, height: 10, borderRadius: 5, borderWidth: 2 }
});
