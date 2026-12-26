import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, useRef } from "react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ResponsiveContainer } from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SelectGroup,
  SelectLabel,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Trash2, Plus, Download, Upload, Waves } from "lucide-react";
import { toast } from "sonner";
import { SavedModels } from "@/components/SavedModels";
import { LITHOLOGY_PRESETS, type LithologyPreset } from "@/lib/lithology";
import { type Layer, convertLayers, buildTwtDepthCurve, dixIntervalVelocities, type RmsPick } from "@/lib/twt-depth";

const softwareApplicationLd = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "SeisDepth",
  applicationCategory: "EducationalApplication",
  operatingSystem: "All",
  description: "Layered velocity model TWT–depth conversion with the Dix RMS velocity equation.",
  url: "https://seisdepth.com",
});

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "SeisDepth — TWT to Depth Conversion for Seismic Profiles" },
      {
        name: "description",
        content: "Layered velocity model TWT–depth conversion with the Dix RMS velocity equation.",
      },
      { property: "og:title", content: "SeisDepth — TWT to Depth Conversion" },
      {
        property: "og:description",
        content:
          "Convert seismic two-way time to depth using layered interval velocities, Dix RMS, and well calibration.",
      },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: softwareApplicationLd,
      },
    ],
  }),
  component: Index,
});

const uid = () => Math.random().toString(36).slice(2, 9);

const DEFAULT_RMS_TEXT = "0,1500\n800,1650\n1600,2100\n2400,2600\n3400,3100\n4600,3500";

const parseTwoCol = (txt: string) =>
  txt
    .trim()
    .split(/\r?\n/)
    .map((r) => r.split(/[,;\t\s]+/).map(Number))
    .filter((a) => a.length >= 2 && a.every(Number.isFinite));

const findPresetByVelocity = (velocity: number): LithologyPreset | undefined => {
  if (!LITHOLOGY_PRESETS.length) return undefined;
  return LITHOLOGY_PRESETS.reduce((best, p) => {
    const diff = Math.abs(p.velocity - velocity);
    const bestDiff = Math.abs(best.velocity - velocity);
    return diff < bestDiff ? p : best;
  });
};

const buildDixLayers = (text: string): Layer[] => {
  const rows = parseTwoCol(text);
  const picks: RmsPick[] = rows.map(([twt, vrms]) => ({ twt, vrms }));
  const ints = dixIntervalVelocities(picks);
  if (!ints.length) return [];
  return ints.map((x, i) => {
    const velocity = Math.round(x.vint);
    const preset = findPresetByVelocity(velocity);
    return {
      id: uid(),
      name: preset?.name ?? `Dix layer ${i + 1}`,
      topTwt: x.topTwt,
      velocity,
      color: preset?.color ?? LITHOLOGY_PRESETS[(i + 1) % LITHOLOGY_PRESETS.length].color,
      uncertaintyPct: 8,
    };
  });
};

const DEFAULT_LAYERS: Layer[] = [
  { id: uid(), name: "Seawater", topTwt: 0, velocity: 1500, color: "#3b82f6", uncertaintyPct: 1 },
  { id: uid(), name: "Unconsolidated sediment", topTwt: 800, velocity: 1900, color: "#facc15", uncertaintyPct: 8 },
  { id: uid(), name: "Shale", topTwt: 1600, velocity: 3200, color: "#6b7280", uncertaintyPct: 6 },
  { id: uid(), name: "Sandstone", topTwt: 2400, velocity: 4000, color: "#f59e0b", uncertaintyPct: 5 },
  { id: uid(), name: "Limestone", topTwt: 3400, velocity: 5500, color: "#0ea5e9", uncertaintyPct: 5 },
  { id: uid(), name: "Basement (granite)", topTwt: 4600, velocity: 5800, color: "#be185d", uncertaintyPct: 7 },
];

function Index() {
  const [layers, setLayers] = useState<Layer[]>(buildDixLayers(DEFAULT_RMS_TEXT));
  const [maxTwt, setMaxTwt] = useState(5000);
  const [rmsText, setRmsText] = useState(DEFAULT_RMS_TEXT);
  const [showProfileLabels, setShowProfileLabels] = useState(true);
  const [showReferenceLines, setShowReferenceLines] = useState(true);
  const [showFunctionLabels, setShowFunctionLabels] = useState(true);
  const [exportDpi, setExportDpi] = useState<number>(300);
  const fileRef = useRef<HTMLInputElement>(null);

  const horizons = useMemo(() => convertLayers(layers), [layers]);
  const curve = useMemo(() => buildTwtDepthCurve(layers, maxTwt, 10), [layers, maxTwt]);
  const maxDepth = curve.length ? curve[curve.length - 1].depth : 0;

  const updateLayer = (id: string, patch: Partial<Layer>) =>
    setLayers((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const removeLayer = (id: string) => setLayers((ls) => ls.filter((l) => l.id !== id));
  const addLayer = () => {
    const last = layers[layers.length - 1];
    setLayers((ls) => [
      ...ls,
      {
        id: uid(),
        name: "New layer",
        topTwt: (last?.topTwt ?? 0) + 500,
        velocity: last?.velocity ?? 3000,
        color: "#94a3b8",
        uncertaintyPct: 5,
      },
    ]);
  };

  const applyPreset = (id: string, presetName: string) => {
    const p = LITHOLOGY_PRESETS.find((x) => x.name === presetName);
    if (!p) return;
    updateLayer(id, { name: p.name, velocity: p.velocity, color: p.color });
  };

  // CSV import
  const onImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const text = await f.text();
    try {
      const rows = text
        .trim()
        .split(/\r?\n/)
        .map((r) => r.split(/[,;\t]/).map((s) => s.trim()));
      // Detect: layer csv has name,twt,velocity[,uncert]
      const sample = rows[0];
      const hasHeader = isNaN(Number(sample[1]));
      const body = hasHeader ? rows.slice(1) : rows;
      const parsed: Layer[] = body
        .filter((r) => r.length >= 3 && r[0])
        .map((r) => ({
          id: uid(),
          name: r[0],
          topTwt: Number(r[1]),
          velocity: Number(r[2]),
          uncertaintyPct: r[3] ? Number(r[3]) : 5,
          color: LITHOLOGY_PRESETS.find((p) => p.name.toLowerCase() === r[0].toLowerCase())?.color ?? "#94a3b8",
        }))
        .filter((l) => Number.isFinite(l.topTwt) && Number.isFinite(l.velocity));
      if (!parsed.length) throw new Error("No valid rows");
      setLayers(parsed);
      toast.success(`Imported ${parsed.length} layers`);
    } catch (err) {
      toast.error("CSV format: name,twt_ms,velocity_ms,[uncert_pct]");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const exportCsv = () => {
    const head = "layer,top_twt_ms,interval_velocity_mps,depth_m,thickness_m,depth_error_m,depth_error_pct\n";
    const body = horizons
      .map(
        (h) =>
          `${h.name},${h.twt},${h.velocity.toFixed(1)},${h.depth.toFixed(2)},${h.thickness.toFixed(2)},${h.depthErrorM.toFixed(2)},${h.depthErrorPct.toFixed(2)}`,
      )
      .join("\n");
    downloadBlob(head + body, "depth_profile.csv", "text/csv");
  };

  const exportContainerAsPng = (selector: string, filename: string, label: string) => {
    const container = document.querySelector(selector);
    if (!container) return toast.error(`${label} not ready`);
    const svgs = Array.from(container.querySelectorAll("svg")) as SVGSVGElement[];
    if (!svgs.length) return toast.error(`${label} not ready`);

    // Compute bounding box across all SVGs (in CSS px)
    const rects = svgs.map((s) => s.getBoundingClientRect());
    const minX = Math.min(...rects.map((r) => r.left));
    const minY = Math.min(...rects.map((r) => r.top));
    const maxX = Math.max(...rects.map((r) => r.right));
    const maxY = Math.max(...rects.map((r) => r.bottom));
    const cssWidth = Math.max(1, Math.round(maxX - minX));
    const cssHeight = Math.max(1, Math.round(maxY - minY));

    const scale = Math.max(1, exportDpi / 96);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(cssWidth * scale);
    canvas.height = Math.round(cssHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return toast.error("Canvas not supported");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const drawOne = (svg: SVGSVGElement) =>
      new Promise<void>((resolve, reject) => {
        const rect = svg.getBoundingClientRect();
        const w = Math.max(1, Math.round(rect.width));
        const h = Math.max(1, Math.round(rect.height));
        const clone = svg.cloneNode(true) as SVGSVGElement;
        clone.setAttribute("width", String(w));
        clone.setAttribute("height", String(h));
        clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
        const xml = new XMLSerializer().serializeToString(clone);
        const blob = new Blob([`<?xml version="1.0" standalone="no"?>\n${xml}`], {
          type: "image/svg+xml;charset=utf-8",
        });
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.onload = () => {
          const dx = (rect.left - minX) * scale;
          const dy = (rect.top - minY) * scale;
          ctx.drawImage(img, dx, dy, w * scale, h * scale);
          URL.revokeObjectURL(url);
          resolve();
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          reject(new Error("img load failed"));
        };
        img.src = url;
      });

    Promise.all(svgs.map(drawOne))
      .then(() => {
        canvas.toBlob((blob) => {
          if (!blob) return toast.error("PNG export failed");
          const pngUrl = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = pngUrl;
          a.download = filename;
          a.click();
          URL.revokeObjectURL(pngUrl);
          toast.success(`PNG exported (${exportDpi} DPI)`);
        }, "image/png");
      })
      .catch(() => toast.error("Failed to render PNG"));
  };

  const exportTwtDepthPng = () =>
    exportContainerAsPng("[data-export-twt-depth]", "twt_depth_function.png", "TWT–Depth chart");

  const applyDix = () => {
    const derived = buildDixLayers(rmsText);
    if (!derived.length) return toast.error("Need at least 2 TWT,Vrms rows");
    setLayers(derived);
    toast.success(`Derived ${derived.length} interval velocities via Dix`);
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto max-w-7xl px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="rounded-md bg-primary/10 p-2">
              <Waves className="size-5 text-primary" />
            </div>
            <div>
              <h1 className="text-lg font-semibold leading-tight">SeisDepth</h1>
              <p className="text-xs text-muted-foreground">TWT → Depth conversion for seismic profiles</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <input type="file" accept=".csv,text/csv" ref={fileRef} className="hidden" onChange={onImportCsv} />
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
              <Upload className="size-4" /> Import CSV
            </Button>
            <Button variant="outline" size="sm" onClick={exportCsv}>
              <Download className="size-4" /> CSV
            </Button>
            <Button variant="outline" size="sm" asChild>
              <a href="/documentation.html" target="_blank" rel="noopener noreferrer">
                Docs
              </a>
            </Button>
            <Button asChild variant="outline" size="sm">
              <a href="https://github.com/yasishzd29/seisdepth/issues">Feedback on GitHub</a>
            </Button>
            <SavedModels layers={layers} onLoad={(ls) => setLayers(ls.map((l) => ({ ...l, id: uid() })))} />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-6 grid gap-6 lg:grid-cols-[420px_1fr]">
        {/* Left: Controls */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle as="h2" className="text-base">Velocity model</CardTitle>
              <CardDescription>
                Define interval velocities from RMS velocity picks using the Dix equation.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <div className="rounded-md border bg-muted/30 p-3 space-y-1">
                  <p className="text-xs font-medium text-foreground">Dix interval-velocity equation</p>
                  <p className="font-mono text-xs leading-relaxed">
                    V<sub>int,i</sub> = √[(V<sub>rms,i</sub>²·t<sub>i</sub> − V<sub>rms,i−1</sub>²·t<sub>i−1</sub>) / (t
                    <sub>i</sub> − t<sub>i−1</sub>)]
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="rms-input" className="text-xs">
                    TWT (ms), V<sub>rms</sub> (m/s)
                  </Label>
                  <textarea
                    id="rms-input"
                    aria-label="TWT and RMS velocity pairs input"
                    className="w-full h-28 rounded-md border bg-background p-2 font-mono text-xs"
                    value={rmsText}
                    onChange={(e) => setRmsText(e.target.value)}
                  />
                  <Button size="sm" onClick={applyDix}>
                    Compute interval velocities
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <div>
                <CardTitle as="h2" className="text-base">Display range</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label className="text-xs">Max TWT (ms)</Label>
                <Input
                  type="number"
                  value={maxTwt}
                  min={500}
                  max={12000}
                  step={100}
                  onChange={(e) => setMaxTwt(Math.max(500, Math.min(12000, Number(e.target.value) || 5000)))}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Max depth: <span className="font-medium text-foreground">{maxDepth.toFixed(0)} m</span>
              </p>
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label htmlFor="profile-labels" className="text-xs">
                    Profile layer labels
                  </Label>
                  <Switch id="profile-labels" checked={showProfileLabels} onCheckedChange={setShowProfileLabels} />
                </div>
                <div className="flex items-center justify-between">
                  <Label htmlFor="function-labels" className="text-xs">
                    TWT–Depth function labels
                  </Label>
                  <Switch id="function-labels" checked={showFunctionLabels} onCheckedChange={setShowFunctionLabels} />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <CardTitle as="h2" className="text-base">Layers ({layers.length})</CardTitle>
              <Button size="sm" variant="outline" onClick={addLayer}>
                <Plus className="size-4" /> Add
              </Button>
            </CardHeader>
            <CardContent className="space-y-3 max-h-[520px] overflow-y-auto">
              {layers.map((l) => (
                <div key={l.id} className="rounded-md border p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="size-4 rounded-sm shrink-0 border" style={{ background: l.color }} />
                    <Input
                      value={l.name}
                      onChange={(e) => updateLayer(l.id, { name: e.target.value })}
                      className="h-8"
                    />
                    <Button variant="ghost" size="icon" className="size-8" onClick={() => removeLayer(l.id)} aria-label={`Delete layer ${l.name}`}>
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                  <Select onValueChange={(v) => applyPreset(l.id, v)}>
                    <SelectTrigger className="h-8">
                      <SelectValue placeholder="Apply lithology preset…" />
                    </SelectTrigger>
                    <SelectContent>
                      {(["Unconsolidated", "Sedimentary", "Igneous/Metamorphic"] as const).map((cat) => (
                        <SelectGroup key={cat}>
                          <SelectLabel>{cat}</SelectLabel>
                          {LITHOLOGY_PRESETS.filter((p) => p.category === cat).map((p) => (
                            <SelectItem key={p.name} value={p.name}>
                              {p.name} <span className="text-muted-foreground">({p.velocity} m/s)</span>
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      ))}
                    </SelectContent>
                  </Select>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <Label className="text-[10px] text-muted-foreground">Top TWT (ms)</Label>
                      <Input
                        type="number"
                        className="h-8"
                        value={l.topTwt}
                        onChange={(e) => updateLayer(l.id, { topTwt: Number(e.target.value) })}
                      />
                    </div>
                    <div>
                      <Label className="text-[10px] text-muted-foreground">V (m/s)</Label>
                      <Input
                        type="number"
                        className="h-8"
                        value={l.velocity}
                        onChange={(e) => updateLayer(l.id, { velocity: Number(e.target.value) })}
                      />
                    </div>
                    <div>
                      <Label className="text-[10px] text-muted-foreground">±V (%)</Label>
                      <Input
                        type="number"
                        className="h-8"
                        value={l.uncertaintyPct ?? 5}
                        onChange={(e) => updateLayer(l.id, { uncertaintyPct: Number(e.target.value) })}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        {/* Right: Visualization + table */}
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4" data-export-svg>
            <ProfileChart
              title="Time domain"
              yLabel="TWT (ms)"
              yMax={maxTwt}
              horizons={horizons}
              curve={curve.map((p) => ({ x: 0, y: p.twt }))}
              accessor="twt"
              showLabels={showProfileLabels}
            />
            <ProfileChart
              title="Depth domain"
              yLabel="Depth (m)"
              yMax={maxDepth * 1.02 || 100}
              horizons={horizons}
              curve={curve.map((p) => ({ x: 0, y: p.depth }))}
              accessor="depth"
              showLabels={showProfileLabels}
            />
          </div>

          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <CardTitle as="h2" className="text-base">TWT–Depth function</CardTitle>
                  <CardDescription>Cumulative depth at each TWT step (one-way depth model).</CardDescription>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Select value={String(exportDpi)} onValueChange={(v) => setExportDpi(Number(v))}>
                    <SelectTrigger className="h-9 w-[110px]" aria-label="PNG export DPI">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="96">96 DPI (web)</SelectItem>
                      <SelectItem value="150">150 DPI</SelectItem>
                      <SelectItem value="300">300 DPI (print)</SelectItem>
                      <SelectItem value="600">600 DPI</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button variant="outline" size="sm" onClick={exportTwtDepthPng}>
                    <Download className="size-4" /> PNG
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                  <Switch id="ref-lines" checked={showReferenceLines} onCheckedChange={setShowReferenceLines} />
                  <Label htmlFor="ref-lines" className="text-xs">
                    Reference lines
                  </Label>
                </div>
                <div className="flex items-center gap-2">
                  <Switch id="func-labels" checked={showFunctionLabels} onCheckedChange={setShowFunctionLabels} />
                  <Label htmlFor="func-labels" className="text-xs">
                    Layer labels
                  </Label>
                </div>
              </div>
              <div className="h-64" data-export-twt-depth>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={curve} margin={{ top: 32, right: 16, bottom: 24, left: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis
                      dataKey="twt"
                      tick={{ fontSize: 11 }}
                      label={{ value: "TWT (ms)", position: "insideBottom", offset: -8, fontSize: 12 }}
                    />
                    <YAxis
                      dataKey="depth"
                      reversed
                      tick={{ fontSize: 11 }}
                      label={{ value: "Depth (m)", angle: -90, position: "insideLeft", fontSize: 12 }}
                    />
                    <Tooltip formatter={(v: number) => v.toFixed(1)} />
                    <Line type="monotone" dataKey="depth" stroke="#0ea5e9" dot={false} strokeWidth={2} />
                    {showReferenceLines &&
                      horizons.map((h) => (
                        <ReferenceLine
                          key={h.name}
                          x={h.twt}
                          stroke={h.color}
                          strokeDasharray="4 3"
                          label={
                            showFunctionLabels
                              ? { value: h.name, fontSize: 10, fill: h.color, position: "top" }
                              : undefined
                          }
                        />
                      ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle as="h2" className="text-base">Converted horizons</CardTitle>
              <CardDescription>Per-layer depths with propagated uncertainty.</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Layer</TableHead>
                    <TableHead className="text-right">TWT (ms)</TableHead>
                    <TableHead className="text-right">V (m/s)</TableHead>
                    <TableHead className="text-right">Thickness (m)</TableHead>
                    <TableHead className="text-right">Depth (m)</TableHead>
                    <TableHead className="text-right">± (m)</TableHead>
                    <TableHead className="text-right">Error %</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {horizons.map((h) => (
                    <TableRow key={h.name + h.twt}>
                      <TableCell className="flex items-center gap-2">
                        <div className="size-3 rounded-sm" style={{ background: h.color }} /> {h.name}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{h.twt.toFixed(0)}</TableCell>
                      <TableCell className="text-right tabular-nums">{h.velocity.toFixed(0)}</TableCell>
                      <TableCell className="text-right tabular-nums">{h.thickness.toFixed(1)}</TableCell>
                      <TableCell className="text-right tabular-nums font-medium">{h.depth.toFixed(1)}</TableCell>
                      <TableCell className="text-right tabular-nums">±{h.depthErrorM.toFixed(1)}</TableCell>
                      <TableCell className="text-right tabular-nums">{h.depthErrorPct.toFixed(1)}%</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      </main>
      <footer className="mx-auto max-w-7xl px-6 py-6 text-xs text-muted-foreground">
        Conversion: z<sub>i</sub> = z<sub>i−1</sub> + V<sub>i</sub> · (TWT<sub>i</sub> − TWT<sub>i−1</sub>) / (2 ×
        1000). SEG-Y import/export is roadmap; CSV I/O is supported today.
      </footer>
    </div>
  );
}

function ProfileChart({
  title,
  yLabel,
  yMax,
  horizons,
  accessor,
  showLabels,
}: {
  title: string;
  yLabel: string;
  yMax: number;
  horizons: ReturnType<typeof convertLayers>;
  curve: { x: number; y: number }[];
  accessor: "twt" | "depth";
  showLabels: boolean;
}) {
  // Build stacked layer bands for the column visualization
  const bands = horizons.map((h, i) => {
    const next = horizons[i + 1];
    const top = h[accessor];
    const bottom = next ? next[accessor] : yMax;
    return { ...h, top, bottom };
  });

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle as="h3" className="text-sm">{title}</CardTitle>
        <CardDescription className="text-xs">{yLabel}, increasing downward</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="relative h-[460px] rounded-md border bg-muted/30 overflow-hidden">
          {/* y axis ticks */}
          <div className="absolute inset-y-0 left-0 w-12 border-r bg-card flex flex-col justify-between py-2 text-[10px] text-muted-foreground">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="px-1 text-right tabular-nums">
                {((yMax / 5) * i).toFixed(0)}
              </div>
            ))}
          </div>
          {/* Column */}
          <div className="absolute inset-y-0 left-12 right-0">
            {bands.map((b) => {
              const top = (b.top / yMax) * 100;
              const height = ((b.bottom - b.top) / yMax) * 100;
              if (height <= 0) return null;
              return (
                <div
                  key={b.name + b.top}
                  className="absolute left-0 right-0 border-t border-foreground/20 flex items-center px-3 text-xs font-medium"
                  style={{
                    top: `${top}%`,
                    height: `${height}%`,
                    background: b.color,
                    color: contrastText(b.color),
                  }}
                  title={`${b.name} — V=${b.velocity} m/s`}
                >
                  {showLabels && (
                    <span className="drop-shadow-sm truncate">
                      {b.name} · {b.velocity.toFixed(0)} m/s
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function contrastText(hex: string) {
  const h = hex.replace("#", "");
  if (h.length !== 6) return "#000";
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 150 ? "#0f172a" : "#f8fafc";
}

function downloadBlob(content: string, filename: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
