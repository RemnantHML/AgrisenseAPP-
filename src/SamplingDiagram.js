import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { C } from './ui';
import { markerLayout } from './sampling';

// A simple plan view of the plot with numbered circles showing where soil is collected
// (the sampling holes). It does not show the sensor readings, which are taken later from the
// prepared sample. Built only from View and Text (no images, no network), and sized in
// percentages so it scales to any screen width. It is an approximate placement guide, not GPS.
//
//   count     how many numbered holes to draw (1 to 6)
//   completed how many holes are already done (holes 1..completed are green)
//   current   the hole being dug now, counting from 0 (primary green, slightly larger)
//   Everything else is neutral gray. Numbers stay visible in every state.
//   Everything else is neutral gray. Numbers stay visible in every state.
const SIZE = 32;
const CURRENT_SIZE = 40;

export function SamplingDiagram({ count, completed = 0, current = 0 }) {
  const markers = markerLayout(count);
  if (!markers.length) return null;

  return (
    <View
      style={st.plot}
      accessible
      accessibilityLabel={`Sampling hole diagram with ${markers.length} numbered ${markers.length === 1 ? 'hole' : 'holes'}`}
    >
      {markers.map((marker, index) => {
        const isCurrent = index === current && index >= completed;
        const isDone = index < completed;
        const size = isCurrent ? CURRENT_SIZE : SIZE;
        const look = isCurrent
          ? { backgroundColor: C.g, borderColor: C.ink, borderWidth: 3, color: '#fff' }
          : isDone
            ? { backgroundColor: C.okbg, borderColor: C.ok, borderWidth: 2, color: C.ok }
            : { backgroundColor: '#e4e8e5', borderColor: '#b9c1bb', borderWidth: 1.5, color: C.mut };
        return (
          <View
            key={index}
            style={[
              st.marker,
              {
                width: size,
                height: size,
                borderRadius: size / 2,
                marginLeft: -size / 2,
                marginTop: -size / 2,
                left: `${marker.x}%`,
                top: `${marker.y}%`,
                backgroundColor: look.backgroundColor,
                borderColor: look.borderColor,
                borderWidth: look.borderWidth,
              },
            ]}
          >
            <Text style={{ color: look.color, fontWeight: '700', fontSize: isCurrent ? 17 : 15 }}>{index + 1}</Text>
          </View>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  plot: {
    width: '100%',
    aspectRatio: 1.6,
    backgroundColor: C.g2,
    borderWidth: 1.5,
    borderColor: C.line,
    borderRadius: 12,
    marginVertical: 10,
  },
  marker: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
});