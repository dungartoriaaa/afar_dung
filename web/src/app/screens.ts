import { lazy } from "solid-js";

// Screens that load when first opened, shared by the phone layout (App.tsx) and
// the desktop one (screens/Desktop.tsx), so each is fetched once.
export const loadThread = () => import("../screens/Thread");
export const Thread = lazy(() => loadThread().then(m => ({ default: m.Thread })));
export const Settings = lazy(() => import("../screens/Settings").then(m => ({ default: m.Settings })));
export const NewThread = lazy(() => import("../screens/NewThread").then(m => ({ default: m.NewThread })));
export const loadDesktop = () => import("../screens/Desktop");
export const Desktop = lazy(() => loadDesktop().then(m => ({ default: m.Desktop })));
