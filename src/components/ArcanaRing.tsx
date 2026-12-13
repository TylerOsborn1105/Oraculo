import { Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { ARCANA_COUNT } from '@/lib/arcana';
import { colors, fonts } from '@/theme';

const SIZE = 76;
const STROKE = 5;

/** One oxblood ring. The track is the full journey; the stroke is how many Major Arcana are found. */
export function ArcanaRing({ found }: { found: number }) {
  const n = Math.max(0, Math.min(ARCANA_COUNT, found));
  const c = SIZE / 2;
  const r = (SIZE - STROKE) / 2;
  const circ = 2 * Math.PI * r;
  const len = (n / ARCANA_COUNT) * circ;
  return (
    <View style={{ width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={SIZE} height={SIZE}>
        <Circle cx={c} cy={c} r={r} stroke={colors.paperEdge} strokeWidth={STROKE} fill="none" />
        {n > 0 ? (
          <Circle
            cx={c}
            cy={c}
            r={r}
            stroke={colors.oxblood}
            strokeWidth={STROKE}
            fill="none"
            strokeDasharray={n === ARCANA_COUNT ? `${circ} 0` : `${len} ${circ}`}
            strokeLinecap="round"
            transform={`rotate(-90 ${c} ${c})`}
          />
        ) : null}
      </Svg>
      <Text style={{ position: 'absolute', fontFamily: fonts.bodyMedium, fontSize: 15, color: colors.ink }}>{n}/{ARCANA_COUNT}</Text>
    </View>
  );
}
