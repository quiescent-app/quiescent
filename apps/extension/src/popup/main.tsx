import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";

const colorScheme = window.matchMedia("(prefers-color-scheme: dark)");
const applyColorScheme = () => document.documentElement.classList.toggle("dark", colorScheme.matches);
applyColorScheme();
colorScheme.addEventListener("change", applyColorScheme);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);