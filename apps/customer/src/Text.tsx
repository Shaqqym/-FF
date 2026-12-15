import { createContext, useContext } from 'react';
import { Text as RNText, TextInput as RNTextInput } from 'react-native';

type Props = React.ComponentProps<typeof RNText>;
import { colors } from './theme';

const InsideText = createContext(false);

/**
 * React Native Text'in yerine: rengi verilmemiş yazılar temanın yazı rengini
 * alır (koyu temada açık renk). İç içe yazılar üsttekinin rengini korur.
 */
export function Text(props: Props) {
  const nested = useContext(InsideText);
  if (nested) return <RNText {...props} />;
  return (
    <InsideText.Provider value>
      <RNText {...props} style={[{ color: colors.text }, props.style]} />
    </InsideText.Provider>
  );
}

type InputProps = React.ComponentProps<typeof RNTextInput>;

/** TextInput: ipucu yazısı temaya uygun gri (koyu temada da okunur) */
export function TextInput(props: InputProps) {
  return <RNTextInput placeholderTextColor={colors.muted} {...props} />;
}
