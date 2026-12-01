// Logo sekolah dari server; ikon sekolah bila tidak ada atau gagal dimuat.
import { School } from "./icons";
import { useState } from "react";
import { Image, StyleSheet, View } from "react-native";

import { colors, radius } from "../theme/tokens";

export default function SchoolLogo({ uri, size = 56, style }) {
  // Gagal dimuat dicatat per URL: ganti sekolah → logo baru dicoba lagi.
  const [failedUri, setFailedUri] = useState(null);
  const failed = failedUri === uri;
  const box = { width: size, height: size, borderRadius: radius.md };

  if (!uri || failed) {
    return (
      <View style={[styles.fallback, box, style]} accessibilityElementsHidden>
        <School size={Math.round(size * 0.5)} color={colors.navy} />
      </View>
    );
  }

  return (
    <Image
      source={{ uri }}
      style={[styles.image, box, style]}
      resizeMode="contain"
      onError={() => setFailedUri(uri)}
      accessibilityIgnoresInvertColors
      accessible={false}
    />
  );
}

const styles = StyleSheet.create({
  image: { backgroundColor: colors.surface },
  fallback: { backgroundColor: colors.ice, alignItems: "center", justifyContent: "center" },
});
