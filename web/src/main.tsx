import "@fontsource/barlow/latin-400.css";
import "@fontsource/barlow/latin-500.css";
import "@fontsource/barlow/latin-600.css";
import "@fontsource/barlow-condensed/latin-600.css";
import "./styles.css";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { startPlatform } from "./platform.ts";
import { boot, demoWanted } from "./store.ts";
import { applyTheme } from "./theme.ts";

applyTheme();
const root = createRoot(document.getElementById("root")!);
startPlatform();
boot().then(async () => { if (demoWanted()) await (await import("./demo.ts")).openDemo(); }).then(() => root.render(<App />), () => {
  root.render(<main className="page"><h1>Pitwall cannot store data here</h1><p>Private browsing blocks the storage it needs. Open this page in a normal window.</p></main>);
});
