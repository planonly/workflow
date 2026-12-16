import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import "./index.css";

// Wrapping the root means a crash anywhere shows a message with a way out,
// instead of unmounting everything and leaving a black screen.
ReactDOM.createRoot(document.getElementById("root")).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  });
}

// A tab left open keeps running the version it loaded. Check now and then
// whether a newer one has been published, and offer a reload when it has.
(function watchForUpdates() {
  const entry = () => { const s = document.querySelector('script[type="module"][src*="/assets/index-"]'); return s ? s.getAttribute("src").split("/").pop() : null; };
  const mine = entry();
  if (!mine) return; // the dev server
  let shown = false;
  const check = async () => {
    if (shown || document.visibilityState !== "visible") return;
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}index.html?v=${Date.now()}`, { cache: "no-store" });
      const html = await res.text();
      const m = html.match(/assets\/(index-[^"']+\.js)/);
      if (m && m[1] !== mine) show();
    } catch (e) { /* offline: try later */ }
  };
  const show = () => {
    shown = true;
    const bar = document.createElement("div");
    bar.setAttribute("role", "status");
    bar.setAttribute("data-testid", "update-bar");
    bar.style.cssText = "position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:70;display:flex;gap:12px;align-items:center;padding:10px 12px 10px 16px;border-radius:12px;background:#1C181D;border:1px solid #2dd4c4;color:#fff;font:600 14px system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.5)";
    bar.innerHTML = '<span>The app was updated. Reload to use the new version.</span>';
    const btn = document.createElement("button");
    btn.textContent = "Reload";
    btn.style.cssText = "background:#2dd4c4;color:#0B0A0D;border:0;border-radius:8px;padding:8px 14px;font:700 14px system-ui,sans-serif;cursor:pointer";
    btn.onclick = () => location.reload();
    bar.appendChild(btn);
    document.body.appendChild(bar);
  };
  setInterval(check, 5 * 60 * 1000);
  document.addEventListener("visibilitychange", check);
  window.addEventListener("focus", check);
})();
