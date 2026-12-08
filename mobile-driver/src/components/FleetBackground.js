import React from "react";
import { Image, StyleSheet, View } from "react-native";

export const fleetLogo = require("../../assets/icon.png");

export default function FleetBackground() {
  return (
    <View style={styles.background} pointerEvents="none" importantForAccessibility="no-hide-descendants">
      <Image source={fleetLogo} resizeMode="contain" style={styles.logo} accessible={false} />
    </View>
  );
}

const styles = StyleSheet.create({
  background: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", backgroundColor: "#eef2ff" },
  logo: { width: "70%", height: "65%", maxWidth: 480, opacity: 0.16 },
});
