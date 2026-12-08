import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import FleetBackground, { fleetLogo } from "../components/FleetBackground";
import Screen from "../components/Screen";
import ServerSettings from "../components/ServerSettings";
import { useAuth } from "../context/AuthContext";

const LoginScreen = ({ navigation }) => {
  const { width } = useWindowDimensions();
  const isTablet = width >= 900;
  const { login, loginWithFingerprint, rememberedAccount, localLockMode, setError, error } = useAuth();
  const [associateAnother, setAssociateAnother] = useState(false);
  const connectingKnownAccount = Boolean(rememberedAccount && !associateAnother);
  const [number, setNumber] = useState("");
  const [useLicense, setUseLicense] = useState(false);
  const [password, setPassword] = useState("");
  const [pairingCode, setPairingCode] = useState("");
  const [enterCode, setEnterCode] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [choosePassword, setChoosePassword] = useState(false);
  const canUseFingerprint = connectingKnownAccount && localLockMode === "fingerprint" && rememberedAccount.biometric;
  const showPasswordForm = !canUseFingerprint || choosePassword;
  const passwordInput = useRef(null);
  const submitting = useRef(false);
  const scanHandled = useRef(false);
  const validPairingCode = /^[a-f0-9]{64}$/.test(pairingCode);
  const ready = Boolean(password && (connectingKnownAccount || validPairingCode || (!pairingCode && number.trim())));

  const onSubmit = async (fingerprint = false, code = pairingCode) => {
    if (submitting.current) return;
    submitting.current = true;
    setLoading(true);
    setError("");
    try {
      if (fingerprint) await loginWithFingerprint();
      else await login(connectingKnownAccount || code ? null : number.trim(), password, code, useLicense);
    } catch (e) {
      setError(e?.response?.data?.message || e.message || "Erreur de connexion");
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  const openScanner = async () => {
    const access = permission?.granted ? permission : await requestPermission();
    if (access.granted) {
      scanHandled.current = false;
      setScanning(true);
    }
    else setError("Autorise la caméra pour scanner le QR code d’association.");
  };

  return (
    <Screen scroll={false}>
      <Modal visible={scanning} onRequestClose={() => setScanning(false)}>
        <CameraView style={styles.root} barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={({ data }) => {
          const match = /^FLEET_PAIR:([a-f0-9]{64})$/i.exec(data?.trim());
          if (!match || scanHandled.current) return;
          scanHandled.current = true;
          const code = match[1].toLowerCase();
          setPairingCode(code);
          setScanning(false);
          setError("");
          if (password) onSubmit(false, code);
          else requestAnimationFrame(() => passwordInput.current?.focus());
        }} />
        <TouchableOpacity style={styles.scanClose} onPress={() => setScanning(false)}>
          <Text>Fermer le scanner</Text>
        </TouchableOpacity>
      </Modal>
      <KeyboardAvoidingView style={styles.root} behavior="padding" keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 24}>
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={[styles.shell, isTablet && styles.shellTablet]}>
          <View style={[styles.hero, isTablet && styles.heroTablet]}>
            <FleetBackground />
            <View style={styles.heroTop}>
              <View style={styles.brandChip}>
                <Text style={styles.brandChipText}>FLEETENERGY</Text>
              </View>
              <ServerSettings compact disabled={loading} onChanged={() => { setNumber(""); setPassword(""); setPairingCode(""); setUseLicense(false); setAssociateAnother(false); setEnterCode(false); setChoosePassword(false); }} />
            </View>
            <View style={styles.heroLogo}>
              <Image source={fleetLogo} style={styles.heroLogoImage} resizeMode="contain" accessible={false} />
            </View>
            <Text style={[styles.heroTitle, isTablet && styles.heroTitleTablet]}>Système de Gestion</Text>
            <Text style={[styles.heroSubtitle, isTablet && styles.heroSubtitleTablet]}>Flotte & Énergie</Text>

            <View style={styles.featuresRow}>
              <View style={styles.featureCard}>
                <Feather name="shield" size={16} color="#4f46e5" />
                <Text style={styles.featureText}>Accès sécurisé</Text>
              </View>
              <View style={styles.featureCard}>
                <Feather name="bar-chart-2" size={16} color="#4f46e5" />
                <Text style={styles.featureText}>Suivi intelligent</Text>
              </View>
            </View>
          </View>

          <View style={[styles.formPanel, isTablet && styles.formPanelTablet]}>
            <Text style={[styles.welcome, isTablet && styles.welcomeTablet]}>Bienvenue !</Text>
            <Text style={styles.welcomeSub}>{connectingKnownAccount ? rememberedAccount.name : "Associez votre accès FleetEnergy à cet appareil."}</Text>

            {!connectingKnownAccount && !validPairingCode && <>

            <TouchableOpacity onPress={() => { setUseLicense(current => !current); setNumber(""); }} accessibilityRole="button">
              <Text style={styles.pairLabel}>{useLicense ? "Utiliser le téléphone" : "Utiliser le permis"}</Text>
            </TouchableOpacity>
            <Text style={styles.label}>{useLicense ? "Numéro de permis" : "Numéro de téléphone"}</Text>
            <View style={styles.inputWrap}>
              <Feather name="credit-card" size={18} color="#94a3b8" style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder={useLicense ? "AB123456" : "+2250700000000"}
                placeholderTextColor="#64748b"
                autoCapitalize="none"
                keyboardType={useLicense ? "default" : "phone-pad"}
                autoCorrect={false}
                value={number}
                onChangeText={setNumber}
              />
            </View>

            </>}
            {showPasswordForm && <>
            <Text style={styles.label}>Mot de passe</Text>
            <View style={styles.inputWrap}>
              <Feather name="lock" size={18} color="#94a3b8" style={styles.inputIcon} />
              <TextInput
                ref={passwordInput}
                style={[styles.input, styles.inputWithToggle]}
                placeholder="Votre mot de passe"
                placeholderTextColor="#64748b"
                selectionColor="#1d4ed8"
                secureTextEntry={!showPassword}
                value={password}
                onChangeText={setPassword}
                onSubmitEditing={() => { if (ready && !loading) onSubmit(); }}
                returnKeyType="go"
              />
              <TouchableOpacity style={styles.eyeToggle} accessibilityRole="button"
                accessibilityLabel={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                onPress={() => setShowPassword(v => !v)}>
                <Feather name={showPassword ? "eye-off" : "eye"} size={18} color="#94a3b8" />
              </TouchableOpacity>
            </View>

            {!connectingKnownAccount && validPairingCode && <Text style={styles.welcomeSub}>QR d’association reconnu. Saisis ton mot de passe pour terminer.</Text>}

            <TouchableOpacity
              style={[styles.button, (loading || !ready) && styles.buttonDisabled]}
              onPress={() => onSubmit()}
              disabled={loading || !ready}
            >
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Se connecter</Text>}
            </TouchableOpacity>
            </>}
            {!!error && <Text style={styles.error}>{error}</Text>}
            {canUseFingerprint && (
              <TouchableOpacity style={styles.pairButton} onPress={() => onSubmit(true)} disabled={loading} accessibilityRole="button">
                <Text style={styles.pairLabel}>Se connecter avec l’empreinte</Text>
              </TouchableOpacity>
            )}
            {canUseFingerprint && !choosePassword && (
              <TouchableOpacity style={styles.pairButton} onPress={() => { setError(""); setChoosePassword(true); }} disabled={loading} accessibilityRole="button">
                <Text style={styles.pairLabel}>Se connecter avec le mot de passe</Text>
              </TouchableOpacity>
            )}
            {!!rememberedAccount && (
              <TouchableOpacity style={styles.pairButton} disabled={loading} onPress={() => {
                setAssociateAnother(!associateAnother); setNumber(""); setPassword(""); setPairingCode(""); setEnterCode(false); setChoosePassword(false); setError("");
              }}>
                <Text style={styles.pairLabel}>{associateAnother ? "Revenir au compte mémorisé" : "Associer un autre compte"}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.pairButton} onPress={() => navigation.navigate("GuideMobile")} accessibilityRole="button">
              <Text style={styles.pairLabel}>Guide utilisateur</Text>
            </TouchableOpacity>
            {!connectingKnownAccount && <>
            <TouchableOpacity style={styles.pairButton} onPress={openScanner} disabled={loading}>
              <Text style={styles.pairLabel}>{validPairingCode ? "Scanner un autre QR" : "Associer ce téléphone"}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.pairButton} onPress={() => setEnterCode(!enterCode)} disabled={loading}>
              <Text style={styles.pairLabel}>Saisir le code d’association</Text>
            </TouchableOpacity>
            {enterCode && <TextInput style={styles.input} value={pairingCode} onChangeText={value => setPairingCode(value.trim().toLowerCase())}
              accessibilityLabel="Code d’association" placeholder="Code fourni par l’administrateur" placeholderTextColor="#64748b"
              autoCapitalize="none" autoCorrect={false} maxLength={64} />}
            {!validPairingCode && <Text style={styles.welcomeSub}>Scanne le QR fourni par ton administrateur. Le mot de passe reste nécessaire.</Text>}
            </>}
          </View>
        </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
};

const styles = StyleSheet.create({
  pairButton: { alignItems: "center", justifyContent: "center", minHeight: 44, marginTop: 8 },
  pairLabel: { color: "#1d4ed8", fontWeight: "700" },
  scanClose: { padding: 20, alignItems: "center", backgroundColor: "#fff" },
  root: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  shell: {
    flex: 1,
    width: "100%",
    maxWidth: 1120,
    alignSelf: "center",
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    marginVertical: 6,
  },
  shellTablet: {
    flexDirection: "row",
    minHeight: 620,
  },
  hero: {
    backgroundColor: "#dde3f7",
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 18,
    alignItems: "center",
  },
  heroTablet: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  heroTop: { width: "100%", flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 },
  brandChip: {
    borderWidth: 1,
    borderColor: "#c7d2fe",
    backgroundColor: "#fff",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  brandChipText: {
    color: "#4338ca",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  heroLogoImage: { width: 38, height: 38 },
  heroLogo: {
    marginTop: 10,
    width: 62,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#c7d2fe",
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  heroTitle: {
    marginTop: 10,
    fontSize: 24,
    fontWeight: "800",
    color: "#1e3a8a",
  },
  heroTitleTablet: {
    fontSize: 32,
  },
  heroSubtitle: {
    marginTop: 4,
    fontSize: 16,
    fontWeight: "700",
    color: "#4f46e5",
  },
  heroSubtitleTablet: {
    fontSize: 20,
  },
  featuresRow: {
    marginTop: 12,
    width: "100%",
    flexDirection: "row",
    gap: 10,
  },
  featureCard: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#dbeafe",
    backgroundColor: "#fff",
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  featureText: {
    color: "#0f172a",
    fontSize: 12,
    fontWeight: "600",
  },
  formPanel: {
    flex: 1,
    backgroundColor: "#fff",
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  formPanelTablet: {
    justifyContent: "center",
    paddingHorizontal: 28,
  },
  welcome: {
    fontSize: 34,
    fontWeight: "800",
    color: "#0f172a",
  },
  welcomeTablet: {
    fontSize: 40,
  },
  welcomeSub: {
    fontSize: 14,
    color: "#475569",
    marginTop: 4,
    marginBottom: 14,
  },
  label: {
    fontSize: 14,
    fontWeight: "700",
    color: "#1f2937",
    marginTop: 8,
    marginBottom: 6,
  },
  inputWrap: {
    position: "relative",
    justifyContent: "center",
  },
  inputIcon: {
    position: "absolute",
    left: 12,
    zIndex: 1,
  },
  input: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 12,
    backgroundColor: "#fff",
    color: "#0f172a",
    paddingLeft: 36,
    paddingRight: 12,
    paddingVertical: 12,
    fontSize: 15,
  },
  inputWithToggle: {
    paddingRight: 44,
  },
  eyeToggle: {
    position: "absolute",
    right: 12,
    zIndex: 1,
    padding: 4,
  },
  error: {
    color: "#b91c1c",
    fontSize: 13,
    marginTop: 10,
  },
  button: {
    backgroundColor: "#4f46e5",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 18,
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  buttonText: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 16,
  },
});

export default LoginScreen;
