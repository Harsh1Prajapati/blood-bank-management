import { StrictMode, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import "@fontsource-variable/hanken-grotesk";
import "@fontsource/ibm-plex-mono/500.css";

import "./styles.css";
import { SessionProvider } from "./lib/session";
import type { Role } from "./lib/types";
import { Only, Shell } from "./parts/shell";
import { ToastProvider } from "./parts/ui";
import { Landing } from "./pages/landing";

const Login = lazy(() => import("./pages/login").then((m) => ({ default: m.Login })));
const Signup = lazy(() => import("./pages/login").then((m) => ({ default: m.Signup })));
const Dashboard = lazy(() => import("./pages/dashboard").then((m) => ({ default: m.Dashboard })));
const Requests = lazy(() => import("./pages/requests").then((m) => ({ default: m.Requests })));
const RequestPage = lazy(() => import("./pages/request").then((m) => ({ default: m.RequestPage })));
const StockPage = lazy(() => import("./pages/stock").then((m) => ({ default: m.StockPage })));
const Donations = lazy(() => import("./pages/donations").then((m) => ({ default: m.Donations })));
const Donors = lazy(() => import("./pages/donors").then((m) => ({ default: m.Donors })));
const DonorPage = lazy(() => import("./pages/donor").then((m) => ({ default: m.DonorPage })));
const MyPage = lazy(() => import("./pages/donor").then((m) => ({ default: m.MyPage })));
const Camps = lazy(() => import("./pages/camps").then((m) => ({ default: m.Camps })));
const Reports = lazy(() => import("./pages/reports").then((m) => ({ default: m.Reports })));
const HistoryPage = lazy(() => import("./pages/settings").then((m) => ({ default: m.HistoryPage })));
const SettingsPage = lazy(() => import("./pages/settings").then((m) => ({ default: m.SettingsPage })));

const TEAM: Role[] = ["admin", "staff"];

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ToastProvider>
      <SessionProvider>
        <BrowserRouter>
          <Suspense fallback={<div className="state full"><span className="loader" /></div>}>
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/login" element={<Login />} />
              <Route path="/signup" element={<Signup />} />
              <Route path="/app" element={<Shell />}>
                <Route index element={<Only roles={TEAM}><Dashboard /></Only>} />
                <Route path="requests" element={<Only roles={[...TEAM, "hospital"]}><Requests /></Only>} />
                <Route path="requests/:id" element={<Only roles={[...TEAM, "hospital"]}><RequestPage /></Only>} />
                <Route path="stock/:id?" element={<Only roles={TEAM}><StockPage /></Only>} />
                <Route path="donations" element={<Only roles={TEAM}><Donations /></Only>} />
                <Route path="donors" element={<Only roles={TEAM}><Donors /></Only>} />
                <Route path="donors/:id" element={<Only roles={TEAM}><DonorPage /></Only>} />
                <Route path="camps" element={<Only roles={[...TEAM, "donor"]}><Camps /></Only>} />
                <Route path="reports" element={<Only roles={TEAM}><Reports /></Only>} />
                <Route path="history" element={<Only roles={["admin"]}><HistoryPage /></Only>} />
                <Route path="settings" element={<Only roles={["admin"]}><SettingsPage /></Only>} />
                <Route path="me" element={<Only roles={["donor"]}><MyPage /></Only>} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </SessionProvider>
    </ToastProvider>
  </StrictMode>,
);
