import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StaticScreenProps, useNavigation } from '@react-navigation/native';
import { Buffer } from 'buffer';
import ChevronLeft from '../components/icons/ChevronLeft';
import { CredentialsScanner } from '../components/CredentialsScanner';
import type { PayNLTransactionType } from '../../specs/NativeEcrBridge';

const STATUS_PAID = 100;
const STATUS_AUTHORIZED = 95;
const SYNC_DELAY_MS = 2000;
const MAX_ATTEMPTS = 5;

type Props = StaticScreenProps<{
  orderId: string;
  transactionType: PayNLTransactionType;
  totalAmount: number;
}>;

export const ConfirmOrderScreen = ({ route }: Props) => {
  const { orderId, transactionType, totalAmount } = route.params;
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();

  const [credentials, setCredentials] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ confirmed: boolean; message: string } | null>(null);

  // Example only: in production, check the status on your backend and keep API credentials out of the app.
  const checkStatus = async () => {
    if (!credentials) {
      return;
    }

    setLoading(true);
    setResult(null);

    let latest = { confirmed: false, message: '' };
    for (let attempt = 0; attempt < MAX_ATTEMPTS && !latest.confirmed; attempt++) {
      // PAY. needs a moment to sync the transaction to the GMS API
      await new Promise<void>(resolve => setTimeout(resolve, SYNC_DELAY_MS));
      latest = await requestStatus(credentials);
    }

    setResult(latest);
    setLoading(false);
  };

  const requestStatus = async (apiCredentials: string) => {
    try {
      const response = await fetch(`https://rest.pay.nl/v2/transactions/${encodeURIComponent(orderId)}/status`, {
        headers: { Authorization: `Basic ${Buffer.from(apiCredentials, 'utf8').toString('base64')}`, Accept: 'application/json' },
      });
      if (!response.ok) {
        return { confirmed: false, message: `Could not check the order (HTTP ${response.status})` };
      }

      const { status, amount } = await response.json();
      const expectedStatus = transactionType === 'AUTH' ? STATUS_AUTHORIZED : STATUS_PAID;
      return {
        confirmed: status.code === expectedStatus && amount.value >= Math.round(totalAmount),
        message: `Status ${status.code} (${status.action}), amount €${(amount.value / 100).toFixed(2)}`,
      };
    } catch {
      return { confirmed: false, message: 'Could not check the order' };
    }
  };

  return (
    <View style={[styles.safe, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <TouchableOpacity style={styles.header} onPress={() => navigation.goBack()}>
          <ChevronLeft />
          <Text style={styles.title}>Confirm order</Text>
        </TouchableOpacity>

        <CredentialsScanner onScan={setCredentials} />

        <View style={styles.card}>
          <Text style={styles.label}>Order ID</Text>
          <Text style={styles.value}>{orderId}</Text>

          <TouchableOpacity style={[styles.button, (loading || !credentials) && styles.buttonDisabled]} onPress={checkStatus} disabled={loading || !credentials}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Check status</Text>}
          </TouchableOpacity>

          {result && (
            <Text style={[styles.result, result.confirmed ? styles.success : styles.error]}>
              {result.confirmed ? 'Confirmed: goods can be released.' : 'Not confirmed: do not release goods.'}
              {'\n'}
              {result.message}
            </Text>
          )}
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f6f8fa' },
  container: { padding: 16, paddingBottom: 24 },
  header: { gap: 10, flexDirection: 'row' },
  title: { color: '#1f2328', fontSize: 22, fontWeight: '700', marginBottom: 16 },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#d0d7de',
  },
  label: { color: '#1f2328', fontSize: 13, marginBottom: 6, fontWeight: '500' },
  value: { color: '#1f2328', fontSize: 16 },
  button: { backgroundColor: '#1f6feb', borderRadius: 8, padding: 14, alignItems: 'center', marginTop: 16 },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: '#ffffff', fontSize: 16, fontWeight: '600' },
  result: { marginTop: 12, fontSize: 14, fontWeight: '600' },
  success: { color: '#1a7f37' },
  error: { color: '#cf222e' },
});
