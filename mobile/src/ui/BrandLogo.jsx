// Logo EduCore dari assets/logo.png.
// Gambar sumber 1080×1350 dengan margin putih lebar; logonya lingkaran berdiameter
// ±706 px yang berpusat di (540, 675). Komponen ini memotong ke lingkaran itu.
import { Image, StyleSheet, View } from "react-native";

const SOURCE = require("../../assets/logo.png");
const SRC_W = 1080;
const SRC_H = 1350;
const CIRCLE_D = 706;
const CIRCLE_LEFT = 187;
const CIRCLE_TOP = 322;

export default function BrandLogo({ size = 72, style }) {
  const scale = size / CIRCLE_D;
  return (
    <View
      style={[styles.clip, { width: size, height: size, borderRadius: size / 2 }, style]}
      accessibilityRole="image"
      accessibilityLabel="Logo EduCore"
    >
      <Image
        source={SOURCE}
        style={{
          width: SRC_W * scale,
          height: SRC_H * scale,
          marginLeft: -CIRCLE_LEFT * scale,
          marginTop: -CIRCLE_TOP * scale,
        }}
        accessibilityIgnoresInvertColors
      />
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
});
