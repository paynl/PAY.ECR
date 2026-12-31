import { useCallback, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import  { CommonActions, StaticScreenProps, useNavigation } from '@react-navigation/native';
import { Buffer } from 'buffer';
import ChevronLeft from '../components/icons/ChevronLeft';
import NativeEcrBridge, { PosMessage, PosTerminal } from '../../specs/NativeEcrBridge';
import { useLogs } from '../context/LoggingContext';
import PrettyJson from '../components/PrettyJson';
import { CredentialsScanner } from '../components/CredentialsScanner';
import Slider from '@react-native-community/slider';

const ORDER_ID_PATTERN = /^\d+X[0-9a-f]+$/;

type Props = StaticScreenProps<{
  terminal: PosTerminal;
  orderId: string;
  amount: number;
}>;

export const CaptureScreen = ({ route }: Props) => {
  const { orderId: routeOrderId, amount: routeAmount } = route.params;
  const { appendLog } = useLogs();

  const insets = useSafeAreaInsets();
  const navigation = useNavigation();

  const [orderId] = useState<string>(routeOrderId); // readonly prop
  const [amount, setAmount] = useState<string>(String(routeAmount)); // readonly prop

  const [credentials, setCredentials] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleScan = useCallback((creds: string) => {
    setCredentials(creds);
    setError(null);
  }, []);

  // Example only: in production, run the capture on your backend and keep API credentials out of the app.
  const handleCapture = async () => {
    if (!credentials) {
      return;
    }
    if (!ORDER_ID_PATTERN.test(orderId)) {
      setError('Invalid order ID');
      return;
    }

    setLoading(true);

    const buff = new Buffer(credentials, 'utf8');

    const response = await fetch(`https://rest.pay.nl/v2/transactions/${encodeURIComponent(orderId)}/capture`, {
      method: 'PATCH',
      headers: { Authorization: `Basic ${buff.toString('base64')}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ amount: Math.round(parseFloat(amount) * 100) }),
    });
    const responseBody = await response.text();
    console.log(responseBody);
    setResponse(responseBody);
    setLoading(false);
    setError(response.status >= 400 ? 'Failed to capture transaction' : null);
  };

  const resetBack = () => {
    const message: PosMessage = {
      type: 'ORDER_CREATE',
      service: undefined,
      transaction: {
        type: 'PAYMENT',
        amount: { value: 0, currency: 'EUR' },
        description: undefined,
        reference: undefined,
        order: {
          products: [],
        },
      },
    };
    appendLog('Sending : ' + JSON.stringify(message));
    NativeEcrBridge.sendMessage(message).then(() => {
      navigation.dispatch(
        CommonActions.reset({
          routes: [{ name: 'Discovery' }, { name: 'Ecr', params: { terminal: route.params.terminal } }],
        }),
      );
    });
  };

  return (
    <View style={[styles.safe, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <TouchableOpacity style={{ gap: 10, flexDirection: 'row' }} onPress={resetBack}>
            <ChevronLeft />
            <Text style={styles.title}>Capture Transaction</Text>
          </TouchableOpacity>

          <CredentialsScanner onScan={handleScan} />

          {/* Transaction (read-only) */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Transaction</Text>

            <Text style={styles.label}>Order ID</Text>
            <View style={[styles.input, styles.readonlyBox]}>
              <Text style={styles.readonlyText} numberOfLines={1}>
                {orderId}
              </Text>
            </View>

            <Text style={styles.label}>Amount to capture</Text>
            <View style={[styles.input, styles.readonlyBox]}>
              <Text style={styles.readonlyText}>{amount}</Text>
            </View>

            <Slider
              style={{ width: '100%', height: 40 }}
              minimumValue={0.01}
              maximumValue={routeAmount}
              step={0.01}
              minimumTrackTintColor="#1f6feb"
              maximumTrackTintColor="#1f2328"
              thumbSize={26}
              onValueChange={(x) => setAmount(x.toFixed(2))}
            />

            <TouchableOpacity
              style={[styles.button, (loading || !credentials) && styles.buttonDisabled]}
              onPress={handleCapture}
              disabled={loading || !credentials}
            >
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Capture</Text>}
            </TouchableOpacity>

            {error && <Text style={styles.error}>{error}</Text>}

            {response && <PrettyJson data={response} />}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

// ─── Styles ──────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f6f8fa' },
  flex: { flex: 1 },
  container: { padding: 16, paddingBottom: 24 },

  title: {
    color: '#1f2328',
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 16,
  },

  card: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#d0d7de',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },

  sectionTitle: {
    color: '#1f2328',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 12,
  },

  credsBox: {
    backgroundColor: '#f6f8fa',
    padding: 10,
    borderRadius: 8,
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#d0d7de',
  },
  credsText: { color: '#1f2328', fontSize: 13, marginVertical: 2 },

  label: {
    color: '#1f2328',
    fontSize: 13,
    marginBottom: 6,
    marginTop: 8,
    fontWeight: '500',
  },

  input: {
    backgroundColor: '#f6f8fa',
    borderWidth: 1,
    borderColor: '#d0d7de',
    borderRadius: 8,
    padding: 12,
    color: '#1f2328',
    fontSize: 16,
  },
  readonlyBox: { justifyContent: 'center' },
  readonlyText: { color: '#1f2328', fontSize: 16 },

  button: {
    backgroundColor: '#1f6feb',
    borderRadius: 8,
    padding: 14,
    alignItems: 'center',
    marginTop: 16,
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: '#ffffff', fontSize: 16, fontWeight: '600' },

  error: {
    color: '#cf222e',
    marginTop: 12,
    fontSize: 13,
  },

  responseBox: {
    marginTop: 14,
    padding: 12,
    borderRadius: 8,
    backgroundColor: '#f6f8fa',
    borderWidth: 1,
    borderColor: '#2da44e',
  },
  success: { color: '#1a7f37', fontWeight: '700', marginBottom: 6 },
  codeBlock: {
    color: '#1f2328',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12,
  },

  linkButton: { alignItems: 'center', padding: 12 },
});
