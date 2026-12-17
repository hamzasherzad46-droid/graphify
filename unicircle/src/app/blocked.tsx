import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Button, Empty, Group, ListItem, SheetHeader } from '@/components/ui';
import { goBack } from '@/components/doc';
import { unblockPerson } from '@/components/safety';
import { personById, useApp } from '@/store';
import { colors, space, type } from '@/lib/theme';

/** People you've blocked, with a way to unblock each. */
export default function Blocked() {
  const s = useApp();
  const insets = useSafeAreaInsets();
  const people = (s.blocked || []).map((id) => personById(s, id));
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Blocked people" onClose={goBack} closeIcon="chevron-back" />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 48 }}>
        <Text style={[type.caption, { marginHorizontal: space.xl, marginTop: space.md, marginBottom: space.lg, lineHeight: 21 }]}>
          You and the people you block can’t find, add or message each other. They aren’t told.
        </Text>
        {people.length ? (
          <Group>
            {people.map((p) => (
              <ListItem
                key={p.id}
                title={p.name}
                subtitle={[p.course, p.university].filter(Boolean).join(' · ')}
                left={<Avatar name={p.name} color={p.color} size={40} />}
                right={<Button label="Unblock" small variant="secondary" onPress={() => unblockPerson(p.id, p.name)} />}
              />
            ))}
          </Group>
        ) : (
          <Empty icon="hand-left-outline" title="Nobody blocked" body="If someone bothers you, open their profile or your chat with them and tap Block." />
        )}
      </ScrollView>
    </View>
  );
}
