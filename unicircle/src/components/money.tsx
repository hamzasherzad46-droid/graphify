import { Text, TextInput } from 'react-native';
import { Row } from './ui';
import { colors, radius, type } from '@/lib/theme';

/** A compact £ amount field. */
export function MoneyInput({ value, onChange, width = 110 }: { value: string; onChange: (v: string) => void; width?: number }) {
  return (
    <Row
      gap={2}
      style={{ width, height: 46, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}
    >
      <Text style={[type.body, { color: colors.textMuted }]}>£</Text>
      <TextInput
        value={value}
        onChangeText={(t) => onChange(t.replace(/[^0-9.]/g, ''))}
        keyboardType="decimal-pad"
        placeholder="0"
        placeholderTextColor={colors.textFaint}
        style={[type.bodyStrong, { flex: 1, minWidth: 0, width: width - 44, textAlign: 'right', paddingVertical: 0, outlineStyle: 'none' } as object]}
      />
    </Row>
  );
}
