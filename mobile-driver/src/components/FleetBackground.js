import React from "react";
import { Image, StyleSheet, View } from "react-native";

export const fleetLogo = require("../../assets/icon.png");

const yefaLogo = require("../../assets/yefa-logo.png");
export const fleetBackgroundColor = "#f1faff";

export function YefaMark({ style }) {
  return <Image source={yefaLogo} resizeMode="contain" style={style} accessibilityLabel="YEFA Technologie" />;
}

export function FleetMark({ style }) {
  return <Image source={fleetLogo} resizeMode="contain" style={[styles.mark, style]} accessibilityLabel="FleetEnergy" />;
}

export default function FleetBackground() {
  return (
    <View style={styles.background} pointerEvents="none" importantForAccessibility="no-hide-descendants">
      <Image source={yefaLogo} resizeMode="contain" style={styles.logo} accessible={false} />
    </View>
  );
}

const styles = StyleSheet.create({
  background: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", backgroundColor: fleetBackgroundColor },
  mark: { width: 36, height: 36, backgroundColor: "#fff", borderRadius: 8 },
  logo: { width: "70%", height: "65%", maxWidth: 480, opacity: 0.12 },
});
