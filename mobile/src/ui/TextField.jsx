// Input dengan label di atas dan pesan error di bawah. Tinggi minimal 48.
// `secure` menampilkan tombol lihat/sembunyikan untuk kata sandi.
import { Eye, EyeOff } from "./icons";
import { forwardRef, useId, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";

import { colors, fonts, radius, spacing, touchTarget } from "../theme/tokens";
import AppText from "./AppText";

const TextField = forwardRef(function TextField(
  { label, error, hint, secure = false, style, inputStyle, accessibilityLabel, ...inputProps },
  ref,
) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  const errorId = useId();

  const borderColor = error ? colors.danger : focused ? colors.primary : colors.border;

  return (
    <View style={[styles.wrapper, style]}>
      {label ? (
        <AppText variant="label" tone="default">
          {label}
        </AppText>
      ) : null}

      <View style={[styles.field, { borderColor }, focused && styles.focused]}>
        <TextInput
          ref={ref}
          style={[styles.input, inputStyle]}
          placeholderTextColor={colors.muted}
          selectionColor={colors.primary}
          cursorColor={colors.primary}
          secureTextEntry={secure && hidden}
          accessibilityLabel={accessibilityLabel ?? label}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          maxFontSizeMultiplier={1.6}
          {...inputProps}
          onFocus={(e) => {
            setFocused(true);
            inputProps.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            inputProps.onBlur?.(e);
          }}
        />
        {secure ? (
          <Pressable
            onPress={() => setHidden((h) => !h)}
            accessibilityRole="button"
            accessibilityLabel={hidden ? "Tampilkan kata sandi" : "Sembunyikan kata sandi"}
            hitSlop={8}
            style={styles.toggle}
          >
            {hidden ? (
              <Eye size={20} color={colors.muted} />
            ) : (
              <EyeOff size={20} color={colors.muted} />
            )}
          </Pressable>
        ) : null}
      </View>

      {error ? (
        <AppText variant="caption" tone="danger" nativeID={errorId} accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" tone="muted">
          {hint}
        </AppText>
      ) : null}
    </View>
  );
});

export default TextField;

const styles = StyleSheet.create({
  wrapper: { gap: spacing.xs + 2 },
  field: {
    minHeight: touchTarget,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderRadius: radius.sm,
  },
  focused: { borderWidth: 2 },
  input: {
    flex: 1,
    minHeight: touchTarget - 2,
    paddingHorizontal: spacing.md,
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: colors.text,
  },
  toggle: {
    width: touchTarget,
    height: touchTarget - 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
