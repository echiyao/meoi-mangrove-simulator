import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  ReferenceDot,
  ReferenceArea,
  Tooltip,
} from "recharts";

// ---------------------------------------------------------------
// Model
// Simplified, literature-direction-consistent placeholder
// relationships. Salinity, sediment grain size, and root density
// are fixed. Five factors are explorable.
//
// Tidal height (Th) is the only factor that varies month to month
// on the Annual Arc page.
// ---------------------------------------------------------------

const FACTORS = [
  { key: "Tv", label: "Tidal Velocity", unit: "m/s", min: 0.1, max: 2.0, step: 0.01, baseline: 1.05 },
  { key: "RS", label: "Root Structure Coefficient", unit: "", min: 0.5, max: 3.0, step: 0.01, baseline: 1.75 },
  { key: "P", label: "Root Porosity", unit: "index (P)", min: 0.2, max: 0.7, step: 0.01, baseline: 0.45 },
  { key: "R", label: "Seasonal Rainfall", unit: "mm", min: 0, max: 500, step: 5, baseline: 250 },
  { key: "Th", label: "Tidal Height", unit: "m", min: 0.3, max: 2.5, step: 0.05, baseline: 1.0 },
];

// Sediment grain size and root density are constant for this study.
const FIXED = { S: 30.0, D50: 1.025, RD: 275 };

// Illustrative monthly tidal-height presets.
// Replace with real PAGASA/NAMRIA monthly averages when available.
const MONTHS = [
  { key: "Jan", Th: 0.75 },
  { key: "Feb", Th: 0.85 },
  { key: "Mar", Th: 1.05 },
  { key: "Apr", Th: 1.35 },
  { key: "May", Th: 1.55 },
  { key: "Jun", Th: 1.4 },
  { key: "Jul", Th: 1.15 },
  { key: "Aug", Th: 0.95 },
  { key: "Sep", Th: 1.05 },
  { key: "Oct", Th: 1.3 },
  { key: "Nov", Th: 1.5 },
  { key: "Dec", Th: 1.0 },
];

function computeSR({ Tv, RS, P }) {
  const sr =
    0.9 * (P / 0.7) +
    0.8 * (FIXED.RD / 500) +
    0.9 * (RS / 3.0) -
    0.5 * (Tv / 2.0) -
    0.2 * (FIXED.D50 / 2.0) -
    0.05 * (FIXED.S / 40);
  return Math.max(sr, 0.05);
}

function computeEPI({ Tv, Th, R, SR }) {
  return (Th + Tv + R / 100) / SR;
}

function baselineState() {
  const state = {};
  FACTORS.forEach((factor) => {
    state[factor.key] = factor.baseline;
  });
  return state;
}

function fmt(n, d = 2) {
  if (!isFinite(n)) return "∞";
  return Number(n).toFixed(d);
}

function seededRand(seed) {
  const s = Math.sin(seed * 999.7) * 43758.5453;
  return s - Math.floor(s);
}

function hexToRgba(hex, alpha) {
  const h = hex.replace("#", "");
  const r = parseInt(h.substring(0, 2), 16);
  const g = parseInt(h.substring(2, 4), 16);
  const b = parseInt(h.substring(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

// ---------------------------------------------------------------
// Indicative MEOI risk bands
//
// NOTE:
// These are visual/interpretive bands for the simulator.
// They are NOT validated field thresholds or regulatory standards.
// ---------------------------------------------------------------

const RISK_BANDS = [
  { max: 2, label: "Low Erosion Risk", color: "#2f9e6a" },
  { max: 4, label: "Moderate Erosion Risk", color: "#c99a34" },
  { max: 7, label: "High Erosion Risk", color: "#d9822f" },
  { max: 12, label: "Very High Erosion Risk", color: "#d9642f" },
  { max: Infinity, label: "Severe Erosion Risk", color: "#c94f3f" },
];

function classifyEPI(epi) {
  for (const band of RISK_BANDS) {
    if (epi <= band.max) return band;
  }
  return RISK_BANDS[RISK_BANDS.length - 1];
}

// ---------------------------------------------------------------
// Design tokens — inspired by mangrove-monitoring dashboards
// (teal gradient hero with a wave motif, white widget-style cards,
// pill tabs, rounded geometric sans throughout).
// ---------------------------------------------------------------
const FONT =
  "'Plus Jakarta Sans', 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

const TEAL_DEEP = "#0a5048";
const TEAL_DARK = "#0b6d62";
const TEAL = "#0f8a7e";
const TEAL_LIGHT = "#22b8a6";
const MINT_BG = "#f2f9f7";
const CARD_BG = "#ffffff";
const CARD_BORDER = "rgba(15,138,126,0.14)";
const TEXT_DARK = "#0f2e29";
const TEXT_MUTED = "#4f6f68";
const TEXT_FAINT = "#8aa39c";
const DANGER = "#c94f3f";

const APP_NAME = "MEOI";
const APP_TAGLINE = "Coastal Sediment Erosion Simulator";
const PAGE_TITLE = "MEOI — Coastal Sediment Erosion Simulator";

const PAGE_META = {
  home: { label: "Home", icon: "home", step: null },
  input: { label: "Input Values", icon: "sliders", step: 1 },
  shoreline: { label: "Live Shoreline", icon: "waves", step: 2 },
  annual: { label: "Annual Arc", icon: "chart", step: 3 },
  sites: { label: "Saved Sites", icon: "sites", step: null },
};

// ---------------------------------------------------------------
// Persistent storage helpers (window.storage) — every call is
// wrapped so a storage hiccup never crashes the UI. All data here
// is personal (shared=false): it stays with this browser/session,
// it is not a multi-device account system.
// ---------------------------------------------------------------
async function storageGet(key) {
  try {
    const res = await window.storage.get(key, false);
    return res ? res.value : null;
  } catch {
    return null;
  }
}
async function storageSet(key, value) {
  try {
    const res = await window.storage.set(key, value, false);
    return !!res;
  } catch {
    return false;
  }
}
async function storageDelete(key) {
  try {
    await window.storage.delete(key, false);
    return true;
  } catch {
    return false;
  }
}

async function loadProfile() {
  const raw = await storageGet("profile");
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
async function saveProfile(profile) {
  return storageSet("profile", JSON.stringify(profile));
}

async function loadSitesIndex() {
  const raw = await storageGet("sites:index");
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
async function loadSiteRecord(id) {
  const raw = await storageGet(`sites:${id}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
async function saveSiteRecord(record) {
  const ok = await storageSet(`sites:${record.id}`, JSON.stringify(record));
  if (!ok) return false;
  const index = await loadSitesIndex();
  if (!index.includes(record.id)) {
    index.unshift(record.id);
    await storageSet("sites:index", JSON.stringify(index));
  }
  return true;
}
async function deleteSiteRecord(id) {
  await storageDelete(`sites:${id}`);
  const index = await loadSitesIndex();
  await storageSet("sites:index", JSON.stringify(index.filter((x) => x !== id)));
  return true;
}

function NavIcon({ kind, size = 22, dark = false }) {
  const stroke = dark ? TEAL_DARK : "#ffffff";
  const common = { fill: "none", stroke, strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round" };
  if (kind === "home") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" {...common}>
        <path d="M12 4c-1 3.6-1.2 3.8-4.6 5.4C10.8 10.7 11.8 11.8 12 15c0.2-3.2 1.2-4.3 4.6-5.6C13.2 7.8 13 7.6 12 4z" />
      </svg>
    );
  }
  if (kind === "sliders") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" {...common}>
        <line x1="4" y1="6" x2="20" y2="6" />
        <circle cx="9" cy="6" r="2.2" fill={stroke} stroke="none" />
        <line x1="4" y1="12" x2="20" y2="12" />
        <circle cx="15" cy="12" r="2.2" fill={stroke} stroke="none" />
        <line x1="4" y1="18" x2="20" y2="18" />
        <circle cx="11" cy="18" r="2.2" fill={stroke} stroke="none" />
      </svg>
    );
  }
  if (kind === "waves") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" {...common}>
        <path d="M3 9c1.5-2 3.5-2 5 0s3.5 2 5 0 3.5-2 5 0" />
        <path d="M3 15c1.5-2 3.5-2 5 0s3.5 2 5 0 3.5-2 5 0" />
      </svg>
    );
  }
  if (kind === "sites") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" {...common}>
        <path d="M6 4h12v16l-6-4-6 4V4z" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...common}>
      <path d="M4 20V10" />
      <path d="M11 20V4" />
      <path d="M18 20v-7" />
    </svg>
  );
}

function AppMark({ size = 26, dark = false }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <rect width="32" height="32" rx="9" fill={dark ? TEAL_DEEP : "rgba(255,255,255,0.16)"} />
      <path
        d="M16 7c-1.1 4.2-1.3 4.4-5.3 6.3C14.7 14.6 15.9 15.8 16 20c1.1-4.2 1.3-4.4 5.3-6.3C17.3 12.4 16.1 11.2 16 7z"
        fill="#ffffff"
      />
    </svg>
  );
}

function FAVICON_DATA_URI() {
  const svg =
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'>" +
    "<rect width='32' height='32' rx='9' fill='%230a5048'/>" +
    "<path d='M16 7c-1.1 4.2-1.3 4.4-5.3 6.3C14.7 14.6 15.9 15.8 16 20c1.1-4.2 1.3-4.4 5.3-6.3C17.3 12.4 16.1 11.2 16 7z' fill='%23ffffff'/>" +
    "</svg>";
  return `data:image/svg+xml,${svg}`;
}

// ---------------------------------------------------------------
// Document head: title, favicon, and webfont.
// ---------------------------------------------------------------
function useDocumentChrome() {
  useEffect(() => {
    const prevTitle = document.title;
    document.title = PAGE_TITLE;

    let iconLink = document.querySelector("link[rel~='icon']");
    const createdIcon = !iconLink;
    if (!iconLink) {
      iconLink = document.createElement("link");
      iconLink.rel = "icon";
      document.head.appendChild(iconLink);
    }
    const prevHref = iconLink.href;
    iconLink.href = FAVICON_DATA_URI();

    let fontLink = document.getElementById("meoi-fonts");
    const createdFont = !fontLink;
    if (!fontLink) {
      const preconnect1 = document.createElement("link");
      preconnect1.rel = "preconnect";
      preconnect1.href = "https://fonts.googleapis.com";
      document.head.appendChild(preconnect1);

      const preconnect2 = document.createElement("link");
      preconnect2.rel = "preconnect";
      preconnect2.href = "https://fonts.gstatic.com";
      preconnect2.crossOrigin = "anonymous";
      document.head.appendChild(preconnect2);

      fontLink = document.createElement("link");
      fontLink.id = "meoi-fonts";
      fontLink.rel = "stylesheet";
      fontLink.href =
        "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap";
      document.head.appendChild(fontLink);
    }

    return () => {
      document.title = prevTitle;
      if (createdIcon) iconLink.remove();
      else iconLink.href = prevHref;
      if (createdFont) fontLink.remove();
    };
  }, []);
}

// ---------------------------------------------------------------
// Loading screen
// ---------------------------------------------------------------
function LoadingScreen() {
  return (
    <div
      style={{
        minHeight: "100vh",
        background: `linear-gradient(135deg, ${TEAL_DEEP} 0%, ${TEAL} 55%, ${TEAL_LIGHT} 100%)`,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        color: "#ffffff",
        fontFamily: FONT,
      }}
    >
      <style>{`
        @keyframes meoiPulse { 0%, 100% { transform: scale(1); opacity: 1; } 50% { transform: scale(1.1); opacity: 0.8; } }
        @keyframes meoiDot { 0%, 80%, 100% { opacity: 0.3; transform: translateY(0); } 40% { opacity: 1; transform: translateY(-3px); } }
        @keyframes meoiFade { from { opacity: 0; } to { opacity: 1; } }
      `}</style>
      <div
        style={{
          width: 68, height: 68, borderRadius: 20, background: "rgba(255,255,255,0.14)",
          border: "1px solid rgba(255,255,255,0.35)", display: "flex", alignItems: "center", justifyContent: "center",
          animation: "meoiPulse 1.6s ease-in-out infinite",
        }}
      >
        <AppMark size={38} />
      </div>
      <div style={{ fontWeight: 800, fontSize: 24, letterSpacing: "0.02em", marginTop: 18, animation: "meoiFade 0.6s ease" }}>{APP_NAME}</div>
      <div style={{ fontSize: 12.5, color: "rgba(255,255,255,0.85)", letterSpacing: "0.12em", textTransform: "uppercase", marginTop: 4, fontWeight: 500 }}>
        {APP_TAGLINE}
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: 22 }}>
        {[0, 1, 2].map((i) => (
          <span key={i} style={{ width: 6, height: 6, borderRadius: "50%", background: "#ffffff", animation: `meoiDot 1.3s ease-in-out ${i * 0.18}s infinite`, display: "inline-block" }} />
        ))}
      </div>
    </div>
  );
}

function pillButtonStyle({ filled = false, danger = false } = {}) {
  return {
    background: filled ? (danger ? DANGER : TEAL) : CARD_BG,
    color: filled ? "#ffffff" : danger ? DANGER : TEAL_DARK,
    border: filled ? "none" : `1px solid ${danger ? "rgba(201,79,63,0.35)" : CARD_BORDER}`,
    borderRadius: 999,
    padding: "8px 16px",
    fontSize: 12.5,
    fontFamily: FONT,
    fontWeight: 700,
    cursor: "pointer",
  };
}

// ---------------------------------------------------------------
// Hero — teal gradient band with a wave motif and an icon+label
// row for page navigation, plus a floating pill bar beneath it.
// ---------------------------------------------------------------
function Hero({ page, setPage, onReset, profile, profileLoading, onOpenProfileForm, onSignOut }) {
  return (
    <div>
      {/* slim top bar */}
      <div style={{ background: TEAL_DEEP, padding: "12px 20px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <button
          onClick={() => setPage("home")}
          style={{ background: "transparent", border: "none", padding: 0, cursor: "pointer", display: "flex", alignItems: "center", gap: 10 }}
        >
          <AppMark size={24} />
          <span style={{ color: "#ffffff", fontWeight: 700, fontSize: 14.5, letterSpacing: "0.01em" }}>{APP_NAME}</span>
        </button>
        <span style={{ color: "rgba(255,255,255,0.7)", fontSize: 12.5, fontWeight: 500 }}>{APP_TAGLINE}</span>

        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8 }}>
          <button
            onClick={() => setPage("sites")}
            style={{
              background: page === "sites" ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.1)",
              border: "1px solid rgba(255,255,255,0.28)", borderRadius: 999, padding: "7px 14px",
              color: "#ffffff", fontSize: 12, fontFamily: FONT, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: 6,
            }}
          >
            <NavIcon kind="sites" size={14} /> Saved Sites
          </button>

          {!profileLoading && (
            profile ? (
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ color: "#ffffff", fontSize: 12.5, fontWeight: 700, background: "rgba(255,255,255,0.14)", borderRadius: 999, padding: "6px 12px" }}>
                  👤 {profile.name}
                </span>
                <button
                  onClick={onSignOut}
                  style={{ background: "transparent", border: "1px solid rgba(255,255,255,0.3)", borderRadius: 999, padding: "6px 12px", color: "rgba(255,255,255,0.85)", fontSize: 11.5, fontFamily: FONT, fontWeight: 600, cursor: "pointer" }}
                >
                  Sign out
                </button>
              </div>
            ) : (
              <button
                onClick={onOpenProfileForm}
                style={{ background: "#ffffff", border: "none", borderRadius: 999, padding: "7px 16px", color: TEAL_DARK, fontSize: 12, fontFamily: FONT, fontWeight: 800, cursor: "pointer" }}
              >
                Sign in
              </button>
            )
          )}
        </div>
      </div>

      {/* hero band */}
      <div style={{ position: "relative", background: `linear-gradient(135deg, ${TEAL_DARK} 0%, ${TEAL} 60%, ${TEAL_LIGHT} 100%)`, overflow: "hidden", padding: "34px 20px 26px" }}>
        <svg style={{ position: "absolute", left: 0, right: 0, bottom: -2, width: "100%", height: 90, opacity: 0.35 }} viewBox="0 0 1000 140" preserveAspectRatio="none">
          <path d="M0,90 C150,30 350,140 500,80 C650,20 850,120 1000,60 L1000,140 L0,140 Z" fill="#ffffff" />
        </svg>
        <svg style={{ position: "absolute", left: 0, right: 0, bottom: -2, width: "100%", height: 60, opacity: 0.22 }} viewBox="0 0 1000 100" preserveAspectRatio="none">
          <path d="M0,60 C200,10 400,90 600,40 C800,0 900,80 1000,30 L1000,100 L0,100 Z" fill="#ffffff" />
        </svg>

        <div style={{ maxWidth: 900, margin: "0 auto", position: "relative" }}>
          <h1 style={{ color: "#ffffff", fontWeight: 800, fontSize: "clamp(30px, 5vw, 46px)", margin: 0, letterSpacing: "-0.01em", lineHeight: 1.08 }}>
            {PAGE_META[page].label}
          </h1>
          <p style={{ color: "rgba(255,255,255,0.88)", fontSize: 14.5, margin: "8px 0 26px", maxWidth: 520, fontWeight: 500 }}>
            {page === "home" && "A quick model of how mangrove roots, tides, and rainfall shape coastal erosion risk."}
            {page === "input" && "Set the five factors below, then move on to see the shoreline respond."}
            {page === "shoreline" && "The model's live readout — MEOI, sediment retention, and the tidal height driving this scene."}
            {page === "annual" && "How erosion risk shifts month to month, laid out for intervention planning."}
            {page === "sites" && "Scenarios you've saved, ready to revisit or reload."}
          </p>

          <div style={{ display: "flex", gap: 22, flexWrap: "wrap" }}>
            {["home", "input", "shoreline", "annual"].map((p) => (
              <button
                key={p}
                onClick={() => setPage(p)}
                style={{ background: "transparent", border: "none", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", gap: 6, opacity: page === p ? 1 : 0.62, padding: 0 }}
              >
                <NavIcon kind={PAGE_META[p].icon} />
                <span style={{ color: "#ffffff", fontSize: 12.5, fontWeight: 600 }}>{PAGE_META[p].label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* floating pill bar overlapping the hero edge */}
      <div style={{ maxWidth: 900, margin: "-22px auto 0", padding: "0 20px", position: "relative", display: "flex", gap: 10 }}>
        <div style={{ background: CARD_BG, borderRadius: 999, padding: "10px 18px", boxShadow: "0 10px 30px rgba(10,80,72,0.16)", fontSize: 12.5, fontWeight: 600, color: TEAL_DARK, flex: 1 }}>
          {PAGE_META[page].step ? `Step ${PAGE_META[page].step} of 3 · ${PAGE_META[page].label}` : PAGE_META[page].label}
        </div>
        <button
          onClick={onReset}
          style={{
            background: CARD_BG, border: "none", borderRadius: 999, padding: "10px 18px", boxShadow: "0 10px 30px rgba(10,80,72,0.16)",
            fontSize: 12.5, fontWeight: 700, color: TEAL, cursor: "pointer", fontFamily: FONT, whiteSpace: "nowrap",
          }}
        >
          ↺ Reset to baseline
        </button>
      </div>
    </div>
  );
}

function Card({ label, right, children, style }) {
  return (
    <div style={{ background: CARD_BG, border: `1px solid ${CARD_BORDER}`, borderRadius: 18, padding: 22, boxShadow: "0 12px 34px rgba(10,80,72,0.08)", ...style }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, gap: 10, flexWrap: "wrap" }}>
        <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: TEAL_DARK }}>{label}</div>
        {right}
      </div>
      {children}
    </div>
  );
}

function ToggleSwitch({ on, onClick }) {
  return (
    <button
      onClick={onClick}
      style={{
        width: 42, height: 24, borderRadius: 999, border: "none", cursor: "pointer", padding: 3,
        background: on ? TEAL : "#d7ece7", display: "flex", justifyContent: on ? "flex-end" : "flex-start", transition: "background 0.2s ease",
      }}
      aria-label="Toggle wave animation"
    >
      <span style={{ width: 18, height: 18, borderRadius: "50%", background: "#ffffff", boxShadow: "0 1px 3px rgba(0,0,0,0.25)", display: "block" }} />
    </button>
  );
}

// ---------------------------------------------------------------
// Rhizophora mangrove tree
// ---------------------------------------------------------------
function MangroveTree({ x, baseY, scale = 1, health = 0.7, rootSpread = 0.6, seed = 0 }) {
  const trunkTopY = baseY - 58 * scale;
  const canopyColor = `hsl(${150 + health * 8}, ${35 + health * 25}%, ${26 + health * 12}%)`;
  const canopyColor2 = `hsl(${153 + health * 6}, ${32 + health * 22}%, ${33 + health * 12}%)`;

  const nRoots = 3 + Math.round(rootSpread * 4);
  const roots = [];
  for (let i = 0; i < nRoots; i++) {
    const spread = (i - (nRoots - 1) / 2) * (11 + rootSpread * 6);
    const footX = x + spread;
    const midX = x + spread * 0.45;
    const wob = Math.sin(seed + i * 1.7) * 3;
    roots.push(
      <path key={i} d={`M ${x} ${trunkTopY + 10} Q ${midX + wob} ${baseY - 16} ${footX} ${baseY + 9}`} stroke="#5a4531" strokeWidth={2.4 * scale} fill="none" opacity={0.88} />
    );
  }

  return (
    <g>
      {roots}
      <line x1={x} y1={trunkTopY} x2={x} y2={trunkTopY + 12} stroke="#5a4531" strokeWidth={3.6 * scale} />
      <ellipse cx={x - 14 * scale} cy={trunkTopY - 10 * scale} rx={16 * scale} ry={12 * scale} fill={canopyColor2} />
      <ellipse cx={x + 14 * scale} cy={trunkTopY - 8 * scale} rx={16 * scale} ry={12 * scale} fill={canopyColor2} />
      <ellipse cx={x} cy={trunkTopY - 20 * scale} rx={20 * scale} ry={15 * scale} fill={canopyColor} />
    </g>
  );
}

function wavePath(phase, amp, chop, yBase, width = 400, segs = 40) {
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const x = (i / segs) * width;
    const y = yBase + Math.sin(i * 0.55 + phase) * amp + Math.sin(i * 1.3 + phase * 1.7) * chop;
    pts.push(`${x},${y}`);
  }
  return `M0,300 L${pts.join(" L")} L${width},300 Z`;
}

// ---------------------------------------------------------------
// Input row
// ---------------------------------------------------------------
function InputRow({ factor, value, onChange }) {
  return (
    <div style={{ padding: "14px 0", borderBottom: `1px solid ${CARD_BORDER}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
        <div style={{ fontSize: 15.5, fontWeight: 700, color: TEXT_DARK }}>
          {factor.label} <span style={{ color: TEXT_FAINT, fontSize: 12, fontWeight: 600 }}>({factor.key})</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <input
            type="number"
            min={factor.min}
            max={factor.max}
            step={factor.step}
            value={value}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (!isNaN(v)) onChange(Math.min(factor.max, Math.max(factor.min, v)));
            }}
            style={{
              width: 78, background: MINT_BG, color: TEAL_DARK, border: `1px solid ${CARD_BORDER}`,
              borderRadius: 8, padding: "6px 8px", fontSize: 14, fontFamily: FONT, fontWeight: 700, textAlign: "right",
            }}
          />
          <span style={{ fontSize: 12, color: TEXT_MUTED, minWidth: 60, fontWeight: 500 }}>{factor.unit}</span>
        </div>
      </div>
      <input
        type="range"
        min={factor.min}
        max={factor.max}
        step={factor.step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ width: "100%", accentColor: TEAL }}
      />
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10.5, color: TEXT_FAINT, marginTop: 2, fontWeight: 500 }}>
        <span>{factor.min}</span>
        <span>{factor.max}</span>
      </div>
    </div>
  );
}

function BackButton({ onClick, label }) {
  return (
    <button
      onClick={onClick}
      style={{
        background: CARD_BG, color: TEAL_DARK, border: `1px solid ${CARD_BORDER}`, borderRadius: 999,
        padding: "8px 16px", fontSize: 12.5, fontFamily: FONT, fontWeight: 700, cursor: "pointer", marginBottom: 16,
        boxShadow: "0 4px 14px rgba(10,80,72,0.08)",
      }}
    >
      ← {label}
    </button>
  );
}

function HomeFooter({ onClick }) {
  return (
    <div style={{ textAlign: "center", marginTop: 18 }}>
      <button
        onClick={onClick}
        style={{
          background: "transparent", border: "none", color: TEAL_DARK, fontSize: 12.5, fontFamily: FONT, fontWeight: 700,
          cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 4px",
        }}
      >
        <NavIcon kind="home" dark size={15} /> Back to Home
      </button>
    </div>
  );
}

// Timeline-style month picker with a play/pause control, echoing a
// year-slider seen on habitat-monitoring dashboards.
function MonthTimeline({ selectedMonth, onSelect, playing, onTogglePlay }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 18 }}>
      <button
        onClick={onTogglePlay}
        style={{
          width: 34, height: 34, minWidth: 34, borderRadius: "50%", border: `1.5px solid ${TEAL}`, background: playing ? TEAL : CARD_BG,
          color: playing ? "#ffffff" : TEAL, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13,
        }}
        aria-label={playing ? "Pause" : "Play"}
      >
        {playing ? "❚❚" : "▶"}
      </button>
      <div style={{ flex: 1, position: "relative", paddingTop: 4 }}>
        <div style={{ position: "absolute", top: 9, left: 4, right: 4, height: 2, background: "#d7ece7", borderRadius: 2 }} />
        <div style={{ display: "flex", justifyContent: "space-between", position: "relative" }}>
          {MONTHS.map((m) => {
            const sel = selectedMonth === m.key;
            return (
              <button
                key={m.key}
                onClick={() => onSelect(m)}
                style={{ background: "transparent", border: "none", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", gap: 6, padding: 0 }}
              >
                <span style={{ width: sel ? 12 : 7, height: sel ? 12 : 7, borderRadius: "50%", background: sel ? TEAL : "#c3ded8", border: sel ? `2px solid ${TEAL_DARK}` : "none" }} />
                <span style={{ fontSize: 10.5, color: sel ? TEAL_DARK : TEXT_FAINT, fontWeight: sel ? 800 : 500 }}>{m.key}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// Small inline form used both for the profile name and for saving a
// scenario — kept as one component so the two flows feel consistent.
function InlineForm({ children, onCancel, onSubmit, submitLabel, submitDisabled, busy }) {
  return (
    <div style={{ border: `1px dashed ${CARD_BORDER}`, borderRadius: 14, padding: 16, background: MINT_BG }}>
      {children}
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <button onClick={onSubmit} disabled={submitDisabled || busy} style={{ ...pillButtonStyle({ filled: true }), opacity: submitDisabled || busy ? 0.55 : 1 }}>
          {busy ? "Saving…" : submitLabel}
        </button>
        <button onClick={onCancel} style={pillButtonStyle()}>Cancel</button>
      </div>
    </div>
  );
}

function textInputStyle() {
  return {
    width: "100%", boxSizing: "border-box", background: "#ffffff", border: `1px solid ${CARD_BORDER}`,
    borderRadius: 10, padding: "10px 12px", fontSize: 14, fontFamily: FONT, fontWeight: 600, color: TEXT_DARK, marginBottom: 8,
  };
}

// ---------------------------------------------------------------
// Main application
// ---------------------------------------------------------------
export default function MangroveCoastalSim() {
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState("home");
  const [values, setValues] = useState(baselineState());
  const [selectedMonth, setSelectedMonth] = useState(null);
  const [phase, setPhase] = useState(0);
  const [animate, setAnimate] = useState(true);
  const [monthPlaying, setMonthPlaying] = useState(false);
  const phaseRef = useRef(0);

  // Profile ("account") — a display name persisted in browser storage.
  // Not a password-protected, multi-device login.
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [showProfileForm, setShowProfileForm] = useState(false);
  const [profileNameDraft, setProfileNameDraft] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);

  // Saved Sites — named scenarios (all five inputs + a note) that
  // persist across visits.
  const [sites, setSites] = useState([]);
  const [sitesLoading, setSitesLoading] = useState(true);
  const [sitesError, setSitesError] = useState(null);
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [saveNameDraft, setSaveNameDraft] = useState("");
  const [saveNotesDraft, setSaveNotesDraft] = useState("");
  const [saving, setSaving] = useState(false);

  useDocumentChrome();

  useEffect(() => {
    const t = setTimeout(() => setLoading(false), 1100);
    return () => clearTimeout(t);
  }, []);

  // Every page switch — Next/Back buttons, hero nav, or loading a
  // saved site — should land at the top of the page, not wherever
  // the previous page happened to be scrolled to.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [page]);

  useEffect(() => {
    (async () => {
      const p = await loadProfile();
      setProfile(p);
      setProfileLoading(false);
    })();
  }, []);

  async function refreshSites() {
    setSitesLoading(true);
    setSitesError(null);
    try {
      const index = await loadSitesIndex();
      const records = await Promise.all(index.map((id) => loadSiteRecord(id)));
      setSites(records.filter(Boolean));
    } catch {
      setSitesError("Couldn't load saved sites right now.");
    } finally {
      setSitesLoading(false);
    }
  }
  useEffect(() => {
    refreshSites();
  }, []);

  const SR = useMemo(() => computeSR(values), [values]);
  const EPI = useMemo(() => computeEPI({ Tv: values.Tv, Th: values.Th, R: values.R, SR }), [values, SR]);
  const risk = classifyEPI(EPI);

  const erosion = Math.min(Math.max((EPI - 2) / 8, 0), 1);
  const health = 1 - erosion;
  const shoreY = 186 + erosion * 60;
  const rootCount = Math.max(3, Math.round(3 + health * 7));

  useEffect(() => {
    if (page !== "shoreline" || !animate) return undefined;
    let raf;
    const speed = 0.015 + (values.Tv / 2.0) * 0.05;
    const tick = () => {
      phaseRef.current += speed;
      setPhase(phaseRef.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [values.Tv, page, animate]);

  useEffect(() => {
    if (!monthPlaying) return undefined;
    const id = setInterval(() => {
      setSelectedMonth((prev) => {
        const idx = prev ? MONTHS.findIndex((m) => m.key === prev) : -1;
        const next = MONTHS[(idx + 1) % MONTHS.length];
        setValues((v) => ({ ...v, Th: next.Th }));
        return next.key;
      });
    }, 900);
    return () => clearInterval(id);
  }, [monthPlaying]);

  const waveAmp = 2 + (values.Th / 2.5) * 9;
  const waveChop = 0.8 + (values.Tv / 2.0) * 3;
  const backWave = wavePath(phase * 0.7, waveAmp * 0.8, waveChop * 0.5, 172);
  const frontWave = wavePath(phase * 1.2, waveAmp, waveChop, 186);

  const rainCount = Math.round((values.R / 500) * 34);
  const rainSpeed = 0.6 + (values.R / 500) * 2.4;
  const rainDrops = useMemo(() => {
    const arr = [];
    for (let i = 0; i < rainCount; i++) {
      arr.push({ x: 15 + seededRand(i * 3.3) * 370, offset: seededRand(i * 5.1) * 220, len: 10 + seededRand(i * 2.2) * 8 });
    }
    return arr;
  }, [rainCount]);

  function setFactor(key, value) {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (key === "Th") setSelectedMonth(null);
  }

  function selectMonth(month) {
    setMonthPlaying(false);
    setValues((prev) => ({ ...prev, Th: month.Th }));
    setSelectedMonth(month.key);
  }

  function resetToBaseline() {
    setValues(baselineState());
    setSelectedMonth(null);
    setMonthPlaying(false);
  }

  const treeXs = useMemo(() => {
    const arr = [];
    for (let i = 0; i < rootCount; i++) arr.push(30 + i * (340 / Math.max(rootCount - 1, 1)));
    return arr;
  }, [rootCount]);

  const monthlyResults = useMemo(() => {
    return MONTHS.map((month) => {
      const vals = { ...values, Th: month.Th };
      const sr = computeSR(vals);
      const epi = computeEPI({ Tv: vals.Tv, Th: vals.Th, R: vals.R, SR: sr });
      return { ...month, SR: Number(sr.toFixed(3)), EPI: Number(Math.min(epi, 15).toFixed(3)), EPIraw: epi, risk: classifyEPI(epi) };
    });
  }, [values]);

  const annualSummary = useMemo(() => {
    const worst = monthlyResults.reduce((a, b) => (b.EPIraw > a.EPIraw ? b : a));
    const best = monthlyResults.reduce((a, b) => (b.EPIraw < a.EPIraw ? b : a));
    const avg = monthlyResults.reduce((sum, month) => sum + month.EPIraw, 0) / monthlyResults.length;
    const atOrAboveHigh = monthlyResults.filter((month) => month.EPIraw > 4).length;
    return { worst, best, avg, atOrAboveHigh };
  }, [monthlyResults]);

  // ---- Profile handlers ----
  function openProfileForm() {
    setProfileNameDraft(profile?.name || "");
    setShowProfileForm(true);
  }
  async function handleSaveProfile() {
    const name = profileNameDraft.trim();
    if (!name) return;
    setProfileSaving(true);
    const ok = await saveProfile({ name });
    setProfileSaving(false);
    if (ok) {
      setProfile({ name });
      setShowProfileForm(false);
    }
  }
  async function handleSignOut() {
    setProfile(null);
    await storageDelete("profile");
  }

  // ---- Saved Sites handlers ----
  async function handleSaveSite() {
    const name = saveNameDraft.trim();
    if (!name) return;
    setSaving(true);
    const record = {
      id: `${Date.now()}-${Math.round(Math.random() * 1000)}`,
      name,
      notes: saveNotesDraft.trim(),
      values,
      epi: Number(EPI.toFixed(2)),
      riskLabel: risk.label,
      savedAt: new Date().toISOString(),
      savedBy: profile?.name || null,
    };
    const ok = await saveSiteRecord(record);
    setSaving(false);
    if (ok) {
      setShowSaveForm(false);
      setSaveNameDraft("");
      setSaveNotesDraft("");
      refreshSites();
    }
  }
  function handleLoadSite(site) {
    setValues(site.values);
    setSelectedMonth(null);
    setPage("shoreline");
  }
  async function handleDeleteSite(id) {
    await deleteSiteRecord(id);
    refreshSites();
  }

  function exportCSV() {
    const header = "Month,Tidal Height (m),MEOI,Sediment Retention,Risk Level\n";
    const rows = monthlyResults
      .map((m) => `${m.key},${fmt(m.Th, 2)},${fmt(m.EPIraw, 2)},${fmt(m.SR, 2)},"${m.risk.label}"`)
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "meoi-annual-arc.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const pageWidth = "min(900px, 100%)";

  if (loading) return <LoadingScreen />;

  return (
    <div style={{ minHeight: "100vh", background: MINT_BG, color: TEXT_DARK, fontFamily: FONT }}>
      <Hero
        page={page}
        setPage={setPage}
        onReset={resetToBaseline}
        profile={profile}
        profileLoading={profileLoading}
        onOpenProfileForm={openProfileForm}
        onSignOut={handleSignOut}
      />

      <div style={{ maxWidth: pageWidth, margin: "0 auto", padding: "22px 20px 60px" }}>
        {showProfileForm && (
          <div style={{ marginBottom: 20 }}>
            <InlineForm
              onCancel={() => setShowProfileForm(false)}
              onSubmit={handleSaveProfile}
              submitLabel={profile ? "Update name" : "Sign in"}
              submitDisabled={!profileNameDraft.trim()}
              busy={profileSaving}
            >
              <div style={{ fontSize: 13, fontWeight: 700, color: TEAL_DARK, marginBottom: 8 }}>
                {profile ? "Update your display name" : "What should we call you?"}
              </div>
              <input
                autoFocus
                placeholder="e.g. Maria"
                value={profileNameDraft}
                onChange={(e) => setProfileNameDraft(e.target.value)}
                style={textInputStyle()}
              />
              <div style={{ fontSize: 11.5, color: TEXT_MUTED, fontWeight: 500 }}>
                This just labels scenarios you save on this device/browser — it isn't a password-protected account.
              </div>
            </InlineForm>
          </div>
        )}

        {/* ============ PAGE 0: HOME ============ */}
        {page === "home" && (
          <>
            <div style={{ background: CARD_BG, border: `1px solid ${CARD_BORDER}`, borderRadius: 18, boxShadow: "0 12px 34px rgba(10,80,72,0.08)", overflow: "hidden" }}>
              <div style={{ background: `linear-gradient(180deg, #dff2ee 0%, ${MINT_BG} 100%)` }}>
                <svg viewBox="0 0 400 200" style={{ width: "100%", height: 220, display: "block" }}>
                  <defs>
                    <linearGradient id="homeMud" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#8a7250" />
                      <stop offset="100%" stopColor="#5c4a34" />
                    </linearGradient>
                  </defs>
                  <path d={wavePath(1.4, 6, 2, 118, 400, 30)} fill={TEAL} opacity={0.5} />
                  <path d={wavePath(2.1, 8, 2.6, 128, 400, 30)} fill={TEAL_DARK} opacity={0.8} />
                  <path d="M0,200 L0,150 Q200,138 400,150 L400,200 Z" fill="url(#homeMud)" />
                  {[40, 100, 160, 220, 280, 340].map((x, i) => (
                    <MangroveTree key={i} x={x} baseY={150} scale={1.1 + (i % 3) * 0.16} health={0.85} rootSpread={0.7} seed={i * 2.4} />
                  ))}
                </svg>
              </div>
              <div style={{ padding: 26 }}>
                <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: TEAL_DARK, marginBottom: 10 }}>
                  Welcome
                </div>
                <h2 style={{ margin: "0 0 10px", fontSize: 24, fontWeight: 800, color: TEXT_DARK, lineHeight: 1.25 }}>
                  Explore how mangroves hold the shoreline together
                </h2>
                <p style={{ margin: "0 0 22px", fontSize: 14, color: TEXT_MUTED, lineHeight: 1.65, fontWeight: 500, maxWidth: 560 }}>
                  Adjust tidal velocity, root structure, rainfall and more to see how sediment retention and erosion risk respond — then watch a live illustrated shoreline react, and trace the risk across a full year.
                </p>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button
                    onClick={() => setPage("input")}
                    style={{
                      background: `linear-gradient(135deg, ${TEAL}, ${TEAL_DARK})`, color: "#ffffff", border: "none", borderRadius: 999,
                      padding: "13px 26px", fontSize: 14.5, fontFamily: FONT, fontWeight: 700, letterSpacing: "0.02em", cursor: "pointer",
                      boxShadow: "0 12px 28px rgba(15,138,126,0.32)",
                    }}
                  >
                    Get Started ▸
                  </button>
                  {sites.length > 0 && (
                    <button onClick={() => setPage("sites")} style={pillButtonStyle()}>
                      View Saved Sites ({sites.length})
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14, marginTop: 16 }}>
              {[
                { p: "input", title: "Input Values", desc: "Set the five explorable factors behind the model." },
                { p: "shoreline", title: "Live Shoreline", desc: "Watch an illustrated coast respond to your inputs." },
                { p: "annual", title: "Annual Arc", desc: "See erosion risk trace across all twelve months." },
              ].map((f) => (
                <button
                  key={f.p}
                  onClick={() => setPage(f.p)}
                  style={{
                    textAlign: "left", background: CARD_BG, border: `1px solid ${CARD_BORDER}`, borderRadius: 16, padding: 18, cursor: "pointer",
                    boxShadow: "0 8px 22px rgba(10,80,72,0.06)", fontFamily: FONT,
                  }}
                >
                  <div style={{ marginBottom: 10 }}>
                    <NavIcon kind={PAGE_META[f.p].icon} dark />
                  </div>
                  <div style={{ fontWeight: 800, fontSize: 15, color: TEXT_DARK, marginBottom: 4 }}>{f.title}</div>
                  <div style={{ fontSize: 12.5, color: TEXT_MUTED, fontWeight: 500, lineHeight: 1.5 }}>{f.desc}</div>
                </button>
              ))}
            </div>
          </>
        )}

        {/* ============ PAGE 1: INPUT VALUES ============ */}
        {page === "input" && (
          <>
          <BackButton onClick={() => setPage("home")} label="Home" />
          <Card label="Input Values">
            {FACTORS.map((factor) => (
              <InputRow key={factor.key} factor={factor} value={values[factor.key]} onChange={(value) => setFactor(factor.key, value)} />
            ))}
            <div style={{ fontSize: 12, color: TEXT_MUTED, marginTop: 12, marginBottom: 18, fontWeight: 500 }}>
              Held constant this study — Salinity {fmt(FIXED.S, 1)} ppt · D₅₀ {fmt(FIXED.D50, 3)} mm · Root Density {fmt(FIXED.RD, 0)} roots/m²
            </div>

            <div style={{ marginBottom: 16 }}>
              {!showSaveForm ? (
                <button onClick={() => setShowSaveForm(true)} style={{ ...pillButtonStyle(), width: "100%", padding: "12px 0", fontSize: 13.5 }}>
                  💾 Save this scenario
                </button>
              ) : (
                <InlineForm
                  onCancel={() => { setShowSaveForm(false); setSaveNameDraft(""); setSaveNotesDraft(""); }}
                  onSubmit={handleSaveSite}
                  submitLabel="Save"
                  submitDisabled={!saveNameDraft.trim()}
                  busy={saving}
                >
                  <div style={{ fontSize: 13, fontWeight: 700, color: TEAL_DARK, marginBottom: 8 }}>Save current inputs as a scenario</div>
                  <input
                    autoFocus
                    placeholder="Site or area name"
                    value={saveNameDraft}
                    onChange={(e) => setSaveNameDraft(e.target.value)}
                    style={textInputStyle()}
                  />
                  <textarea
                    placeholder="Notes (optional) — observations, date of visit, anything worth remembering"
                    value={saveNotesDraft}
                    onChange={(e) => setSaveNotesDraft(e.target.value)}
                    rows={3}
                    style={{ ...textInputStyle(), resize: "vertical", fontWeight: 500 }}
                  />
                </InlineForm>
              )}
            </div>

            <button
              onClick={() => setPage("shoreline")}
              style={{
                width: "100%", background: `linear-gradient(135deg, ${TEAL}, ${TEAL_DARK})`, color: "#ffffff", border: "none", borderRadius: 999,
                padding: "14px 0", fontSize: 15, fontFamily: FONT, fontWeight: 700, letterSpacing: "0.02em", cursor: "pointer",
                boxShadow: "0 12px 28px rgba(15,138,126,0.32)",
              }}
            >
              See Results ▸
            </button>
          </Card>
          <HomeFooter onClick={() => setPage("home")} />
          </>
        )}

        {/* ============ PAGE 2: LIVE SHORELINE ============ */}
        {page === "shoreline" && (
          <>
            <BackButton onClick={() => setPage("input")} label="Back to Inputs" />

            <Card
              label="Live Shoreline"
              right={
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 11.5, color: TEXT_MUTED, fontWeight: 600 }}>Animate</span>
                  <ToggleSwitch on={animate} onClick={() => setAnimate((a) => !a)} />
                </div>
              }
            >
              <MonthTimeline selectedMonth={selectedMonth} onSelect={selectMonth} playing={monthPlaying} onTogglePlay={() => setMonthPlaying((p) => !p)} />

              <svg viewBox="0 0 400 300" style={{ width: "100%", height: 320, display: "block", borderRadius: 14 }}>
                <defs>
                  <linearGradient id="mud" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#8a7250" />
                    <stop offset="100%" stopColor="#5c4a34" />
                  </linearGradient>
                  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#e8f5f2" />
                    <stop offset="100%" stopColor="#ffffff" />
                  </linearGradient>
                </defs>
                <rect x="0" y="0" width="400" height="300" fill="url(#sky)" />
                <g opacity={0.5}>
                  <ellipse cx="60" cy="34" rx="34" ry="14" fill="#cfe6e1" />
                  <ellipse cx="95" cy="26" rx="26" ry="12" fill="#cfe6e1" />
                  <ellipse cx="150" cy="40" rx="40" ry="15" fill="#bcdad4" />
                  <ellipse cx="190" cy="28" rx="24" ry="11" fill="#cfe6e1" />
                  <ellipse cx="250" cy="36" rx="36" ry="14" fill="#bcdad4" />
                  <ellipse cx="300" cy="24" rx="28" ry="12" fill="#cfe6e1" />
                  <ellipse cx="340" cy="38" rx="32" ry="14" fill="#bcdad4" />
                </g>
                <path d={backWave} fill={TEAL} opacity={0.55} />
                <path d={frontWave} fill={TEAL_DARK} opacity={0.85} />
                <path d={`M0,300 L0,${shoreY + 20} Q200,${shoreY + 6} 400,${shoreY + 20} L400,300 Z`} fill="url(#mud)" />
                {treeXs.map((x, i) => (
                  <MangroveTree key={i} x={x} baseY={shoreY + 20} scale={1.15 + (i % 3) * 0.14} health={health} rootSpread={Math.min(1, FIXED.RD / 500)} seed={i * 3.1} />
                ))}
                <g stroke="#5b8fae" strokeWidth={1.6} strokeLinecap="round" opacity={0.5}>
                  {rainDrops.map((drop, i) => {
                    const y0 = 8 + ((phase * 22 * rainSpeed + drop.offset) % 240);
                    return <line key={i} x1={drop.x} y1={y0} x2={drop.x - 5} y2={y0 + drop.len} />;
                  })}
                </g>
              </svg>

              <div style={{ display: "flex", gap: 26, marginTop: 18, flexWrap: "wrap", alignItems: "flex-start" }}>
                <div>
                  <div style={{ fontSize: 11, color: TEXT_FAINT, marginBottom: 4, fontWeight: 600 }}>
                    Tv {fmt(values.Tv, 2)} m/s · RS {fmt(values.RS, 2)} · P {fmt(values.P, 2)} · R {fmt(values.R, 0)} mm
                  </div>
                  <div style={{ fontSize: 11.5, letterSpacing: "0.08em", color: TEXT_MUTED, fontWeight: 700, textTransform: "uppercase" }}>MEOI · lower is better</div>
                  <div style={{ fontSize: 40, fontWeight: 800, color: risk.color }}>{fmt(EPI, 2)}</div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: risk.color, marginTop: 2, borderBottom: `2px dashed ${hexToRgba(risk.color, 0.4)}`, display: "inline-block", paddingBottom: 2 }}>{risk.label}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: TEXT_FAINT, marginBottom: 4, fontWeight: 600 }}>
                    Tv {fmt(values.Tv, 2)} m/s · RS {fmt(values.RS, 2)} · P {fmt(values.P, 2)}
                  </div>
                  <div style={{ fontSize: 11.5, letterSpacing: "0.08em", color: TEXT_MUTED, fontWeight: 700, textTransform: "uppercase" }}>Sediment Retention · higher is better</div>
                  <div style={{ fontSize: 40, fontWeight: 800, color: TEAL }}>{fmt(SR, 2)}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: TEXT_FAINT, marginBottom: 4, fontWeight: 600 }}>
                    Th {fmt(values.Th, 2)} m {selectedMonth ? `(${selectedMonth} preset)` : "(from Input Values)"}
                  </div>
                  <div style={{ fontSize: 11.5, letterSpacing: "0.08em", color: TEXT_MUTED, fontWeight: 700, textTransform: "uppercase" }}>Tidal Height</div>
                  <div style={{ fontSize: 26, fontWeight: 800, color: "#c9973a", marginTop: 6 }}>{fmt(values.Th, 2)} m</div>
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 20, flexWrap: "wrap" }}>
                <button onClick={() => setShowSaveForm(true) || setPage("input")} style={pillButtonStyle()}>
                  💾 Save this scenario
                </button>
                <button
                  onClick={() => setPage("annual")}
                  style={{
                    background: `linear-gradient(135deg, ${TEAL_LIGHT}, ${TEAL})`, color: "#ffffff", border: "none", borderRadius: 999,
                    padding: "11px 20px", fontSize: 13.5, fontFamily: FONT, fontWeight: 700, letterSpacing: "0.02em", cursor: "pointer",
                    boxShadow: "0 12px 26px rgba(15,138,126,0.3)",
                  }}
                >
                  Annual Arc ▸
                </button>
              </div>
            </Card>
            <HomeFooter onClick={() => setPage("home")} />
          </>
        )}

        {/* ============ PAGE 3: ANNUAL ARC ============ */}
        {page === "annual" && (
          <>
            <BackButton onClick={() => setPage("shoreline")} label="Back to Shoreline" />

            <Card
              label="Annual Arc — January to December"
              right={
                <button onClick={exportCSV} style={pillButtonStyle()}>
                  ⬇ Export CSV
                </button>
              }
            >
              <p style={{ fontSize: 13, color: TEXT_MUTED, lineHeight: 1.55, marginTop: -4, marginBottom: 18, maxWidth: 640, fontWeight: 500 }}>
                Each month uses its own tidal height with Tidal Velocity, Root Structure, Root Porosity, and Rainfall held at the values set on the Input Values page. Shaded bands mark indicative risk levels — a reading aid, not a validated regulatory threshold.
              </p>

              <div style={{ height: 300 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={monthlyResults} margin={{ top: 6, right: 14, left: -10, bottom: 0 }}>
                    {RISK_BANDS.map((band, index) => {
                      const prevMax = index === 0 ? 0 : RISK_BANDS[index - 1].max;
                      return <ReferenceArea key={band.label} y1={prevMax} y2={Math.min(band.max, 15)} fill={band.color} fillOpacity={0.08} />;
                    })}
                    <CartesianGrid stroke="#e3f0ec" strokeDasharray="3 3" />
                    <XAxis dataKey="key" stroke={TEXT_MUTED} tick={{ fontSize: 11, fontFamily: FONT, fontWeight: 600 }} />
                    <YAxis domain={[0, 15]} stroke={TEXT_MUTED} tick={{ fontSize: 10, fontFamily: FONT }} label={{ value: "MEOI", angle: -90, position: "insideLeft", fill: TEXT_MUTED, fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{ background: "#ffffff", border: `1px solid ${CARD_BORDER}`, borderRadius: 8, fontFamily: FONT, fontSize: 12 }}
                      labelStyle={{ color: TEXT_DARK, fontWeight: 700 }}
                      formatter={(value, name, payload) => {
                        if (name === "EPI") return [`${fmt(payload.payload.EPIraw, 2)} — ${payload.payload.risk.label}`, "MEOI"];
                        return [value, name];
                      }}
                    />
                    <Line type="monotone" dataKey="EPI" name="EPI" stroke={TEAL} strokeWidth={3} dot={{ r: 3.5, fill: TEAL }} />
                    <ReferenceDot x={annualSummary.worst.key} y={annualSummary.worst.EPI} r={6} fill="#c94f3f" stroke="#ffffff" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 11, marginTop: 8, marginBottom: 20, fontWeight: 600 }}>
                {RISK_BANDS.slice().reverse().map((band) => (
                  <span key={band.label} style={{ color: band.color }}>● {band.label}</span>
                ))}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(74px, 1fr))", gap: 8, marginBottom: 20 }}>
                {monthlyResults.map((month) => (
                  <div key={month.key} style={{ background: hexToRgba(month.risk.color, 0.08), border: `1px solid ${hexToRgba(month.risk.color, 0.3)}`, borderRadius: 10, padding: "9px 6px", textAlign: "center" }}>
                    <div style={{ fontSize: 11, color: TEXT_MUTED, fontWeight: 600 }}>{month.key}</div>
                    <div style={{ fontSize: 16, fontWeight: 800, color: month.risk.color, marginTop: 2 }}>{fmt(month.EPIraw, 2)}</div>
                    <div style={{ fontSize: 8.5, color: month.risk.color, marginTop: 2, lineHeight: 1.2, fontWeight: 700 }}>{month.risk.label.replace(" Erosion Risk", "")}</div>
                  </div>
                ))}
              </div>

              <div style={{ background: MINT_BG, border: `1px solid ${CARD_BORDER}`, borderRadius: 12, padding: "16px 18px", marginBottom: 20 }}>
                <div style={{ color: TEAL_DEEP, fontWeight: 800, fontSize: 15, marginBottom: 10 }}>Reading this for intervention planning</div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: TEXT_DARK, lineHeight: 1.7, fontWeight: 500 }}>
                  <li>
                    <strong style={{ color: annualSummary.worst.risk.color }}>{annualSummary.worst.key}</strong> carries the highest modeled erosion pressure this year (MEOI {fmt(annualSummary.worst.EPIraw, 2)}, {annualSummary.worst.risk.label.toLowerCase()}) at a tidal height of {fmt(annualSummary.worst.Th, 2)} m — the month where mitigation (e.g. sediment traps, planting timing, monitoring visits) would have the most to protect against.
                  </li>
                  <li>
                    <strong style={{ color: annualSummary.best.risk.color }}>{annualSummary.best.key}</strong> is the calmest month modeled (MEOI {fmt(annualSummary.best.EPIraw, 2)}) — a lower-priority window for active intervention, and a useful baseline for comparison.
                  </li>
                  <li>
                    <strong style={{ color: TEAL_DEEP }}>{annualSummary.atOrAboveHigh} of 12 months</strong> fall above the Moderate band under these inputs (annual average MEOI {fmt(annualSummary.avg, 2)}) — {annualSummary.atOrAboveHigh >= 6 ? "risk is elevated for roughly half the year or more, suggesting a standing rather than seasonal response." : "risk concentrates in a minority of months, which may support a seasonal rather than year-round response."}
                  </li>
                  <li style={{ color: TEXT_MUTED }}>
                    These are indicative bands from a simplified, literature-direction-consistent model — useful for prioritizing when and where to look further, not a substitute for field-validated thresholds.
                  </li>
                </ul>
              </div>

              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button
                  onClick={() => setShowSaveForm(true) || setPage("input")}
                  style={{ ...pillButtonStyle(), flex: 1, minWidth: 160, padding: "12px 0", fontSize: 13.5 }}
                >
                  💾 Save this scenario
                </button>
                <button
                  onClick={() => {
                    resetToBaseline();
                    setPage("input");
                  }}
                  style={{
                    flex: 1, minWidth: 160, background: `linear-gradient(135deg, ${TEAL_LIGHT}, ${TEAL})`, color: "#ffffff", border: "none",
                    borderRadius: 999, padding: "12px 0", fontSize: 13.5, fontFamily: FONT, fontWeight: 700, letterSpacing: "0.02em", cursor: "pointer",
                    boxShadow: "0 10px 22px rgba(15,138,126,0.28)",
                  }}
                >
                  🔄 New Assessment
                </button>
              </div>
            </Card>
            <HomeFooter onClick={() => setPage("home")} />
          </>
        )}

        {/* ============ PAGE 4: SAVED SITES ============ */}
        {page === "sites" && (
          <>
            <BackButton onClick={() => setPage("input")} label="Back to Inputs" />

            <Card label="Saved Sites" right={<span style={{ fontSize: 11.5, color: TEXT_MUTED, fontWeight: 600 }}>{sites.length} saved</span>}>
              {sitesLoading && (
                <div style={{ padding: "30px 10px", textAlign: "center", color: TEXT_MUTED, fontSize: 13, fontWeight: 500 }}>Loading saved sites…</div>
              )}
              {!sitesLoading && sitesError && (
                <div style={{ padding: "16px", borderRadius: 10, background: hexToRgba(DANGER, 0.08), color: DANGER, fontSize: 13, fontWeight: 600 }}>
                  {sitesError}
                </div>
              )}
              {!sitesLoading && !sitesError && sites.length === 0 && (
                <div style={{ padding: "34px 10px", textAlign: "center", color: TEXT_MUTED, fontSize: 13.5, fontWeight: 500, lineHeight: 1.6 }}>
                  No saved sites yet.<br />
                  Go to <strong style={{ color: TEAL_DARK }}>Input Values</strong> and use <strong style={{ color: TEAL_DARK }}>Save this scenario</strong> to keep a set of readings here for later.
                </div>
              )}
              {!sitesLoading && !sitesError && sites.length > 0 && (
                <div style={{ display: "grid", gap: 12 }}>
                  {sites
                    .slice()
                    .sort((a, b) => new Date(b.savedAt) - new Date(a.savedAt))
                    .map((site) => {
                      const c = classifyEPI(site.epi);
                      return (
                        <div key={site.id} style={{ border: `1px solid ${CARD_BORDER}`, borderRadius: 14, padding: 16, display: "flex", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
                          <div style={{ flex: 1, minWidth: 180 }}>
                            <div style={{ fontWeight: 800, fontSize: 15.5, color: TEXT_DARK }}>{site.name}</div>
                            <div style={{ fontSize: 11.5, color: TEXT_FAINT, marginTop: 3, fontWeight: 500 }}>
                              {new Date(site.savedAt).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}
                              {site.savedBy ? ` · saved by ${site.savedBy}` : ""}
                            </div>
                            {site.notes && <div style={{ fontSize: 12.5, color: TEXT_MUTED, marginTop: 8, fontWeight: 500, lineHeight: 1.5 }}>{site.notes}</div>}
                          </div>
                          <div style={{ textAlign: "right" }}>
                            <div style={{ fontSize: 10.5, color: TEXT_FAINT, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase" }}>MEOI</div>
                            <div style={{ fontSize: 24, fontWeight: 800, color: c.color }}>{fmt(site.epi, 2)}</div>
                            <div style={{ display: "flex", gap: 8, marginTop: 10, justifyContent: "flex-end" }}>
                              <button onClick={() => handleLoadSite(site)} style={pillButtonStyle({ filled: true })}>Load</button>
                              <button onClick={() => handleDeleteSite(site.id)} style={pillButtonStyle({ danger: true })}>Delete</button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </Card>
            <HomeFooter onClick={() => setPage("home")} />
          </>
        )}
      </div>
    </div>
  );
}