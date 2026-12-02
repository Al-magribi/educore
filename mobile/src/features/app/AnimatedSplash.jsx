// Layar pembuka beranimasi: menyambung splash native (logo di tengah, latar navy),
// lalu logo berputar naik, cincin denyut memancar, huruf "EduCore" muncul satu per
// satu, dan titik memuat berayun sampai aplikasi siap. Setelah itu lapisan ini
// memudar dan memanggil onFinish. Bila "Kurangi gerakan" aktif, hanya fade.
import { useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  StyleSheet,
  View,
} from "react-native";

import { colors, fonts, spacing } from "../../theme/tokens";

const LOGO = require("../../../assets/splash-icon.png");
// Samakan dengan imageWidth expo-splash-screen di app.config.js agar perpindahan mulus.
export const SPLASH_LOGO_SIZE = 120;

const WORD = [
  { text: "Edu", color: colors.onDark },
  { text: "Core", color: colors.sky },
];
const LETTERS = WORD.flatMap((part) =>
  [...part.text].map((ch) => ({ ch, color: part.color })),
);

const TEXT_GAP = spacing.xl;
const TEXT_HEIGHT = 46;
const DOTS_GAP = spacing.xl;
const DOT = 8;
// Logo mulai tepat di tengah layar (posisi splash native), lalu naik ke tempatnya.
const LOGO_START_OFFSET = (TEXT_GAP + TEXT_HEIGHT + DOTS_GAP + DOT) / 2;

const MIN_VISIBLE_MS = 1500;
const native = { useNativeDriver: true };

export default function AnimatedSplash({ ready, onFinish }) {
  const [reduceMotion, setReduceMotion] = useState(null);
  const [introDone, setIntroDone] = useState(false);

  const [intro] = useState(() => new Animated.Value(0)); // logo naik + putar
  const [bump] = useState(() => new Animated.Value(1)); // denyut skala logo
  const [rings] = useState(() => [
    new Animated.Value(0),
    new Animated.Value(0),
  ]);
  const [letters] = useState(() => LETTERS.map(() => new Animated.Value(0)));
  const [dots] = useState(() => [0, 1, 2].map(() => new Animated.Value(0)));
  const [exit] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((on) => alive && setReduceMotion(Boolean(on)))
      .catch(() => alive && setReduceMotion(false));
    return () => {
      alive = false;
    };
  }, []);

  // Animasi masuk + loop selama menunggu.
  useEffect(() => {
    if (reduceMotion === null) return undefined;
    const timer = setTimeout(
      () => setIntroDone(true),
      reduceMotion ? 400 : MIN_VISIBLE_MS,
    );

    if (reduceMotion) {
      intro.setValue(1);
      letters.forEach((v) => v.setValue(1));
      return () => clearTimeout(timer);
    }

    const entrance = Animated.parallel([
      Animated.sequence([
        Animated.timing(bump, {
          toValue: 1.12,
          duration: 220,
          easing: Easing.out(Easing.quad),
          ...native,
        }),
        Animated.spring(bump, {
          toValue: 1,
          friction: 4,
          tension: 80,
          ...native,
        }),
      ]),
      Animated.timing(intro, {
        toValue: 1,
        duration: 800,
        delay: 120,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        ...native,
      }),
      Animated.stagger(
        70,
        letters.map((v) =>
          Animated.spring(v, {
            toValue: 1,
            friction: 6,
            tension: 90,
            delay: 380,
            ...native,
          }),
        ),
      ),
    ]);

    const ringLoop = Animated.loop(
      Animated.stagger(
        700,
        rings.map((v) =>
          Animated.sequence([
            Animated.timing(v, {
              toValue: 1,
              duration: 1400,
              easing: Easing.out(Easing.cubic),
              ...native,
            }),
            Animated.timing(v, { toValue: 0, duration: 0, ...native }),
          ]),
        ),
      ),
    );

    const dotLoop = Animated.loop(
      Animated.stagger(
        140,
        dots.map((v) =>
          Animated.sequence([
            Animated.timing(v, {
              toValue: 1,
              duration: 280,
              easing: Easing.out(Easing.quad),
              ...native,
            }),
            Animated.timing(v, {
              toValue: 0,
              duration: 280,
              easing: Easing.in(Easing.quad),
              ...native,
            }),
          ]),
        ),
      ),
    );

    entrance.start();
    const loopsTimer = setTimeout(() => {
      ringLoop.start();
      dotLoop.start();
    }, 500);

    return () => {
      clearTimeout(timer);
      clearTimeout(loopsTimer);
      entrance.stop();
      ringLoop.stop();
      dotLoop.stop();
    };
  }, [reduceMotion, intro, bump, rings, letters, dots]);

  // Keluar setelah aplikasi siap dan animasi masuk sempat terlihat.
  useEffect(() => {
    if (!ready || !introDone) return undefined;
    const anim = Animated.timing(exit, {
      toValue: 1,
      duration: reduceMotion ? 200 : 380,
      easing: Easing.in(Easing.quad),
      ...native,
    });
    anim.start(({ finished }) => finished && onFinish?.());
    return () => anim.stop();
  }, [ready, introDone, reduceMotion, exit, onFinish]);

  const logoStyle = {
    transform: [
      {
        translateY: intro.interpolate({
          inputRange: [0, 1],
          outputRange: [LOGO_START_OFFSET, 0],
        }),
      },
      {
        rotate: intro.interpolate({
          inputRange: [0, 1],
          outputRange: ["0deg", "360deg"],
        }),
      },
      {
        scale: Animated.multiply(
          bump,
          exit.interpolate({ inputRange: [0, 1], outputRange: [1, 1.15] }),
        ),
      },
    ],
  };
  const fadeIn = {
    opacity: intro.interpolate({
      inputRange: [0.6, 1],
      outputRange: [0, 1],
      extrapolate: "clamp",
    }),
  };

  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        styles.root,
        {
          opacity: exit.interpolate({
            inputRange: [0, 1],
            outputRange: [1, 0],
          }),
        },
      ]}
      pointerEvents={ready && introDone ? "none" : "auto"}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Memuat EduCore"
      accessibilityState={{ busy: true }}
      testID="animated-splash"
    >
      <View style={styles.logoArea}>
        {rings.map((v, i) => (
          <Animated.View
            key={i}
            style={[
              styles.ring,
              {
                opacity: v.interpolate({
                  inputRange: [0, 0.15, 1],
                  outputRange: [0, 0.55, 0],
                }),
                transform: [
                  {
                    translateY: intro.interpolate({
                      inputRange: [0, 1],
                      outputRange: [LOGO_START_OFFSET, 0],
                    }),
                  },
                  {
                    scale: v.interpolate({
                      inputRange: [0, 1],
                      outputRange: [1, 1.9],
                    }),
                  },
                ],
              },
            ]}
          />
        ))}
        <Animated.View style={logoStyle}>
          <Image
            source={LOGO}
            style={styles.logo}
            accessibilityIgnoresInvertColors
          />
        </Animated.View>
      </View>

      <View style={styles.word}>
        {LETTERS.map((l, i) => (
          <Animated.Text
            key={i}
            allowFontScaling={false}
            style={[
              styles.letter,
              {
                color: l.color,
                opacity: letters[i],
                transform: [
                  {
                    translateY: letters[i].interpolate({
                      inputRange: [0, 1],
                      outputRange: [18, 0],
                    }),
                  },
                  {
                    scale: letters[i].interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.6, 1],
                    }),
                  },
                ],
              },
            ]}
          >
            {l.ch}
          </Animated.Text>
        ))}
      </View>

      <Animated.View style={[styles.dots, fadeIn]}>
        {dots.map((v, i) => (
          <Animated.View
            key={i}
            style={[
              styles.dot,
              {
                opacity: v.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.4, 1],
                }),
                transform: [
                  {
                    translateY: v.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0, -8],
                    }),
                  },
                ],
              },
            ]}
          />
        ))}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    backgroundColor: colors.navy,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 10,
    elevation: 10,
  },
  logoArea: {
    width: SPLASH_LOGO_SIZE,
    height: SPLASH_LOGO_SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
  ring: {
    position: "absolute",
    width: SPLASH_LOGO_SIZE,
    height: SPLASH_LOGO_SIZE,
    borderRadius: SPLASH_LOGO_SIZE / 2,
    borderWidth: 2,
    borderColor: colors.sky,
  },
  logo: { width: SPLASH_LOGO_SIZE, height: SPLASH_LOGO_SIZE },
  word: {
    flexDirection: "row",
    marginTop: TEXT_GAP,
    height: TEXT_HEIGHT,
    alignItems: "center",
  },
  letter: {
    fontFamily: fonts.bold,
    fontSize: 34,
    lineHeight: TEXT_HEIGHT,
    letterSpacing: 0.5,
  },
  dots: {
    flexDirection: "row",
    marginTop: DOTS_GAP,
    gap: spacing.sm,
    height: DOT,
  },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    backgroundColor: colors.ice,
  },
});
