import { useCallback, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Camera, CameraType } from 'react-native-camera-kit';

interface CredentialsScannerProps {
  onScan: (credentials: string) => void;
}

export const CredentialsScanner = (props: CredentialsScannerProps) => {
  const { onScan } = props;
  const [credentialsMasked, setCredentialsMasked] = useState<string | null>(null);
  const [showScanner, setShowScanner] = useState(true);
  const lock = useRef(false);

  const handleQrRead = useCallback(
    (event: any) => {
      if (lock.current) return;
      const value: string | undefined = event?.nativeEvent?.codeStringValue ?? event?.codeStringValue;
      if (!value) return;

      lock.current = true;
      try {
        const creds = value.trim();
        onScan(creds);
        const atCode = creds.match(/^AT-\d{4}-\d{4}(?=:)/)?.[0] ?? '';
        setCredentialsMasked(`${atCode}:*****`);
        setShowScanner(false);
      } catch (e: any) {
        Alert.alert('Invalid QR', e?.message ?? 'Could not parse credentials');
      } finally {
        setTimeout(() => (lock.current = false), 1000);
      }
    },
    [onScan],
  );

  return (
    <View style={styles.card}>
      <View style={styles.rowBetween}>
        <Text style={styles.sectionTitle}>API Credentials</Text>
        <TouchableOpacity onPress={() => setShowScanner(s => !s)}>
          <Text style={styles.linkText}>{showScanner ? 'Hide scanner' : credentialsMasked ? 'Rescan QR' : 'Scan QR'}</Text>
        </TouchableOpacity>
      </View>

      {showScanner && (
        <View style={styles.scannerWrap}>
          <Camera
            style={styles.camera}
            cameraType={CameraType.Back}
            scanBarcode
            onReadCode={handleQrRead}
            showFrame
            laserColor="#1f6feb"
            frameColor="#1f6feb"
          />
          <Text style={styles.scannerHint}>Point at a QR containing your ApiToken</Text>
        </View>
      )}

      {credentialsMasked ? <Text style={styles.bold}>{credentialsMasked}</Text> : <Text style={styles.muted}>No credentials loaded yet.</Text>}
    </View>
  );
};

const styles = StyleSheet.create({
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
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  scannerWrap: { marginVertical: 8 },
  camera: {
    width: '100%',
    height: 220,
    borderRadius: 8,
    overflow: 'hidden',
  },
  scannerHint: {
    color: '#57606a',
    fontSize: 12,
    marginTop: 6,
    textAlign: 'center',
  },
  bold: { fontWeight: '700', color: '#0d1117' },
  muted: { color: '#57606a', fontSize: 13 },
  linkText: { color: '#0969da', fontSize: 14, fontWeight: '600' },
});
