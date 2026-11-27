import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import "@fontsource-variable/heebo";
import "./styles/site.css";
import { App } from "./App";
import { AuthProvider } from "./providers/auth";
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={new QueryClient()}>
    <BrowserRouter>
      <AuthProvider>
        <App />
        <Toaster position="bottom-left" dir="rtl" />
      </AuthProvider>
    </BrowserRouter>
  </QueryClientProvider>,
);
