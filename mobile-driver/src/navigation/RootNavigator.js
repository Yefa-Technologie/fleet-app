import React from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import FleetBackground from "../components/FleetBackground";
import MobileUserGuide from "../screens/MobileUserGuide";
import LoginScreen from "../screens/LoginScreen";
import DriverTabs from "./DriverTabs";
import StationManagerNavigator from "./StationManagerNavigator";
import { useAuth } from "../context/AuthContext";
import DeviceLock from "../components/DeviceLock";

const Stack = createNativeStackNavigator();

const RootNavigator = () => {
  const { loading, isAuthenticated, isStationManager, locked } = useAuth();

  if (loading) {
    return (
      <View style={styles.center}>
        <FleetBackground />
        <ActivityIndicator size="large" color="#1d4ed8" />
      </View>
    );
  }
  if (locked && isAuthenticated) return <DeviceLock locked />;

  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {!isAuthenticated ? (
          <Stack.Screen name="Login" component={LoginScreen} />
        ) : isStationManager ? (
          <Stack.Screen name="StationManager" component={StationManagerNavigator} />
        ) : (
          <Stack.Screen name="DriverTabs" component={DriverTabs} />
        )}
        <Stack.Screen name="GuideMobile" component={MobileUserGuide} options={{ headerShown: true, title: "Guide mobile" }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
};

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f8fafc",
  },
});

export default RootNavigator;
