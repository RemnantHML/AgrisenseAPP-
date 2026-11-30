import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Alert,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { Screen, H1, H2, P, Card, Row, Tag, Btn, C, formatValue } from './ui';
import { useApp, GUEST_OWNER } from './store';
import {
  registerAccount,
  signInAccount,
  resetPassword,
  prepareGuestSession,
  friendlyAuthError,
  restoreAccountSession,
  signOutAccount,
  currentAccountEmail,
} from './firebase';
import { PARAMS, ICON, N_READINGS, INCOMPLETE_READINGS_MESSAGE } from './data';
import { average, evaluateCrops, compatibleCrops, amendments, validate } from './analysis';
import { currentSeason } from './season';
import { MAX_ZONE_AREA, parsePlotArea, samplingPlan, formatArea, preparationSteps, CONSISTENCY_NOTE } from './sampling';
import { SamplingDiagram } from './SamplingDiagram';
import { scanDevices, connectDevice, readOnce } from './bluetooth';

export function Splash({ navigation }) {
  const { switchOwner } = useApp();

  useEffect(() => {
    let cancelled = false;
    let timer;
    const minimumSplash = new Promise(resolve => { timer = setTimeout(resolve, 1500); });

    const start = async () => {
      // Show the splash for at least 1.5 s while checking for a saved email session.
      const [session] = await Promise.all([restoreAccountSession(4000).catch(() => null), minimumSplash]);
      if (cancelled) return;
      if (session) {
        switchOwner(session.uid);
        navigation.replace('Main');
      } else {
        navigation.replace('Login');
      }
    };
    start();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [navigation]);

  return (
    <View style={[st.center, { backgroundColor: '#fff' }]}>
      <View style={st.logo}>
        <Text style={{ fontSize: 46 }}>🌱</Text>
      </View>
      <H1>AgriSense</H1>
      <P>Smart soil monitoring. Better crop decisions.</P>
      <ActivityIndicator color={C.g} style={{ marginTop: 28 }} />
    </View>
  );
}

const EMAIL_PATTERN = /^\S+@\S+\.\S+$/;

export function Login({ navigation }) {
  const { switchOwner } = useApp();
  const [mode, setMode] = useState('signin'); // 'signin' | 'register' | 'reset'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null); // { ok: true/false, text: '...' }

  const fail = text => setNotice({ ok: false, text });
  const changeMode = next => {
    setMode(next);
    setNotice(null);
    setPassword('');
    setConfirm('');
  };
  const enterApp = owner => {
    switchOwner(owner);
    navigation.replace('Main');
  };

  const submit = async () => {
    const address = email.trim();
    if (!EMAIL_PATTERN.test(address)) return fail('Enter a valid email address.');
    if (mode !== 'reset' && !password) return fail('Enter your password.');
    if (mode === 'register') {
      if (password.length < 6) return fail('Use a password with at least 6 characters.');
      if (password !== confirm) return fail('The two passwords do not match.');
    }

    setBusy(true);
    setNotice(null);
    try {
      if (mode === 'reset') {
        await resetPassword(address);
        setBusy(false);
        setNotice({ ok: true, text: 'If an account exists for this email, a reset link has been sent. Check your inbox and spam folder.' });
        return;
      }
      const user = mode === 'register'
        ? await registerAccount(address, password)
        : await signInAccount(address, password);
      enterApp(user.uid);
    } catch (error) {
      setBusy(false);
      fail(friendlyAuthError(error));
    }
  };

  const continueAsGuest = async () => {
    setBusy(true);
    setNotice(null);
    try {
      await prepareGuestSession();
      enterApp(GUEST_OWNER);
    } catch (error) {
      setBusy(false);
      fail(friendlyAuthError(error));
    }
  };

  const titles = {
    signin: ['Welcome back', 'Log in to continue'],
    register: ['Create account', 'Register with your email and a password'],
    reset: ['Reset password', 'Enter your email to receive a reset link'],
  };

  return (
    <Screen>
      <View style={{ paddingTop: 60 }}>
        <H1>{titles[mode][0]}</H1>
        <P>{titles[mode][1]}</P>
        <P style={{ marginTop: 16, fontWeight: '600', color: C.ink }}>Email</P>
        <TextInput
          style={[st.input, { marginTop: 4 }]}
          placeholder="Email"
          accessibilityLabel="Email"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
          editable={!busy}
        />
        {mode !== 'reset' && (
          <>
            <P style={{ marginTop: 12, fontWeight: '600', color: C.ink }}>Password</P>
            <TextInput
              style={[st.input, { marginTop: 4 }]}
              placeholder="Password"
              accessibilityLabel="Password"
              secureTextEntry
              autoCapitalize="none"
              value={password}
              onChangeText={setPassword}
              editable={!busy}
            />
          </>
        )}
        {mode === 'register' && (
          <>
            <P style={{ marginTop: 12, fontWeight: '600', color: C.ink }}>Confirm password</P>
            <TextInput
              style={[st.input, { marginTop: 4 }]}
              placeholder="Confirm password"
              accessibilityLabel="Confirm password"
              secureTextEntry
              autoCapitalize="none"
              value={confirm}
              onChangeText={setConfirm}
              editable={!busy}
            />
          </>
        )}

        {notice && <P style={{ marginTop: 10, color: notice.ok ? C.ok : C.bad }}>{notice.text}</P>}
        {busy && <ActivityIndicator color={C.g} style={{ marginTop: 12 }} />}

        <Btn
          title={mode === 'signin' ? 'Log in' : mode === 'register' ? 'Register' : 'Send reset email'}
          onPress={submit}
          disabled={busy}
        />
        {mode === 'signin' && (
          <>
            <Btn title="Forgot password?" outline onPress={() => changeMode('reset')} disabled={busy} style={{ borderWidth: 0 }} />
            <Btn title="Create account" outline onPress={() => changeMode('register')} disabled={busy} />
          </>
        )}
        {mode !== 'signin' && (
          <Btn title="Back to log in" outline onPress={() => changeMode('signin')} disabled={busy} />
        )}
        <Btn title="Continue as guest" outline onPress={continueAsGuest} disabled={busy} style={{ borderWidth: 0 }} />
      </View>
    </Screen>
  );
}

export function Home({ navigation }) {
  const { device, records } = useApp();
  const QuickAction = ({ icon, label, to }) => (
    <Card style={st.q} onPress={() => navigation.navigate(to)}>
      <Text style={{ fontSize: 26 }}>{icon}</Text>
      <P>{label}</P>
    </Card>
  );

  return (
    <Screen>
      <H1>Hello, Farmer!</H1>
      <Card>
        <P>Device status</P>
        <Row>
          <Text style={{ fontWeight: '700' }}>{device?.name || 'AgriSense device'}</Text>
          <Tag text={device ? 'Connected' : 'Not connected'} kind={device ? 'ok' : 'bad'} />
        </Row>
      </Card>
      <H2>Quick actions</H2>
      <View style={st.grid}>
        <QuickAction icon="⏱️" label="New monitoring" to="Monitor" />
        <QuickAction icon="📋" label="View records" to="Records" />
        <QuickAction icon="💡" label="Recommendations" to="Monitor" />
        <QuickAction icon="🔄" label="Sync data" to="Sync" />
      </View>
      <Btn title="Connect device" outline onPress={() => navigation.navigate('Connect')} />
      <P style={{ marginTop: 12, textAlign: 'center' }}>{records.length} saved record(s)</P>
    </Screen>
  );
}

export function Connect({ navigation }) {
  const { setDevice } = useApp();
  const [list, setList] = useState([]);
  const [busy, setBusy] = useState(false);
  const [connectingId, setConnectingId] = useState(null);

  const scan = async () => {
    setBusy(true);
    setList([]);
    try {
      const devices = await scanDevices();
      setList(devices);
      if (devices.length === 0) {
        Alert.alert(
          'No paired AgriSense device found',
          'Pair your ESP32 in Android Settings → Bluetooth first. The app lists paired AgriSense devices.'
        );
      }
    } catch (error) {
      Alert.alert('Bluetooth scan failed', error?.message || 'Turn on Bluetooth and allow Bluetooth/Nearby devices permission.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    scan();
    // Initial scan only; the user can tap Scan again to refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pick = async device => {
    setConnectingId(device.id);
    try {
      await connectDevice(device);
      setDevice(device);
      Alert.alert('Connected', `Successfully connected to ${device.name}.`, [
        { text: 'OK', onPress: () => navigation.goBack() },
      ]);
    } catch (error) {
      Alert.alert('Connection failed', error?.message || 'Make sure the ESP32 is paired and try again.');
    } finally {
      setConnectingId(null);
    }
  };

  return (
    <Screen>
      <View style={{ alignItems: 'center', marginVertical: 18 }}>
        <View style={[st.logo, { backgroundColor: C.g2 }]}>
          <Text style={{ fontSize: 40 }}>📡</Text>
        </View>
        <P>{busy ? 'Checking paired Bluetooth devices…' : `${list.length} AgriSense device(s) found`}</P>
      </View>
      <H2>Available devices</H2>
      {list.map(device => (
        <Card key={device.id}>
          <Row>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700' }}>{device.name}</Text>
              <P>{device.address || device.id}</P>
            </View>
            <Btn
              title={connectingId === device.id ? 'Connecting…' : 'Connect'}
              disabled={busy || connectingId !== null}
              onPress={() => pick(device)}
              style={{ marginTop: 0, paddingVertical: 8 }}
            />
          </Row>
        </Card>
      ))}
      <Btn title={busy ? 'Checking…' : 'Scan again'} outline onPress={scan} disabled={busy || connectingId !== null} />
      <P style={{ marginTop: 8 }}>
        Note: Pair “AgriSense-ESP32” from your Android Bluetooth settings before scanning here.
      </P>
    </Screen>
  );
}

export function Monitor({ navigation }) {
  const { device, plotArea, readings, session, setSession } = useApp();
  const plan = samplingPlan(plotArea); // null until a composite sample is confirmed
  const savedCount = readings.filter(Boolean).length;
  const done = savedCount === N_READINGS;

  const start = () => {
    if (!plan) return; // measurement stays locked until the composite sample is ready
    if (!device) {
      Alert.alert('No device', 'Connect to an AgriSense device first.');
      navigation.navigate('Connect');
      return;
    }
    if (done) {
      navigation.navigate('Average');
      return;
    }
    navigation.navigate('Area', { index: readings.findIndex(reading => !reading) });
  };

  return (
    <Screen>
      <H1>New monitoring</H1>
      <P>Session name</P>
      <TextInput
        style={st.input}
        value={session.name}
        placeholder="e.g. North field - Oct 2026"
        onChangeText={name => setSession({ ...session, name })}
      />
      <P style={{ marginTop: 10 }}>Location (optional)</P>
      <TextInput
        style={st.input}
        value={session.location}
        placeholder="Barangay, municipality"
        onChangeText={location => setSession({ ...session, location })}
      />

      {!plan ? (
        <>
          <H2>Prepare the soil sample first</H2>
          <P>Sensor readings are locked. Create a sampling plan, follow the soil preparation guide, then press "Composite sample is ready" to unlock them.</P>
          <Btn title="Create sampling plan" onPress={() => navigation.navigate('SamplingGuide')} />
        </>
      ) : (
        <>
          <H2>Composite sample</H2>
          <Card>
            <Row>
              <Text>Estimated plot area</Text>
              <Text style={{ fontWeight: '700' }}>{formatArea(plan.area)} m²</Text>
            </Row>
            <Row>
              <Text>Sampling holes</Text>
              <Text style={{ fontWeight: '700' }}>{plan.holes}</Text>
            </Row>
            <Row>
              <Text>Composite sample</Text>
              <Tag text="Ready ✓" kind="ok" />
            </Row>
          </Card>

          <H2>Sensor readings</H2>
          <P>{savedCount} of {N_READINGS} sensor readings saved</P>
          {readings.map((reading, index) => (
            <Card key={index}>
              <Row>
                <Text>Sensor reading {index + 1}</Text>
                <Tag text={reading ? 'Saved ✓' : 'Pending'} kind={reading ? 'ok' : 'warn'} />
              </Row>
            </Card>
          ))}
          <P>Take all {N_READINGS} sensor readings from the same prepared composite sample. Withdraw the probe and reinsert it at a different position each time, where possible.</P>
          <Btn title={done ? 'Analyze soil' : savedCount === 0 ? 'Start monitoring' : 'Continue monitoring'} onPress={start} />
          <Btn title="View soil preparation guide" outline onPress={() => navigation.navigate('SamplingPrep', { area: plan.area, review: true })} />
          <Btn title="Change plot area" outline onPress={() => navigation.navigate('SamplingGuide')} />
        </>
      )}
    </Screen>
  );
}

export function SamplingGuide({ navigation }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [tooLarge, setTooLarge] = useState(false);

  const change = value => {
    setText(value);
    setError('');
    setTooLarge(false);
  };

  const create = () => {
    const parsed = parsePlotArea(text);
    if (!parsed.ok) {
      setError(parsed.error);
      setTooLarge(false);
      return;
    }
    if (parsed.value > MAX_ZONE_AREA) {
      setError('');
      setTooLarge(true);
      return;
    }
    setError('');
    setTooLarge(false);
    navigation.navigate('SamplingPlan', { area: parsed.value });
  };

  return (
    <Screen>
      <H2>Estimated plot area</H2>
      <P>Enter the approximate area of the plot you want to assess, in square meters (m²). Decimals are allowed.</P>
      <TextInput
        style={st.input}
        value={text}
        placeholder="e.g. 18 or 12.5"
        keyboardType="decimal-pad"
        onChangeText={change}
        accessibilityLabel="Estimated plot area in square meters"
      />
      {error ? <P style={{ color: C.bad, marginTop: 8 }}>{error}</P> : null}
      {tooLarge ? (
        <View style={[st.verdict, { backgroundColor: C.badbg, alignItems: 'flex-start' }]}>
          <Text style={{ fontWeight: '700', color: C.bad }}>
            This plot is larger than the recommended {MAX_ZONE_AREA} m² assessment zone. Divide the plot into separate zones of {MAX_ZONE_AREA} m² or less and complete one assessment for each zone.
          </Text>
        </View>
      ) : null}
      <Btn title="Create sampling plan" onPress={create} />
    </Screen>
  );
}

export function SamplingPlan({ route, navigation }) {
  const plan = samplingPlan(route.params?.area);
  if (!plan) {
    return (
      <Screen>
        <P>This sampling plan could not be created. Go back and enter the plot area again.</P>
        <Btn title="Edit plot area" outline onPress={() => navigation.goBack()} />
      </Screen>
    );
  }

  return (
    <Screen>
      <H2>Sampling plan</H2>
      <Card>
        <DetailRow label="Estimated plot area" value={`${formatArea(plan.area)} m²`} />
        <DetailRow label="Sampling holes" value={String(plan.holes)} />
        <DetailRow label="Sampling type" value={plan.type} />
        <DetailRow label="Placement pattern" value={plan.pattern} />
        <DetailRow label="Approximate spacing" value={plan.spacingText} />
      </Card>

      <H2>Sampling hole diagram</H2>
      <SamplingDiagram count={plan.holes} completed={0} current={0} />
      <P>
        The numbered circles show where to collect soil. This is an approximate placement guide, not GPS positions. Work through the holes in numbered order.
        {plan.spacing === null ? '' : ' The spacing is approximate placement guidance between sampling holes only.'}
      </P>
      <P style={{ marginTop: 6 }}>The three sensor readings are taken later, from the prepared soil sample.</P>

      <Btn title="Confirm sampling plan" onPress={() => navigation.navigate('SamplingPrep', { area: plan.area })} />
      <Btn title="Edit plot area" outline onPress={() => navigation.goBack()} />
    </Screen>
  );
}

export function SamplingPrep({ route, navigation }) {
  const { readings, confirmSample } = useApp();
  const plan = samplingPlan(route.params?.area);
  const reviewOnly = route.params?.review === true; // opened again from Monitor: read the guide, change nothing
  if (!plan) {
    return (
      <Screen>
        <P>This sampling plan could not be found. Go back and enter the plot area again.</P>
        <Btn title="Back to sampling plan" outline onPress={() => navigation.goBack()} />
      </Screen>
    );
  }
  const steps = preparationSteps(plan.holes);

  // Confirms this composite sample: stores the plot area (unlocking the sensor readings) and
  // returns to Monitor. If readings are already saved they belong to the previous sample,
  // so the user must agree to discard them first. Cancel changes nothing.
  const ready = () => {
    const confirm = () => {
      if (!confirmSample(plan.area)) return;
      navigation.popToTop();
      navigation.navigate('Main', { screen: 'Monitor' });
    };
    if (readings.some(Boolean)) {
      Alert.alert(
        'Discard current readings?',
        'Confirming a new composite sample will discard the sensor readings you have already saved in this assessment.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Discard readings', style: 'destructive', onPress: confirm },
        ],
      );
      return;
    }
    confirm();
  };

  return (
    <Screen>
      <H2>Soil preparation guide</H2>
      <P>
        Prepare one composite soil sample. For this plot ({formatArea(plan.area)} m²) you will collect soil from {plan.holes} sampling {plan.holes === 1 ? 'hole' : 'holes'}.
      </P>

      <H2>Sampling hole diagram</H2>
      <SamplingDiagram count={plan.holes} completed={0} current={0} />
      <P>The numbered circles show where to collect soil. This is an approximate placement guide, not GPS positions.</P>

      <H2>Steps</H2>
      <Card>
        {steps.map((step, index) => (
          <View key={index} style={{ flexDirection: 'row', marginBottom: index === steps.length - 1 ? 0 : 10 }}>
            <Text style={{ width: 26, fontWeight: '700', color: C.g }}>{index + 1}.</Text>
            <Text style={{ flex: 1, color: C.ink, lineHeight: 20 }}>{step}</Text>
          </View>
        ))}
      </Card>

      <H2>Then take the sensor readings</H2>
      <P>
        When the sample is ready, you will take three sensor readings from this same cup or bucket. For each reading, withdraw the probe and reinsert it at a different position in the prepared soil, where possible.
      </P>
      <P style={{ marginTop: 6 }}>{CONSISTENCY_NOTE}</P>

      {reviewOnly ? (
        <Btn title="Back to Monitor" outline onPress={() => navigation.goBack()} />
      ) : (
        <>
          <Btn title="Composite sample is ready" onPress={ready} />
          <Btn title="Back to sampling plan" outline onPress={() => navigation.goBack()} />
        </>
      )}
    </Screen>
  );
}

export function Area({ route, navigation }) {
  const index = route.params?.index ?? 0;
  const { plotArea, readings, setReadings } = useApp();
  const [reading, setReading] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    navigation.setOptions({ title: `Sensor reading ${index + 1} of ${N_READINGS}` });
  }, [index, navigation]);

  const read = async () => {
    setBusy(true);
    try {
      const values = await readOnce();
      if (!validate(values)) {
        Alert.alert('Invalid reading', 'The ESP32 returned values outside the expected ranges. Check the probe and sensor response, then try again.');
        return;
      }
      setReading(values);
    } catch (error) {
      Alert.alert('Could not read sensor', error?.message || 'Check the Bluetooth connection, ESP32 power, RS485 wiring, and sensor response.');
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    if (!reading) return;
    // Readings are saved strictly in order: this screen may only fill the next empty slot, so a
    // reading can never be skipped, duplicated or overwritten (or saved with no confirmed sample).
    if (!plotArea || readings.findIndex(item => !item) !== index) {
      navigation.goBack();
      return;
    }
    const nextReadings = [...readings];
    nextReadings[index] = reading;
    setReadings(nextReadings);
    navigation.goBack();
  };

  return (
    <Screen>
      <H2>Sensor reading {index + 1} of {N_READINGS}</H2>
      <P>
        Take this reading from the same prepared composite sample.
        {index > 0 ? ' Withdraw the probe and reinsert it at a different position in the same cup or bucket, where possible.' : ''}
      </P>
      {reading ? (
        PARAMS.map(parameter => (
          <Card key={parameter.k}>
            <Row>
              <Text>{parameter.label}</Text>
              <Text style={{ fontWeight: '700' }}>{reading[parameter.k]} {parameter.unit}</Text>
            </Row>
          </Card>
        ))
      ) : (
        <P>{busy ? 'Requesting a live reading from the ESP32…' : 'No reading yet. Insert the probe into the prepared soil, then tap Read from device.'}</P>
      )}
      <Btn title={busy ? 'Reading…' : 'Read from device'} outline onPress={read} disabled={busy} />
      <Row style={{ gap: 10 }}>
        <Btn title="Retake" outline onPress={() => setReading(null)} style={{ flex: 1 }} disabled={!reading || busy} />
        <Btn title="Save" onPress={save} style={{ flex: 1 }} disabled={!reading || busy} />
      </Row>
    </Screen>
  );
}

export function Average({ navigation }) {
  const { readings } = useApp();
  const avg = average(readings);
  if (!avg) {
    return <Screen><P>{INCOMPLETE_READINGS_MESSAGE}</P></Screen>;
  }
  const evaluation = evaluateCrops(avg);
  if (!evaluation) {
    return <Screen><P>The averaged readings could not be evaluated. Retake the readings and try again.</P></Screen>;
  }
  const compatible = evaluation.filter(result => result.compatible).map(result => result.crop);

  return (
    <Screen>
      <H2>Average results ({N_READINGS} sensor readings)</H2>
      {PARAMS.map(parameter => (
        <Card key={parameter.k}>
          <Row>
            <Text>{parameter.label}</Text>
            <Text style={{ fontWeight: '700' }}>{formatValue(avg[parameter.k])} {parameter.unit}</Text>
          </Row>
        </Card>
      ))}
      <View style={[st.verdict, { backgroundColor: compatible.length ? C.okbg : C.badbg }]}>
        <Text style={{ fontSize: 17, fontWeight: '700', color: compatible.length ? C.ok : C.bad }}>
          {compatible.length
            ? `${compatible.length} of ${evaluation.length} crops compatible`
            : 'No supported crop is compatible based on the six measured parameters.'}
        </Text>
        <P>
          {compatible.length
            ? compatible.join(', ')
            : 'Use View recommendations below to open the Crop Recommendation screen and see the flagged parameters and threshold details.'}
        </P>
      </View>
      <Btn title="View recommendations" onPress={() => navigation.navigate('Crops')} />
    </Screen>
  );
}

export function Crops({ navigation }) {
  const { readings, pref, setPref } = useApp();
  const avg = average(readings);
  if (!avg) return <Screen><P>{INCOMPLETE_READINGS_MESSAGE}</P></Screen>;
  const evaluation = evaluateCrops(avg);
  if (!evaluation) {
    return <Screen><P>The averaged readings could not be evaluated. Retake the readings and try again.</P></Screen>;
  }

  return (
    <Screen>
      <P>Current season: <Text style={{ fontWeight: '700' }}>{currentSeason()}</Text></P>
      <P style={{ marginTop: 6 }}>Tap a crop to set it as your preferred crop.</P>
      <View style={{ marginTop: 10 }}>
        {evaluation.map(({ crop, compatible, failedParameters }) => (
          <Card key={crop} onPress={() => setPref(crop)} style={crop === pref ? { borderColor: C.g, borderWidth: 2 } : null}>
            <Row>
              <Text style={{ fontSize: 17 }}>{ICON[crop]} <Text style={{ fontWeight: '700' }}>{crop}</Text></Text>
              <Tag text={compatible ? 'Compatible' : 'Incompatible'} kind={compatible ? 'ok' : 'bad'} />
            </Row>
            {failedParameters.length > 0 && (
              <View style={{ marginTop: 8 }}>
                <P style={{ fontWeight: '700', color: C.ink }}>Flagged parameters</P>
                {failedParameters.map(parameter => (
                  <P key={parameter.key}>• {parameter.label} – {parameter.status}</P>
                ))}
              </View>
            )}
            {crop === pref && <P>Preferred crop</P>}
          </Card>
        ))}
      </View>
      <P style={{ textAlign: 'center', marginTop: 8 }}>Compatibility is based only on the six measured parameters.</P>
      <Btn title="View soil amendment suggestions" onPress={() => navigation.navigate('Amend')} />
    </Screen>
  );
}

export function Amend({ navigation }) {
  const { readings, pref, saveRecord } = useApp();
  const avg = average(readings);
  if (!avg) return <Screen><P>{INCOMPLETE_READINGS_MESSAGE}</P></Screen>;

  // The list shown on this screen. The SAME list is saved with the record, so a saved
  // record always holds exactly what the user saw (label, status and tip as displayed).
  const suggestions = amendments(avg, pref).map(suggestion => ({
    key: suggestion.k,
    label: PARAMS.find(parameter => parameter.k === suggestion.k)?.label || suggestion.k,
    status: suggestion.low ? 'Too low' : 'Too high',
    value: suggestion.value,
    range: [suggestion.range[0], suggestion.range[1]],
    tip: suggestion.tip,
  }));

  const save = () => {
    saveRecord(avg, compatibleCrops(avg), suggestions);
    navigation.popToTop();
    navigation.navigate('Main', { screen: 'Records' });
  };

  return (
    <Screen>
      <P>Current season: <Text style={{ fontWeight: '700' }}>{currentSeason()}</Text></P>
      <P style={{ marginTop: 6 }}>Preferred crop: <Text style={{ fontWeight: '700' }}>{ICON[pref]} {pref}</Text></P>
      <View style={{ marginTop: 10 }}>
        {suggestions.length ? suggestions.map(suggestion => (
          <Card key={suggestion.key}>
            <Row>
              <Text style={{ fontWeight: '700' }}>{suggestion.label}</Text>
              <Tag text={suggestion.status} kind="bad" />
            </Row>
            <P>Current {formatValue(suggestion.value)} · target {suggestion.range[0]}–{suggestion.range[1]}</P>
            <Text style={{ color: C.ink, marginTop: 4 }}>{suggestion.tip}</Text>
          </Card>
        )) : (
          <View style={[st.verdict, { backgroundColor: C.okbg }]}>
            <Text style={{ fontWeight: '700', color: C.ok }}>Your soil is compatible. No amendments needed.</Text>
          </View>
        )}
      </View>
      <P style={{ textAlign: 'center', marginTop: 8 }}>Guidance only. Not a replacement for advice from the Department of Agriculture or certified specialists.</P>
      <Btn title="Save assessment" onPress={save} />
    </Screen>
  );
}

// Number of compatible crops saved with a record. A record that has no list (for example one that
// came back from the cloud without an empty array) counts as 0 instead of crashing the list.
const compatibleCount = record => (Array.isArray(record.compatible) ? record.compatible.length : 0);

export function Records({ navigation }) {
  const { records } = useApp();
  return (
    <Screen>
      <H1>Monitoring records</H1>
      {records.length ? records.map(record => (
        <Card key={record.id} onPress={() => navigation.navigate('RecordDetail', { id: record.id })}>
          <Row>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700' }}>{record.name || 'Untitled session'}</Text>
              <P>{new Date(record.date).toLocaleString()} · {record.synced ? 'synced' : 'on this phone'}</P>
              {record.location ? <P>{record.location}</P> : null}
            </View>
            <Tag text={`${compatibleCount(record)} compatible`} kind={compatibleCount(record) ? 'ok' : 'bad'} />
          </Row>
        </Card>
      )) : <P>No records yet. Complete a monitoring session and tap Save assessment.</P>}
    </Screen>
  );
}

const DetailRow = ({ label, value }) => (
  <Row style={{ marginTop: 8 }}>
    <Text style={{ flex: 1 }}>{label}</Text>
    <Text style={{ flex: 1, fontWeight: '700', textAlign: 'right' }}>{value}</Text>
  </Row>
);

export function RecordDetail({ route, navigation }) {
  const { records, owner, deleteRecord } = useApp();
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false); // blocks a second delete started before the screen redraws
  const record = records.find(item => item.id === route.params?.id);
  if (!record) {
    return <Screen><P>This record could not be found.</P></Screen>;
  }

  const savedDate = new Date(record.date);
  const dateText = Number.isNaN(savedDate.getTime()) ? 'Unknown' : savedDate.toLocaleString();
  const preferredText = record.pref ? `${ICON[record.pref] || ''} ${record.pref}`.trim() : 'Not recorded';
  const compatibleText = Array.isArray(record.compatible) && record.compatible.length
    ? record.compatible.join(', ')
    : 'None';

  // Which kind of delete applies (decides the warning text):
  //   'unsynced' = never uploaded, so only the phone copy exists
  //   'guest'    = uploaded in guest mode; its cloud copy cannot be removed from guest mode
  //   'account'  = uploaded under an email account; deleted from the cloud account first, then the phone
  const deleteKind = !record.synced ? 'unsynced' : owner === GUEST_OWNER ? 'guest' : 'account';

  const runDelete = async () => {
    if (deletingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    try {
      const deleted = await deleteRecord(record.id, record.synced);
      if (deleted && navigation.isFocused()) navigation.goBack(); // back to the Records list
    } catch (error) {
      Alert.alert('Could not delete', error?.message || 'Something went wrong. Nothing was deleted.');
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  const confirmDelete = () => {
    const details = `${record.name || 'Untitled session'}\nSaved: ${dateText}\n\n`;
    const warning = deleteKind === 'guest'
      ? 'This record was uploaded while using guest mode. Its cloud copy cannot be removed from guest mode and will remain in Firebase. Delete it from this phone only? This cannot be undone.'
      : deleteKind === 'account'
        ? 'This record will be deleted from both this phone and your cloud account. It cannot be recovered. An internet connection is required.'
        : 'This record has not been uploaded. It will be deleted from this phone. This cannot be undone.';
    Alert.alert('Delete this record?', details + warning, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: runDelete },
    ]);
  };

  return (
    <Screen>
      <H2>Assessment</H2>
      <Card>
        <DetailRow label="Assessment name" value={record.name || 'Untitled session'} />
        <DetailRow label="Location" value={record.location || 'Not provided'} />
        <DetailRow label="Estimated plot area" value={typeof record.plotArea === 'number' && Number.isFinite(record.plotArea) && record.plotArea > 0 ? `${formatArea(record.plotArea)} m²` : 'Not recorded'} />
        <DetailRow label="Date" value={dateText} />
        <DetailRow label="Preferred crop" value={preferredText} />
        <DetailRow label="Compatible crops" value={compatibleText} />
      </Card>

      <H2>Average soil readings</H2>
      <Card>
        {PARAMS.map(parameter => (
          <DetailRow
            key={parameter.k}
            label={parameter.label}
            value={`${formatValue(record.avg?.[parameter.k])} ${parameter.unit}`.trim()}
          />
        ))}
      </Card>

      <H2>Amendment recommendations</H2>
      {Array.isArray(record.amendments) ? (
        record.amendments.length ? (
          record.amendments.map((item, index) => (
            <Card key={item.key || index}>
              <Row>
                <Text style={{ fontWeight: '700', flex: 1 }}>{item.label || item.key}</Text>
                {item.status ? <Tag text={item.status} kind="bad" /> : null}
              </Row>
              <P>
                Measured {formatValue(item.value)}
                {Array.isArray(item.range) && item.range.length === 2 ? ` · target ${item.range[0]}–${item.range[1]}` : ''}
              </P>
              {item.tip ? <Text style={{ color: C.ink, marginTop: 4 }}>{item.tip}</Text> : null}
            </Card>
          ))
        ) : (
          <View style={[st.verdict, { backgroundColor: C.okbg }]}>
            <Text style={{ fontWeight: '700', color: C.ok }}>Your soil is compatible. No amendments needed.</Text>
          </View>
        )
      ) : (
        <Card>
          <P>Amendment recommendations were not saved with this record.</P>
        </Card>
      )}

      <H2>Synchronization</H2>
      <Card>
        <Row>
          <Text>Status</Text>
          <Tag text={record.synced ? 'Synced' : 'On this phone only'} kind={record.synced ? 'ok' : 'warn'} />
        </Row>
      </Card>

      <Btn
        title={deleting ? 'Deleting…' : 'Delete record'}
        outline
        danger
        disabled={deleting}
        onPress={confirmDelete}
        style={{ marginTop: 20 }}
      />
    </Screen>
  );
}

export function Sync() {
  const { owner, sync, lastSync, records, retrieveCloudRecords } = useApp();
  const [message, setMessage] = useState('');
  const [retrieving, setRetrieving] = useState(false);
  const isGuest = owner === GUEST_OWNER;
  const ownerNow = useRef(owner); // always the CURRENT owner, so a late result for another account is ignored
  ownerNow.current = owner;
  const pending = records.filter(record => !record.synced).length;

  // Manual download of this account's cloud records. Never runs automatically.
  const retrieve = async () => {
    if (retrieving || isGuest) return;
    const startOwner = owner;
    setRetrieving(true);
    try {
      const result = await retrieveCloudRecords();
      if (!result || ownerNow.current !== startOwner) return; // the account changed meanwhile: ignore
      const lines = [result.added > 0 ? `Retrieved ${result.added} new record(s) from the cloud.` : 'No new cloud records. Your records are up to date.'];
      if (result.marked > 0) lines.push(`${result.marked} record(s) on this phone were already in the cloud and are now marked synced.`);
      if (result.stale > 0) lines.push(`${result.stale} record(s) on this phone are marked synced but were not found in the cloud. They were kept on this phone.`);
      if (result.skipped > 0) lines.push(`${result.skipped} cloud record(s) could not be read and were skipped.`);
      setMessage(lines.join('\n'));
    } catch (error) {
      if (ownerNow.current !== startOwner) return;
      setMessage(error?.message || 'Cloud records could not be retrieved. Your records on this phone were not changed. Please try again.');
    } finally {
      setRetrieving(false);
    }
  };

  return (
    <Screen>
      <View style={{ alignItems: 'center', paddingTop: 30 }}>
        <View style={[st.logo, { backgroundColor: C.g2 }]}><Text style={{ fontSize: 40 }}>☁️</Text></View>
        <P>Last sync</P>
        <Text style={{ fontWeight: '700' }}>{lastSync ? new Date(lastSync).toLocaleString() : 'Never'}</Text>
        <P style={{ marginTop: 10 }}>{message || (pending ? `${pending} record(s) waiting to sync.` : 'All data are up to date.')}</P>
      </View>
      <Btn title="Sync now" onPress={async () => {
        try {
          const count = await sync();
          setMessage(
            count > 0
              ? `${count} record(s) uploaded to the cloud.`
              : 'Nothing to upload. All records are already synced.'
          );
        } catch (error) {
          setMessage(error?.message || 'Sync failed.');
        }
      }} />
      <Btn title={retrieving ? 'Retrieving…' : 'Retrieve cloud records'} outline onPress={retrieve} disabled={isGuest || retrieving} />
      <P style={{ marginTop: 8 }}>Records are saved on this phone first. They are uploaded to the cloud only when you tap Sync now with an internet connection.</P>
      <P style={{ marginTop: 6 }}>
        {isGuest
          ? 'Cloud retrieval is available only when you are signed in with an email account. Guest records stay on this phone.'
          : 'Retrieve cloud records downloads records saved to your account from other devices. It never removes records from this phone.'}
      </P>
    </Screen>
  );
}

export function Profile({ navigation }) {
  const { owner, records, switchOwner } = useApp();
  const isGuest = owner === GUEST_OWNER;
  const email = isGuest ? null : currentAccountEmail();
  const pending = records.filter(record => !record.synced).length;

  // Signs out of Firebase (accounts only), clears only in-memory state, then shows Login.
  // Records stored on the phone are never deleted.
  const leave = async () => {
    try {
      if (!isGuest) await signOutAccount();
      switchOwner(GUEST_OWNER);
      navigation.getParent()?.replace('Login');
    } catch {
      Alert.alert('Could not log out', 'Something went wrong while logging out. Please try again.');
    }
  };

  const logOut = () => {
    if (!pending) {
      leave();
      return;
    }
    const when = isGuest ? 'the next time you tap Sync now as a guest' : 'the next time you log in and tap Sync now';
    Alert.alert(
      'Log out?',
      `${pending} record(s) are not uploaded yet. They stay on this phone and upload ${when}. Log out anyway?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Log out', style: 'destructive', onPress: leave },
      ]
    );
  };

  return (
    <Screen>
      <H1>Profile</H1>
      <Card>
        <P>{isGuest ? 'Using AgriSense as' : 'Signed in as'}</P>
        <Text style={{ fontWeight: '700' }}>{isGuest ? 'Guest' : email || 'Email account'}</Text>
        {isGuest && <P>Guest records stay on this phone until you tap Sync now. They are not linked to an email account.</P>}
      </Card>
      {['Account settings', 'Device management', 'Units: mg/kg, °C, %', 'About AgriSense'].map(title => (
        <Card key={title}><Text>{title}</Text></Card>
      ))}
      <Btn title="Log out" outline danger onPress={logOut} />
    </Screen>
  );
}

const st = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 92, height: 92, borderRadius: 46, backgroundColor: C.g2, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 12, fontSize: 14, marginTop: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  q: { width: '48.5%', alignItems: 'center', paddingVertical: 18 },
  verdict: { borderRadius: 12, padding: 14, alignItems: 'center', marginTop: 12 },
});
