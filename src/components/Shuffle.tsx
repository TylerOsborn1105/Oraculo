import { useEffect, useState } from 'react';
import { Animated, Easing, Text, View } from 'react-native';
import { colors, fonts } from '@/theme';
import { CardBack } from './TarotCard';

/** Three card backs fanning and settling, with rotating captions — the "embaralhando…" beat. */
export function Shuffle({ lines }: { lines: string[] }) {
  const [t] = useState(() => new Animated.Value(0));
  const [line, setLine] = useState(0);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(t, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(t, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    const id = setInterval(() => setLine((l) => (l + 1) % lines.length), 1400);
    return () => {
      loop.stop();
      clearInterval(id);
    };
  }, [t, lines.length]);

  const w = 110;
  const h = w * 1.68;
  const fan = [-1, 0, 1].map((i) => ({
    rotate: t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${i * 14}deg`] }),
    tx: t.interpolate({ inputRange: [0, 1], outputRange: [0, i * 46] }),
  }));

  return (
    <View style={{ alignItems: 'center', gap: 40 }}>
      <View style={{ width: w * 2.4, height: h + 30, alignItems: 'center', justifyContent: 'center' }}>
        {fan.map((f, i) => (
          <Animated.View
            key={i}
            style={{
              position: 'absolute', width: w, height: h, borderRadius: 4, overflow: 'hidden', elevation: 3,
              transform: [{ translateX: f.tx }, { rotate: f.rotate }],
            }}
          >
            <CardBack width={w} height={h} />
          </Animated.View>
        ))}
      </View>
      <Text style={{ fontFamily: fonts.bodyItalic, fontSize: 20, color: colors.inkSoft }}>{lines[line]}</Text>
    </View>
  );
}
