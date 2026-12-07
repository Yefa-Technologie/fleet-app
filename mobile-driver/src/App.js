import React from "react";
import { StatusBar } from "expo-status-bar";
import { AuthProvider } from "./context/AuthContext";
import { CompanyProvider } from "./context/CompanyContext";
import { AlertsProvider } from "./context/AlertsContext";
import RootNavigator from "./navigation/RootNavigator";

const App = () => {
  return (
    <AuthProvider>
      <CompanyProvider>
        <AlertsProvider>
          <StatusBar style="dark" />
          <RootNavigator />
        </AlertsProvider>
      </CompanyProvider>
    </AuthProvider>
  );
};

export default App;
