import React, { useEffect, useRef } from "react";
import { Animated, useWindowDimensions } from "react-native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import DriverDashboardScreen from "../screens/DriverDashboardScreen";
import DriverVehicleScreen from "../screens/DriverVehicleScreen";
import DriverReportsScreen from "../screens/DriverReportsScreen";
import ProfileScreen from "../screens/ProfileScreen";
import FleetScreen from "../screens/FleetScreen";
import { useAuth } from "../context/AuthContext";

const Tab = createBottomTabNavigator();

const AnimatedTabIcon = ({ focused, onName, offName, color, size }) => {
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.spring(scale, {
      toValue: focused ? 1.16 : 1,
      useNativeDriver: true,
      speed: 20,
      bounciness: 8,
    }).start();
  }, [focused, scale]);

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Ionicons name={focused ? onName : offName} size={size || 22} color={color} />
    </Animated.View>
  );
};

const DriverTabs = () => {
  const { isSupervisor } = useAuth();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isTablet = width >= 768;
  const iconByRoute = {
    Dashboard: { on: "grid", off: "grid-outline" },
    MonVehicule: { on: "car", off: "car-outline" },
    Rapports: { on: "stats-chart", off: "stats-chart-outline" },
    Profil: { on: "person-circle", off: "person-circle-outline" },
  };

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarLabelStyle: { fontSize: isTablet ? 13 : 11, fontWeight: "700", marginBottom: isTablet ? 2 : 2 },
        tabBarItemStyle: {
          paddingVertical: isTablet ? 6 : 4,
        },
        tabBarStyle: {
          height: (isTablet ? 72 : 64) + Math.max(insets.bottom, 8),
          paddingTop: isTablet ? 6 : 4,
          paddingBottom: Math.max(insets.bottom, 8),
          position: "relative",
          borderTopColor: "#c7d2fe",
          borderTopWidth: 1,
          backgroundColor: "#ffffff",
          elevation: 12,
          shadowColor: "#1d4ed8",
          shadowOffset: { width: 0, height: -3 },
          shadowOpacity: 0.1,
          shadowRadius: 12,
        },
        tabBarActiveTintColor: "#1d4ed8",
        tabBarInactiveTintColor: "#94a3b8",
        tabBarIcon: ({ focused, color, size }) => {
          const cfg = iconByRoute[route.name] || { on: "ellipse", off: "ellipse-outline" };
          return (
            <AnimatedTabIcon
              focused={focused}
              onName={cfg.on}
              offName={cfg.off}
              size={size}
              color={color}
            />
          );
        },
      })}
    >
      {isSupervisor ? <Tab.Screen name="Dashboard" component={FleetScreen} options={{ title: "Parc" }} /> : (
        <>
          <Tab.Screen name="Dashboard" component={DriverDashboardScreen} options={{ title: "Accueil" }} />
          <Tab.Screen name="MonVehicule" component={DriverVehicleScreen} options={{ title: "Mon véhicule" }} />
          <Tab.Screen name="Rapports" component={DriverReportsScreen} />
        </>
      )}
      <Tab.Screen name="Profil" component={ProfileScreen} />
    </Tab.Navigator>
  );
};

export default DriverTabs;
