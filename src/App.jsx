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
// Model (mirrors the sensitivity script): simplified, literature-
// direction-consistent placeholder relationships. Salinity fixed —
// five factors are explorable. Tidal height (Th) is the only factor
// that varies month to month; the rest are held at whatever the
// person sets on the Input Values page across all twelve months.
// ---------------------------------------------------------------
const FACTORS = [
  { key: "Tv", label: "Tidal Velocity", unit: "m/s", min: 0.1, max: 2.0, step: 0.01, baseline: 1.05 },
  { key: "RS", label: "Root Structure Coefficient", unit: "", min: 0.5, max: 3.0, step: 0.01, baseline: 1.75 },
  { key: "P", label: "Root Porosity", unit: "index (P)", min: 0.2, max: 0.7, step: 0.01, baseline: 0.45 },
  { key: "R", label: "Seasonal Rainfall", unit: "mm", min: 0, max: 500, step: 5, baseline: 250 },
  { key: "Th", label: "Tidal Height", unit: "m", min: 0.3, max: 2.5, step: 0.05, baseline: 1.0 },
];

// Sediment grain size and root density are constant for this study —
// held fixed alongside salinity rather than swept as explorable factors.
const FIXED = { S: 30.0, D50: 1.025, RD: 275 };

// Illustrative monthly tidal-height presets (placeholder seasonal
// values — swap in real PAGASA/NAMRIA monthly averages once available).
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
  const s = {};
  FACTORS.forEach((f) => (s[f.key] = f.baseline));
  return s;
}

function fmt(n, d = 2) {
  if (!isFinite(n)) return "∞";
  return Number(n).toFixed(d);
}

function seededRand(seed) {
  const s = Math.sin(seed * 999.7) * 43758.5453;
  return s - Math.floor(s);
}

// Indicative risk bands for MEOI (EPI). Not validated against field
// thresholds — a starting scale for reading the chart, not a
// regulatory standard.
const RISK_BANDS = [
  { max: 2, label: "Low Erosion Risk", color: "#7fae8a" },
  { max: 4, label: "Moderate Erosion Risk", color: "#c9a876" },
  { max: 7, label: "High Erosion Risk", color: "#d99a5b" },
  { max: 12, label: "Very High Erosion Risk", color: "#d97757" },
  { max: Infinity, label: "Severe Erosion Risk", color: "#c85a4a" },
];
function classifyEPI(epi) {
  for (const b of RISK_BANDS) if (epi <= b.max) return b;
  return RISK_BANDS[RISK_BANDS.length - 1];
}

const MONO = "'IBM Plex Mono', monospace";
const SERIF = "Georgia, 'Times New Roman', serif";

// ---------------------------------------------------------------
// Rhizophora mangrove tree
// ---------------------------------------------------------------
function MangroveTree({ x, baseY, scale = 1, health = 0.7, rootSpread = 0.6, seed = 0 }) {
  const trunkTopY = baseY - 58 * scale;
  const canopyColor = `hsl(${128 + health * 10}, ${30 + health * 25}%, ${18 + health * 14}%)`;
  const canopyColor2 = `hsl(${132 + health * 8}, ${28 + health * 22}%, ${26 + health * 16}%)`;

  const nRoots = 3 + Math.round(rootSpread * 4);
  const roots = [];
  for (let i = 0; i < nRoots; i++) {
    const spread = (i - (nRoots - 1) / 2) * (11 + rootSpread * 6);
    const footX = x + spread;
    const midX = x + spread * 0.45;
    const wob = Math.sin(seed + i * 1.7) * 3;
    roots.push(
      <path
        key={i}
        d={`M ${x} ${trunkTopY + 10} Q ${midX + wob} ${baseY - 16} ${footX} ${baseY + 9}`}
        stroke="#3c2a1e"
        strokeWidth={2.4 * scale}
        fill="none"
        opacity={0.88}
      />
    );
  }

  return (
    <g>
      {roots}
      <line x1={x} y1={trunkTopY} x2={x} y2={trunkTopY + 12} stroke="#3c2a1e" strokeWidth={3.6 * scale} />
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

function InputRow({ factor, value, onChange }) {
  return (
    <div style={{ padding: "12px 0", borderBottom: "1px solid #1c3d38" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8, marginBottom: 6 }}>
        <div style={{ fontFamily: SERIF, fontSize: 16.5, color: "#f4efe3" }}>
          {factor.label} <span style={{ color: "#6d9482", fontSize: 12.5, fontFamily: MONO }}>({factor.key})</span>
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
              width: 74, background: "#0b2027", color: "#c9a876", border: "1px solid #3d5c4c",
              borderRadius: 4, padding: "5px 7px", fontSize: 14, fontFamily: MONO, textAlign: "right",
            }}
          />
          <span style={{ fontSize: 12, color: "#8fb39c", fontFamily: MONO, minWidth: 62 }}>{factor.unit}</span>
        </div>
      </div>
      <input
        type="range"
        min={factor.min}
        max={factor.max}
        step={factor.step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ width: "100%", accentColor: "#4f7a5c" }}
      />
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10.5, color: "#5b7d6c", fontFamily: MONO, marginTop: 2 }}>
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
        background: "transparent", color: "#8fb39c", border: "1px solid #3d5c4c", borderRadius: 6,
        padding: "8px 14px", fontSize: 12.5, fontFamily: MONO, cursor: "pointer", marginBottom: 18,
      }}
    >
      ← {label}
    </button>
  );
}

export default function MangroveCoastalSim() {
  const [page, setPage] = useState("input"); // "input" | "shoreline" | "annual"
  const [values, setValues] = useState(baselineState());
  const [selectedMonth, setSelectedMonth] = useState(null);
  const [phase, setPhase] = useState(0);
  const phaseRef = useRef(0);

  const SR = useMemo(() => computeSR(values), [values]);
  const EPI = useMemo(() => computeEPI({ Tv: values.Tv, Th: values.Th, R: values.R, SR }), [values, SR]);
  const risk = classifyEPI(EPI);

  const erosion = Math.min(Math.max((EPI - 2) / 8, 0), 1);
  const health = 1 - erosion;
  const shoreY = 186 + erosion * 60;
  const rootCount = Math.max(3, Math.round(3 + health * 7));

  useEffect(() => {
    if (page !== "shoreline") return;
    let raf;
    const speed = 0.015 + (values.Tv / 2.0) * 0.05;
    const tick = () => {
      phaseRef.current += speed;
      setPhase(phaseRef.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [values.Tv, page]);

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

  function setFactor(key, v) {
    setValues((prev) => ({ ...prev, [key]: v }));
    if (key === "Th") setSelectedMonth(null);
  }

  function selectMonth(m) {
    setValues((prev) => ({ ...prev, Th: m.Th }));
    setSelectedMonth(m.key);
  }

  const treeXs = useMemo(() => {
    const arr = [];
    for (let i = 0; i < rootCount; i++) arr.push(30 + i * (340 / Math.max(rootCount - 1, 1)));
    return arr;
  }, [rootCount]);

  // ---- Annual arc: sweep the twelve monthly tidal heights against
  // whatever the person set for the other four factors ----
  const monthlyResults = useMemo(() => {
    return MONTHS.map((m) => {
      const vals = { ...values, Th: m.Th };
      const sr = computeSR(vals);
      const epi = computeEPI({ Tv: vals.Tv, Th: vals.Th, R: vals.R, SR: sr });
      return { ...m, SR: Number(sr.toFixed(3)), EPI: Number(Math.min(epi, 15).toFixed(3)), EPIraw: epi, risk: classifyEPI(epi) };
    });
  }, [values]);

  const annualSummary = useMemo(() => {
    const worst = monthlyResults.reduce((a, b) => (b.EPIraw > a.EPIraw ? b : a));
    const best = monthlyResults.reduce((a, b) => (b.EPIraw < a.EPIraw ? b : a));
    const avg = monthlyResults.reduce((s, m) => s + m.EPIraw, 0) / monthlyResults.length;
    const atOrAboveHigh = monthlyResults.filter((m) => m.EPIraw > 4).length;
    return { worst, best, avg, atOrAboveHigh };
  }, [monthlyResults]);

  const page1 = "min(900px, 100%)";

  return (
    <div style={{ minHeight: "100vh", background: "linear-gradient(180deg, #0b2027 0%, #0e2b30 100%)", color: "#eef2e8", fontFamily: "'IBM Plex Sans', 'Segoe UI', -apple-system, sans-serif", padding: "28px 18px 60px" }}>
      <div style={{ maxWidth: page1, margin: "0 auto" }}>

        {/* ============ PAGE 1: INPUT VALUES ============ */}
        {page === "input" && (
          <>
            <div style={{ marginBottom: 22 }}>
              <div style={{ fontSize: 12, letterSpacing: "0.18em", color: "#7fae8a", fontFamily: MONO, textTransform: "uppercase", marginBottom: 6 }}>
                Coastal Sediment Erosion — Factor Simulator
              </div>
              <h1 style={{ fontFamily: SERIF, fontSize: 30, fontWeight: 700, margin: 0, color: "#f4efe3" }}>
                Set the inputs, then see the shoreline
              </h1>
            </div>

            <div style={{ background: "#0f2f34", border: "1.5px solid #2e5a4a", borderRadius: 12, padding: "8px 22px 22px" }}>
              <div style={{ fontSize: 12, letterSpacing: "0.18em", color: "#7fae8a", fontFamily: MONO, textTransform: "uppercase", padding: "14px 0 4px" }}>
                Input Values
              </div>
              {FACTORS.map((f) => (
                <InputRow key={f.key} factor={f} value={values[f.key]} onChange={(v) => setFactor(f.key, v)} />
              ))}
              <div style={{ fontSize: 12, color: "#6d9482", fontFamily: MONO, marginTop: 10, marginBottom: 16 }}>
                Held constant this study — Salinity {fmt(FIXED.S, 1)} ppt · D₅₀ {fmt(FIXED.D50, 3)} mm · Root Density {fmt(FIXED.RD, 0)} roots/m²
              </div>
              <button
                onClick={() => setPage("shoreline")}
                style={{
                  width: "100%", background: "#4f7a5c", color: "#0b2027", border: "none", borderRadius: 6,
                  padding: "13px 0", fontSize: 15, fontFamily: MONO, fontWeight: 700, letterSpacing: "0.04em",
                  cursor: "pointer",
                }}
              >
                See Results ▸
              </button>
            </div>
          </>
        )}

        {/* ============ PAGE 2: LIVE SHORELINE ============ */}
        {page === "shoreline" && (
          <>
            <BackButton onClick={() => setPage("input")} label="Back to Inputs" />

            <div style={{ background: "#0f2f34", border: "1.5px solid #2e5a4a", borderRadius: 12, padding: 26, boxShadow: "0 0 50px rgba(79,122,92,0.18)" }}>
              <div style={{ fontSize: 12, letterSpacing: "0.18em", color: "#7fae8a", fontFamily: MONO, textTransform: "uppercase", marginBottom: 10 }}>
                Live Shoreline
              </div>

              <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
                <span style={{ fontSize: 12, color: "#8fb39c", fontFamily: MONO, marginRight: 4 }}>Preview tidal height by month:</span>
                {MONTHS.map((m) => (
                  <button
                    key={m.key}
                    onClick={() => selectMonth(m)}
                    style={{
                      background: selectedMonth === m.key ? "#c9a876" : "transparent",
                      color: selectedMonth === m.key ? "#0b2027" : "#c9d9cf",
                      border: "1px solid #3d5c4c", borderRadius: 4, padding: "5px 9px",
                      fontSize: 12, fontFamily: MONO, cursor: "pointer",
                    }}
                  >
                    {m.key}
                  </button>
                ))}
              </div>

              <svg viewBox="0 0 400 300" style={{ width: "100%", height: 340, display: "block", borderRadius: 8 }}>
                <defs>
                  <linearGradient id="mud" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#8a7250" />
                    <stop offset="100%" stopColor="#5c4a34" />
                  </linearGradient>
                </defs>
                <rect x="0" y="0" width="400" height="300" fill="#ffffff" />
                <g opacity={0.55}>
                  <ellipse cx="60" cy="34" rx="34" ry="14" fill="#b9c6cc" />
                  <ellipse cx="95" cy="26" rx="26" ry="12" fill="#b9c6cc" />
                  <ellipse cx="150" cy="40" rx="40" ry="15" fill="#a7b7bf" />
                  <ellipse cx="190" cy="28" rx="24" ry="11" fill="#b9c6cc" />
                  <ellipse cx="250" cy="36" rx="36" ry="14" fill="#a7b7bf" />
                  <ellipse cx="300" cy="24" rx="28" ry="12" fill="#b9c6cc" />
                  <ellipse cx="340" cy="38" rx="32" ry="14" fill="#a7b7bf" />
                </g>
                <path d={backWave} fill="#1a4750" opacity={0.72} />
                <path d={frontWave} fill="#123a3f" opacity={0.9} />
                <path d={`M0,300 L0,${shoreY + 20} Q200,${shoreY + 6} 400,${shoreY + 20} L400,300 Z`} fill="url(#mud)" />
                {treeXs.map((x, i) => (
                  <MangroveTree key={i} x={x} baseY={shoreY + 20} scale={1.15 + (i % 3) * 0.14} health={health} rootSpread={Math.min(1, FIXED.RD / 500)} seed={i * 3.1} />
                ))}
                <g stroke="#5b8fae" strokeWidth={1.6} strokeLinecap="round" opacity={0.55}>
                  {rainDrops.map((d, i) => {
                    const y0 = 8 + ((phase * 22 * rainSpeed + d.offset) % 240);
                    return <line key={i} x1={d.x} y1={y0} x2={d.x - 5} y2={y0 + d.len} />;
                  })}
                </g>
              </svg>

              <div style={{ display: "flex", gap: 28, marginTop: 14, flexWrap: "wrap", alignItems: "flex-start" }}>
                <div>
                  <div style={{ fontSize: 10.5, color: "#6d9482", fontFamily: MONO, marginBottom: 4 }}>
                    Tv {fmt(values.Tv, 2)} m/s · RS {fmt(values.RS, 2)} · P {fmt(values.P, 2)} · R {fmt(values.R, 0)} mm
                  </div>
                  <div style={{ fontSize: 11, letterSpacing: "0.12em", color: "#8fb39c", fontFamily: MONO }}>MEOI · lower is better</div>
                  <div style={{ fontSize: 40, fontFamily: MONO, color: risk.color }}>{fmt(EPI, 2)}</div>
                  <div style={{ fontSize: 12, fontFamily: MONO, color: risk.color, marginTop: 2 }}>{risk.label}</div>
                </div>
                <div>
                  <div style={{ fontSize: 10.5, color: "#6d9482", fontFamily: MONO, marginBottom: 4 }}>
                    Tv {fmt(values.Tv, 2)} m/s · RS {fmt(values.RS, 2)} · P {fmt(values.P, 2)}
                  </div>
                  <div style={{ fontSize: 11, letterSpacing: "0.12em", color: "#8fb39c", fontFamily: MONO }}>Sediment Retention · higher is better</div>
                  <div style={{ fontSize: 40, fontFamily: MONO, color: "#7fae8a" }}>{fmt(SR, 2)}</div>
                </div>
                <div>
                  <div style={{ fontSize: 10.5, color: "#6d9482", fontFamily: MONO, marginBottom: 4 }}>
                    Th {fmt(values.Th, 2)} m {selectedMonth ? `(${selectedMonth} preset)` : "(from Input Values)"}
                  </div>
                  <div style={{ fontSize: 11, letterSpacing: "0.12em", color: "#8fb39c", fontFamily: MONO }}>
                    Tidal Height
                  </div>
                  <div style={{ fontSize: 26, fontFamily: MONO, color: "#c9a876", marginTop: 6 }}>{fmt(values.Th, 2)} m</div>
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 18 }}>
                <button
                  onClick={() => setPage("annual")}
                  style={{
                    background: "#c9a876", color: "#0b2027", border: "1.5px solid #c9a876", borderRadius: 6,
                    padding: "10px 18px", fontSize: 13.5, fontFamily: MONO, fontWeight: 700, letterSpacing: "0.03em", cursor: "pointer",
                  }}
                >
                  Annual Arc ▸
                </button>
              </div>
            </div>
          </>
        )}

        {/* ============ PAGE 3: ANNUAL ARC + INTERVENTION PLANNING ============ */}
        {page === "annual" && (
          <>
            <BackButton onClick={() => setPage("shoreline")} label="Back to Shoreline" />

            <div style={{ background: "#0f2f34", border: "1px solid #23473e", borderRadius: 8, padding: 22 }}>
              <div style={{ fontSize: 12, letterSpacing: "0.18em", color: "#7fae8a", fontFamily: MONO, textTransform: "uppercase", marginBottom: 4 }}>
                Annual Arc — January to December
              </div>
              <div style={{ fontFamily: SERIF, fontSize: 22, color: "#f4efe3", marginBottom: 4 }}>
                Where erosion risk peaks across the year
              </div>
              <p style={{ fontSize: 13, color: "#a9c2b3", lineHeight: 1.5, marginTop: 0, marginBottom: 16, maxWidth: 640 }}>
                Each month uses its own tidal height with Tidal Velocity, Root Structure, Root Porosity, and Rainfall held at the values set on the Input Values page. Shaded bands mark indicative risk levels — a reading aid, not a validated regulatory threshold.
              </p>

              <div style={{ height: 300 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={monthlyResults} margin={{ top: 6, right: 14, left: -10, bottom: 0 }}>
                    {RISK_BANDS.map((b, i) => {
                      const prevMax = i === 0 ? 0 : RISK_BANDS[i - 1].max;
                      return <ReferenceArea key={b.label} y1={prevMax} y2={Math.min(b.max, 15)} fill={b.color} fillOpacity={0.1} />;
                    })}
                    <CartesianGrid stroke="#1c3d38" strokeDasharray="3 3" />
                    <XAxis dataKey="key" stroke="#6d9482" tick={{ fontSize: 11, fontFamily: MONO }} />
                    <YAxis domain={[0, 15]} stroke="#e8a08f" tick={{ fontSize: 10, fontFamily: MONO }} label={{ value: "MEOI", angle: -90, position: "insideLeft", fill: "#8fb39c", fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{ background: "#0b2027", border: "1px solid #3d5c4c", fontFamily: MONO, fontSize: 12 }}
                      labelStyle={{ color: "#f4efe3" }}
                      formatter={(v, name, p) => name === "EPI" ? [`${fmt(p.payload.EPIraw, 2)} — ${p.payload.risk.label}`, "MEOI"] : [v, name]}
                    />
                    <Line type="monotone" dataKey="EPI" name="EPI" stroke="#e8a08f" strokeWidth={2.5} dot={{ r: 3, fill: "#e8a08f" }} />
                    <ReferenceDot x={annualSummary.worst.key} y={annualSummary.worst.EPI} r={6} fill="#c85a4a" stroke="#0b2027" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 11, fontFamily: MONO, marginTop: 6, marginBottom: 18 }}>
                {RISK_BANDS.slice().reverse().map((b) => (
                  <span key={b.label} style={{ color: b.color }}>▮ {b.label}</span>
                ))}
              </div>

              {/* Monthly risk badges — quick scan */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(74px, 1fr))", gap: 6, marginBottom: 18 }}>
                {monthlyResults.map((m) => (
                  <div key={m.key} style={{ background: "#0b2027", border: `1px solid ${m.risk.color}55`, borderRadius: 6, padding: "8px 6px", textAlign: "center" }}>
                    <div style={{ fontSize: 11, fontFamily: MONO, color: "#a9c2b3" }}>{m.key}</div>
                    <div style={{ fontSize: 15, fontFamily: MONO, color: m.risk.color, marginTop: 2 }}>{fmt(m.EPIraw, 2)}</div>
                    <div style={{ fontSize: 8.5, fontFamily: MONO, color: m.risk.color, marginTop: 2, lineHeight: 1.2 }}>{m.risk.label.replace(" Erosion Risk", "")}</div>
                  </div>
                ))}
              </div>

              {/* Interpretation / intervention planning */}
              <div style={{ background: "#0b2027", border: "1px solid #3d5c4c", borderRadius: 8, padding: "14px 16px" }}>
                <div style={{ color: "#f4efe3", fontFamily: SERIF, fontSize: 15, marginBottom: 8 }}>Reading this for intervention planning</div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: "#c9d9cf", lineHeight: 1.7 }}>
                  <li>
                    <strong style={{ color: annualSummary.worst.risk.color }}>{annualSummary.worst.key}</strong> carries the highest modeled erosion pressure this year (MEOI {fmt(annualSummary.worst.EPIraw, 2)}, {annualSummary.worst.risk.label.toLowerCase()}) at a tidal height of {fmt(annualSummary.worst.Th, 2)} m — the month where mitigation (e.g. sediment traps, planting timing, monitoring visits) would have the most to protect against.
                  </li>
                  <li>
                    <strong style={{ color: annualSummary.best.risk.color }}>{annualSummary.best.key}</strong> is the calmest month modeled (MEOI {fmt(annualSummary.best.EPIraw, 2)}) — a lower-priority window for active intervention, and a useful baseline for comparison.
                  </li>
                  <li>
                    <strong style={{ color: "#f4efe3" }}>{annualSummary.atOrAboveHigh} of 12 months</strong> fall above the Moderate band under these inputs (annual average MEOI {fmt(annualSummary.avg, 2)}) — {annualSummary.atOrAboveHigh >= 6 ? "risk is elevated for roughly half the year or more, suggesting a standing rather than seasonal response." : "risk concentrates in a minority of months, which may support a seasonal rather than year-round response."}
                  </li>
                  <li style={{ color: "#8fb39c" }}>
                    These are indicative bands from a simplified, literature-direction-consistent model — useful for prioritizing when and where to look further, not a substitute for field-validated thresholds.
                  </li>
                </ul>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}