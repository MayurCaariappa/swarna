import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { AuthProvider } from "./auth/AuthProvider";
import { ConfirmProvider } from "./components/ui/Confirm";
import { ToastProvider } from "./components/ui/Toast";
import { captureInstallPrompt } from "./lib/platform";
import "@fontsource-variable/manrope";
import "@fontsource/jersey-15";
import "./index.css";

captureInstallPrompt();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      {/* Outside AuthProvider, because signing out may need to ask first. */}
      <ConfirmProvider>
        <AuthProvider>
          <ToastProvider>
            <App />
          </ToastProvider>
        </AuthProvider>
      </ConfirmProvider>
    </BrowserRouter>
  </StrictMode>,
);
