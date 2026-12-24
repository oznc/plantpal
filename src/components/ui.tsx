import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useState } from 'react';
import {
  ActivityIndicator, ColorValue, FlatList, KeyboardAvoidingView, Modal, Pressable, StyleProp, Switch, Text, TextInput,
  TextInputProps, TextStyle, View, ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { atTime, dayOf, formatDay, today } from '../lib/dates';
import { useTheme } from '../lib/theme';

export function Screen({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return <View style={[{ flex: 1, backgroundColor: colors.bg }, style]}>{children}</View>;
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <View style={[{ backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 16, padding: 16 }, style]}>
      {children}
    </View>
  );
}

export function Title({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  const { colors } = useTheme();
  return <Text style={[{ color: colors.text, fontSize: 18, fontWeight: '700', marginBottom: 8 }, style]}>{children}</Text>;
}

export function Label({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <Text style={{ color: colors.textMuted, fontSize: 13, fontWeight: '600', marginBottom: 6, marginTop: 10 }}>{children}</Text>;
}

export function Muted({ children, style, numberOfLines }: { children: React.ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  const { colors } = useTheme();
  return <Text numberOfLines={numberOfLines} style={[{ color: colors.textMuted, fontSize: 13 }, style]}>{children}</Text>;
}

export function Body({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  const { colors } = useTheme();
  return <Text style={[{ color: colors.text, fontSize: 15 }, style]}>{children}</Text>;
}

type BtnProps = {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
  accessibilityLabel?: string;
  icon?: IconName;
};

export function Button({ title, onPress, kind = 'primary', disabled, busy, style, small, accessibilityLabel, icon }: BtnProps) {
  const { colors } = useTheme();
  const bg = kind === 'primary' ? colors.primary : kind === 'danger' ? 'transparent' : kind === 'ghost' ? 'transparent' : colors.input;
  const fg = kind === 'primary' ? colors.primaryText : kind === 'danger' ? colors.danger : kind === 'ghost' ? colors.link : colors.text;
  const border = kind === 'danger' ? colors.danger : kind === 'secondary' ? colors.inputBorder : 'transparent';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        {
          backgroundColor: bg, borderColor: border, borderWidth: 1, borderRadius: 12,
          paddingVertical: small ? 8 : 14, paddingHorizontal: small ? 12 : 16, alignItems: 'center', justifyContent: 'center',
          opacity: disabled && !busy ? 0.45 : pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {busy ? <ActivityIndicator color={fg} size="small" /> : icon ? <Icon name={icon} size={small ? 18 : 20} color={fg} /> : null}
        {title ? <Text style={{ color: fg, fontWeight: '700', fontSize: small ? 14 : 16, flexShrink: 1, textAlign: 'center' }}>{title}</Text> : null}
      </View>
    </Pressable>
  );
}

export function Field(props: TextInputProps & { big?: boolean }) {
  const { colors } = useTheme();
  const { big, style, ...rest } = props;
  return (
    <TextInput
      placeholderTextColor={colors.textMuted}
      {...rest}
      style={[
        {
          backgroundColor: colors.input, borderColor: colors.inputBorder, borderWidth: 1, borderRadius: 12,
          paddingHorizontal: 14, paddingVertical: big ? 12 : 10, color: colors.text, fontSize: big ? 26 : 16,
          fontWeight: big ? '700' : '400',
        },
        style,
      ]}
    />
  );
}

/** `always` keeps an option visible whatever is searched for. */
export type Option = { value: string; label: string; hint?: string; always?: boolean };

export function Select({
  value, options, onChange, placeholder = 'Choose…', title, searchable, allowEmpty, style,
}: {
  value: string | null;
  options: Option[];
  onChange: (v: string | null) => void;
  placeholder?: string;
  title?: string;
  searchable?: boolean;
  allowEmpty?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const current = options.find((o) => o.value === value);
  const filtered = q ? options.filter((o) => o.always || `${o.label} ${o.hint ?? ''}`.toLowerCase().includes(q.toLowerCase())) : options;
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={[
          {
            backgroundColor: colors.input, borderColor: colors.inputBorder, borderWidth: 1, borderRadius: 12,
            paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center',
          },
          style,
        ]}
      >
        <Text numberOfLines={1} style={{ flex: 1, color: current ? colors.text : colors.textMuted, fontSize: 16 }}>
          {current ? current.label : placeholder}
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: 14 }}>▾</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Pressable accessibilityLabel="Close" style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} onPress={() => setOpen(false)} />
        <View style={{ backgroundColor: colors.card, maxHeight: '70%', borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: insets.bottom + 8 }}>
          <Text style={{ color: colors.text, fontWeight: '700', fontSize: 17, padding: 16 }}>{title ?? placeholder}</Text>
          {searchable && (
            <Field value={q} onChangeText={setQ} placeholder="Search…" autoFocus style={{ marginHorizontal: 16, marginBottom: 8 }} />
          )}
          <FlatList
            data={allowEmpty ? [{ value: '', label: '— None —' }, ...filtered] : filtered}
            keyExtractor={(o) => o.value || '__none'}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  onChange(item.value || null);
                  setOpen(false);
                  setQ('');
                }}
                style={{ paddingHorizontal: 16, paddingVertical: 14, borderTopWidth: 1, borderTopColor: colors.border, flexDirection: 'row' }}
              >
                <Text style={{ flex: 1, color: item.value === value ? colors.link : colors.text, fontSize: 16, fontWeight: item.value === value ? '700' : '400' }}>
                  {item.label}
                </Text>
                {item.hint ? <Text style={{ color: colors.textMuted }}>{item.hint}</Text> : null}
              </Pressable>
            )}
          />
        </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

export function ToggleRow({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ paddingVertical: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, color: colors.text, fontSize: 16, fontWeight: '600' }}>{label}</Text>
        <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.primary, false: colors.inputBorder }} thumbColor="#fff" />
      </View>
      {hint ? <Muted style={{ marginTop: 2 }}>{hint}</Muted> : null}
    </View>
  );
}

type Picker = { value: string; onChange: (v: string) => void };

function PickerField({ text, icon, onPress, muted }: { text: string; icon: IconName; onPress: () => void; muted?: boolean }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{ backgroundColor: colors.input, borderColor: colors.inputBorder, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center' }}
    >
      <Text style={{ flex: 1, color: muted ? colors.textMuted : colors.text, fontSize: 16 }}>{text}</Text>
      <Icon name={icon} size={18} color={colors.textMuted} />
    </Pressable>
  );
}

/** Picks a calendar day ('YYYY-MM-DD'); null shows the placeholder. */
export function DayField({ value, onChange, placeholder, min, max }: { value: string | null; onChange: (v: string) => void; placeholder?: string; min?: string; max?: string }) {
  const open = () =>
    DateTimePickerAndroid.open({
      value: atTime(value ?? today(), '12:00'), mode: 'date',
      minimumDate: min ? atTime(min, '00:00') : undefined, maximumDate: max ? atTime(max, '23:59') : undefined,
      onChange: (e, d) => {
        if (e.type === 'set' && d) onChange(dayOf(d));
      },
    });
  return <PickerField text={value ? formatDay(value) : placeholder ?? 'Choose a date'} muted={!value} icon="calendar" onPress={open} />;
}

/** Picks a time of day ('HH:mm'). */
export function TimeField({ value, onChange }: Picker) {
  const open = () =>
    DateTimePickerAndroid.open({
      value: atTime(today(), value), mode: 'time', is24Hour: true,
      onChange: (e, d) => {
        if (e.type === 'set' && d) onChange(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
      },
    });
  return <PickerField text={value} icon="clock-outline" onPress={open} />;
}

/** A small set of choices side by side. */
export function Segments<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string; icon?: IconName }[]; onChange: (v: T) => void }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: colors.card, borderColor: colors.inputBorder, borderWidth: 1, borderRadius: 12, padding: 3, gap: 3 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityLabel={o.label}
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={{ backgroundColor: on ? colors.primary : 'transparent', borderRadius: 9, minHeight: 38, minWidth: 42, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' }}
          >
            {o.icon ? <Icon name={o.icon} size={20} color={on ? colors.primaryText : colors.text} />
              : <Text style={{ color: on ? colors.primaryText : colors.text, fontWeight: '700', fontSize: 14 }}>{o.label}</Text>}
          </Pressable>
        );
      })}
    </View>
  );
}

export type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color?: ColorValue }) {
  const { colors } = useTheme();
  return <MaterialCommunityIcons name={name} size={size} color={(color ?? colors.text) as string} />;
}

/** A tinted box for AI texts and notices. */
export function Note({ children, tone = 'soft', style }: { children: React.ReactNode; tone?: 'soft' | 'plain'; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <View style={[{ backgroundColor: tone === 'soft' ? colors.cardAlt : 'transparent', borderColor: tone === 'soft' ? colors.cardAlt : colors.border, borderWidth: 1, borderRadius: 12, padding: 12 }, style]}>
      {typeof children === 'string' ? <Text style={{ color: colors.text, fontSize: 14, lineHeight: 21 }}>{children}</Text> : children}
    </View>
  );
}

export function EmptyState({ icon, title, text, children }: { icon: IconName; title: string; text?: string; children?: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <Card style={{ alignItems: 'center', paddingVertical: 28, gap: 6 }}>
      <Icon name={icon} size={44} color={colors.accent} />
      <Body style={{ fontWeight: '700', fontSize: 17, textAlign: 'center' }}>{title}</Body>
      {text ? <Muted style={{ textAlign: 'center' }}>{text}</Muted> : null}
      {children}
    </Card>
  );
}

/** A row that opens another screen. */
export function LinkRow({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, opacity: pressed ? 0.6 : 1 })}>
      <Icon name={icon} size={22} color={colors.link} />
      <Text style={{ flex: 1, color: colors.text, fontSize: 16, fontWeight: '600' }}>{label}</Text>
      <Icon name="chevron-right" size={22} color={colors.textMuted} />
    </Pressable>
  );
}

export function Pill({ text, color, bg }: { text: string; color?: string; bg?: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ backgroundColor: bg ?? colors.primarySoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
      <Text style={{ color: color ?? colors.accent, fontWeight: '700', fontSize: 13 }}>{text}</Text>
    </View>
  );
}
