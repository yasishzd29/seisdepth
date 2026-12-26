import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, useRef } from "react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ReferenceDot, ResponsiveContainer } from "recharts";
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
import { CheckshotResiduals } from "@/components/CheckshotResiduals";
import { useProjectDraft } from "@/lib/use-project-draft";
import { SavedModels } from "@/components/SavedModels";
import { LITHOLOGY_PRESETS } from "@/lib/lithology";
import { type Layer, convertLayers, buildTwtDepthCurve, dixIntervalVelocities, checkshotIntervals, type CheckshotPick } from "@/lib/twt-depth";

import { parsePicks, layerSchema, type SeisDepthProject } from "@/lib/project";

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

const layerColors = ["#2563eb", "#b45309", "#0f766e", "#7c3aed", "#be185d", "#475569"];

const intervalLayers = (intervals: { topTwt: number; vint: number }[], uncertaintyPct: number): Layer[] =>
  intervals.map(({ topTwt, vint }, i) => ({
    id: uid(),
    name: `Layer ${i + 1}`,
    topTwt,
    velocity: vint,
    color: layerColors[i % layerColors.length],
    uncertaintyPct,
  }));

const buildDixLayers = (text: string): Layer[] => {
  const picks = parsePicks(text, "rms").map(({ twt, value }) => ({ twt, vrms: value }));
  const intervals = dixIntervalVelocities(picks);
  // A pick at zero contributes no energy. The first interval already starts there.
  return intervalLayers(picks[0].twt === 0 ? intervals.slice(1) : intervals, 8);
};

const csvCell = (value: string) => {
  const singleLine = value.replace(/[\r\n]+/g, " ");
  const safe = /^[\s]*[=+@\-]/.test(singleLine) ? `'${singleLine}` : singleLine;
  return `"${safe.replaceAll('"', '""')}"`;
};

function Index() {
  const [layers, setLayers] = useState<Layer[]>(() => buildDixLayers(DEFAULT_RMS_TEXT));
  const [maxTwt, setMaxTwt] = useState(5000);
  const [rmsText, setRmsText] = useState(DEFAULT_RMS_TEXT);
  const [showProfileLabels, setShowProfileLabels] = useState(true);
  const [showReferenceLines, setShowReferenceLines] = useState(true);
  const [showFunctionLabels, setShowFunctionLabels] = useState(true);
  const [exportDpi, setExportDpi] = useState<SeisDepthProject["exportDpi"]>(300);
  const [rmsError, setRmsError] = useState("");
  const [checkshotText, setCheckshotText] = useState("");
  const [checkshotError, setCheckshotError] = useState("");
  const [checkshots, setCheckshots] = useState<CheckshotPick[]>([]);
  const [validationText, setValidationText] = useState("");
  const [validationError, setValidationError] = useState("");
  const [validationPicks, setValidationPicks] = useState<CheckshotPick[]>([]);
  const [fittedCheckshots, setFittedCheckshots] = useState<CheckshotPick[]>([]);
  const [scenarioPct, setScenarioPct] = useState(10);
  const [showScenarios, setShowScenarios] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const horizons = useMemo(() => convertLayers(layers), [layers]);
  const curve = useMemo(() => buildTwtDepthCurve(layers, maxTwt, 10), [layers, maxTwt]);
  const scenarioFraction = scenarioPct / 100;
  const comparingScenarios = showScenarios && layers.length > 0;
  // With fixed TWT boundaries, scaling every interval velocity scales depth by the same factor.
  const chartData = useMemo(() => comparingScenarios
    ? curve.map((point) => ({
        ...point,
        lowDepth: point.depth * (1 - scenarioFraction),
        highDepth: point.depth * (1 + scenarioFraction),
      }))
    : curve, [curve, comparingScenarios, scenarioFraction]);
  const project: SeisDepthProject = {
    version: 2, layers, rmsText, checkshotText, validationText, fittedCheckshots,
    maxTwt, showProfileLabels, showReferenceLines, showFunctionLabels, exportDpi,
    scenarioPct, showScenarios,
  };
  const draft = useProjectDraft(project);
  const showingFit = fittedCheckshots.length > 0;
  const showingComparison = checkshots.length > 0 && (
    checkshots.length !== fittedCheckshots.length ||
    checkshots.some((pick, index) => pick.twt !== fittedCheckshots[index].twt || pick.depth !== fittedCheckshots[index].depth)
  );
  const active = horizons.find((h) => h.id === (hoveredId ?? selectedId));
  const selectHorizon = (id: string) => setSelectedId((previous) => previous === id ? null : id);
  const maxDepth = curve.length ? curve[curve.length - 1].depth : 0;

  const updateLayer = (id: string, patch: Partial<Layer>) => {
    const next = layers.map((layer) => layer.id === id ? { ...layer, ...patch } : layer);
    if (!next.every((layer) => layerSchema.safeParse(layer).success)) {
      toast.error("Use a non-negative time and uncertainty, and a positive velocity.");
      return;
    }
    setLayers(next);
  };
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
    try {
      const text = await f.text();
      const rows = text.trim().split(/\r?\n/).filter((row) => row.trim()).map((row) => {
        if (!row.includes('"')) return row.split(/[,;\t]/).map((cell) => cell.trim());
        return (row.match(/"(?:[^"]|"")*"(?=,|$)|[^,]+|(?<=,)(?=,|$)/g) ?? [])
          .map((cell) => cell.startsWith('"') ? cell.slice(1, -1).replaceAll('""', '"') : cell.trim());
      });
      const header = rows[0] ?? [];
      const hasHeader = /^(name|layer)$/i.test(header[0] ?? "") && !Number.isFinite(Number(header[1]));
      const body = hasHeader ? rows.slice(1) : rows;
      const uncertaintyColumn = header.indexOf("interval_uncertainty_pct");
      const resultsCsv = header.includes("depth_m");
      const parsed = body.map((row, i): Layer => {
        const [name, time, velocity] = row;
        const uncertainty = row[uncertaintyColumn >= 0 ? uncertaintyColumn : resultsCsv ? -1 : 3];
        const candidate = {
          id: uid(),
          name,
          topTwt: time ? Number(time) : NaN,
          velocity: velocity ? Number(velocity) : NaN,
          uncertaintyPct: uncertainty ? Number(uncertainty) : 5,
          color: LITHOLOGY_PRESETS.find((preset) => preset.name.toLowerCase() === name?.toLowerCase())?.color ?? "#94a3b8",
        };
        if (!name || !layerSchema.safeParse(candidate).success) {
          throw new Error(`CSV row ${i + (hasHeader ? 2 : 1)}: check the layer name, TWT, velocity and uncertainty.`);
        }
        return candidate;
      });
      if (!parsed.length) throw new Error("CSV contains no layers.");
      setLayers(parsed);
      setFittedCheckshots([]);
      toast.success(`Imported ${parsed.length} layers`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not read the CSV.");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const exportCsv = () => {
    const head = "layer,top_twt_ms,interval_velocity_mps,depth_m,thickness_m,depth_error_m,depth_error_pct,interval_uncertainty_pct,depth_convention,uncertainty_method\n";
    const byId = new Map(layers.map((layer) => [layer.id, layer]));
    const body = horizons.map((h) => [
      csvCell(h.name), h.twt, h.velocity, h.depth.toFixed(2), h.thickness.toFixed(2),
      h.depthErrorM.toFixed(2), h.depthErrorPct.toFixed(2), byId.get(h.id)?.uncertaintyPct ?? 5,
      csvCell("One-way depth from layered interval velocity; thickness = V × ΔTWT / 2000"),
      csvCell("Linear sum of interval thickness × fractional velocity uncertainty"),
    ].join(",")).join("\n");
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
    try {
      const derived = buildDixLayers(rmsText);
      setLayers(derived);
      setFittedCheckshots([]);
      setRmsError("");
      toast.success(`Derived ${derived.length} interval velocities via Dix`);
    } catch (error) {
      setRmsError(error instanceof Error ? error.message : "Invalid RMS picks.");
    }
  };

  const readCheckshots = (text: string, minimum = 2): CheckshotPick[] =>
    parsePicks(text, "checkshot", minimum).map(({ twt, value }) => ({ twt, depth: value }));

  const readValidation = (text: string, fit: CheckshotPick[]) => {
    const picks = text.trim() ? readCheckshots(text, 1) : [];
    const fitTimes = new Set(fit.map(({ twt }) => twt));
    const overlap = picks.find(({ twt }) => fitTimes.has(twt));
    if (overlap) throw new Error(`The ${overlap.twt} ms pick is already used for calibration. Hold out a different pick.`);
    return picks;
  };

  const evaluateValidation = () => {
    try {
      if (!validationText.trim()) throw new Error("Enter at least one validation pick.");
      setValidationPicks(readValidation(validationText, fittedCheckshots));
      setValidationError("");
    } catch (error) {
      setValidationPicks([]);
      setValidationError(error instanceof Error ? error.message : "Invalid validation picks.");
    }
  };

  const applyCheckshots = (calibrate: boolean) => {
    try {
      const picks = readCheckshots(checkshotText);
      if (calibrate) {
        if (picks[0].twt !== 0 || picks[0].depth !== 0) {
          throw new Error("For calibration, start with 0 ms, 0 m at the model datum.");
        }
        const intervals = checkshotIntervals(picks);
        if (intervals.some(({ vint }) => !Number.isFinite(vint) || vint <= 0)) {
          throw new Error("Checkshots produced an invalid interval velocity.");
        }
        let heldOut: CheckshotPick[];
        try {
          heldOut = readValidation(validationText, picks);
        } catch (error) {
          setValidationPicks([]);
          setValidationError(error instanceof Error ? error.message : "Invalid validation picks.");
          return;
        }
        setLayers(intervalLayers(intervals, 5));
        setFittedCheckshots(picks);
        setValidationPicks(heldOut);
        setValidationError("");
      }
      setCheckshots(picks);
      setCheckshotError("");
    } catch (error) {
      setCheckshotError(error instanceof Error ? error.message : "Invalid checkshots.");
    }
  };

  const importProject = (project: SeisDepthProject) => {
    setLayers(project.layers.map((layer) => ({ ...layer, id: uid() })));
    setRmsText(project.rmsText);
    setCheckshotText(project.checkshotText);
    setValidationText(project.validationText ?? "");
    setFittedCheckshots(project.fittedCheckshots ?? []);
    setScenarioPct(project.scenarioPct ?? 10);
    setShowScenarios(project.showScenarios ?? false);
    try {
      setValidationPicks(readValidation(project.validationText ?? "", project.fittedCheckshots ?? []));
      setValidationError("");
    } catch (error) {
      setValidationPicks([]);
      setValidationError(error instanceof Error ? error.message : "Invalid validation picks.");
    }
    setMaxTwt(project.maxTwt);
    setShowProfileLabels(project.showProfileLabels);
    setShowReferenceLines(project.showReferenceLines);
    setShowFunctionLabels(project.showFunctionLabels);
    setExportDpi(project.exportDpi);
    setRmsError("");
    setCheckshotError("");
    try {
      setCheckshots(project.checkshotText.trim() ? readCheckshots(project.checkshotText) : []);
    } catch (error) {
      setCheckshots([]);
      setCheckshotError(error instanceof Error ? error.message : "Invalid checkshots.");
    }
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
            <SavedModels
              layers={layers}
              onLoad={(ls) => { setLayers(ls.map((l) => ({ ...l, id: uid() }))); setFittedCheckshots([]); }}
              project={project}
              onImportProject={(imported) => { importProject(imported); draft.accept(); }}
            />
          </div>
        </div>
      </header>

      {draft.recovery && (
        <aside className="mx-auto max-w-7xl px-6 pt-4">
          <div className="flex flex-wrap items-center gap-3 rounded-md border bg-card p-3 text-sm">
            <p className="flex-1">An autosaved project is available in this browser.</p>
            <Button size="sm" onClick={() => {
              if (draft.recovery) importProject(draft.recovery);
              draft.accept();
            }}>Restore Draft</Button>
            <Button size="sm" variant="outline" onClick={draft.dismiss}>Discard Draft</Button>
          </div>
        </aside>
      )}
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
                    onChange={(e) => { setRmsText(e.target.value); setRmsError(""); }}
                    aria-invalid={Boolean(rmsError)}
                    aria-describedby={rmsError ? "rms-error" : undefined}
                  />
                  {rmsError && <p id="rms-error" role="alert" className="text-sm text-destructive">{rmsError}</p>}
                  <Button size="sm" onClick={applyDix}>
                    Compute interval velocities
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle as="h2" className="text-base">Well checkshots</CardTitle>
              <CardDescription>Compare observed depths with the current model or derive velocities between picks.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Label htmlFor="checkshot-input" className="text-xs">TWT (ms), observed depth (m)</Label>
              <textarea
                id="checkshot-input"
                className="w-full h-24 rounded-md border bg-background p-2 font-mono text-xs"
                placeholder={"0,0\n800,600\n1600,1450"}
                value={checkshotText}
                onChange={(e) => { setCheckshotText(e.target.value); setCheckshots([]); setCheckshotError(""); }}
                aria-invalid={Boolean(checkshotError)}
                aria-describedby={checkshotError ? "checkshot-error" : undefined}
              />
              {checkshotError && <p id="checkshot-error" role="alert" className="text-sm text-destructive">{checkshotError}</p>}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => applyCheckshots(false)}>Compare depths</Button>
                <Button size="sm" onClick={() => applyCheckshots(true)}>Replace layers</Button>
              </div>
              <div className="space-y-2 border-t pt-3">
                <Label htmlFor="validation-input" className="text-xs">Held-out picks (TWT ms, observed depth m)</Label>
                <p className="text-xs text-muted-foreground">Enter picks reserved for validation. Only picks in the upper field can determine layer velocities.</p>
                <textarea id="validation-input" className="w-full h-20 rounded-md border bg-background p-2 font-mono text-xs"
                  value={validationText} placeholder={"400,320\n1200,1100"}
                  onChange={(e) => { setValidationText(e.target.value); setValidationPicks([]); setValidationError(""); }}
                  aria-invalid={Boolean(validationError)} aria-describedby={validationError ? "validation-error" : undefined} />
                {validationError && <p id="validation-error" role="alert" className="text-sm text-destructive">{validationError}</p>}
                <Button size="sm" variant="outline" onClick={evaluateValidation}>Evaluate Held-out Picks</Button>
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
          <div className="rounded-md border bg-card px-4 py-3 text-sm" aria-label="Horizon inspector">
            {active ? (
              <>
                <p className="font-semibold">{active.name}</p>
                <p className="text-muted-foreground tabular-nums">
                  {active.twt} ms TWT · {active.depth.toFixed(1)} m depth · {active.velocity.toFixed(1)} m/s below top ·{" "}
                  {active.thickness.toFixed(1)} m to top · ±{active.depthErrorM.toFixed(1)} m ({active.depthErrorPct.toFixed(1)}%)
                </p>
              </>
            ) : <p className="text-muted-foreground">Select a layer in a profile or the results table to inspect its horizon.</p>}
          </div>
          <div className="grid grid-cols-2 gap-4" data-export-svg>
            <ProfileChart
              title="Time domain"
              yLabel="TWT (ms)"
              yMax={maxTwt}
              horizons={horizons}
              activeId={active?.id} onHover={setHoveredId} onSelect={selectHorizon} selectedId={selectedId}
              accessor="twt"
              showLabels={showProfileLabels}
            />
            <ProfileChart
              title="Depth domain"
              yLabel="Depth (m)"
              yMax={maxDepth * 1.02 || 100}
              horizons={horizons}
              activeId={active?.id} onHover={setHoveredId} onSelect={selectHorizon} selectedId={selectedId}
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
                  <Select value={String(exportDpi)} onValueChange={(v) => setExportDpi(Number(v) as SeisDepthProject["exportDpi"])}>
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
              <div className="flex flex-wrap items-center gap-3 border-t pt-3">
                <Switch id="velocity-scenarios" checked={showScenarios} onCheckedChange={setShowScenarios} />
                <Label htmlFor="velocity-scenarios">Compare velocity scenarios</Label>
                {showScenarios && (
                  <div className="space-y-1">
                    <Label htmlFor="scenario-pct" className="text-sm">Velocity variation ±{scenarioPct}%</Label>
                    <Input id="scenario-pct" aria-label="Velocity variation percent" type="range"
                      min={1} max={99} step={1} value={scenarioPct}
                      onChange={(e) => setScenarioPct(Number(e.target.value))} />
                  </div>
                )}
              </div>
              {comparingScenarios && <p className="text-xs text-muted-foreground">Low and high scale all interval velocities by ±{scenarioPct}% at fixed TWT. These are sensitivity scenarios.</p>}
              <div className="h-64" data-export-twt-depth>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 32, right: 16, bottom: 24, left: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis
                      dataKey="twt"
                      type="number"
                      domain={[0, maxTwt]}
                      tick={{ fontSize: 11 }}
                      label={{ value: "TWT (ms)", position: "insideBottom", offset: -8, fontSize: 12 }}
                    />
                    <YAxis
                      reversed
                      tick={{ fontSize: 11 }}
                      label={{ value: "Depth (m)", angle: -90, position: "insideLeft", fontSize: 12 }}
                    />
                    <Tooltip formatter={(v: number) => v.toFixed(1)} />
                    <Line type="linear" dataKey="depth" name="Base depth (m)" stroke="#0ea5e9" dot={false} strokeWidth={2} />
                    {comparingScenarios && (
                      <Line type="linear" dataKey="lowDepth" name="Low-velocity depth (m)" stroke="#0f766e" strokeDasharray="5 3" dot={false} isAnimationActive={false} />
                    )}
                    {comparingScenarios && (
                      <Line type="linear" dataKey="highDepth" name="High-velocity depth (m)" stroke="#b45309" strokeDasharray="3 3" dot={false} isAnimationActive={false} />
                    )}
                    {showReferenceLines &&
                      horizons.map((h) => (
                        <ReferenceLine
                          key={h.id}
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
                    {active && <ReferenceDot x={active.twt} y={active.depth} r={6} fill="white" stroke={active.color} strokeWidth={3} />}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          {showingFit && (
            <CheckshotResiduals title="Calibration-pick residuals" picks={fittedCheckshots} horizons={horizons} />
          )}
          {showingComparison && (
            <CheckshotResiduals title="Checkshot residuals" picks={checkshots} horizons={horizons} />
          )}
          {validationPicks.length > 0 && (
            <CheckshotResiduals title="Held-out checkshot validation" picks={validationPicks}
              horizons={horizons} fitEnd={fittedCheckshots.at(-1)?.twt} />
          )}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle as="h2" className="text-base">Converted horizons</CardTitle>
              <CardDescription>Select a layer to highlight its horizon across the plots.</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Layer</TableHead>
                    <TableHead className="text-right">TWT (ms)</TableHead>
                    <TableHead className="text-right">V below top (m/s)</TableHead>
                    <TableHead className="text-right">Thickness to top (m)</TableHead>
                    <TableHead className="text-right">Depth (m)</TableHead>
                    <TableHead className="text-right">± (m)</TableHead>
                    <TableHead className="text-right">Error %</TableHead>
                    {comparingScenarios && <TableHead className="text-right">Low / high depth (m)</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {horizons.map((h) => (
                    <TableRow key={h.id} data-state={active?.id === h.id ? "selected" : undefined}
                      onMouseEnter={() => setHoveredId(h.id)} onMouseLeave={() => setHoveredId(null)}>
                      <TableCell>
                        <button type="button" className="flex items-center gap-2 text-left underline-offset-2 hover:underline"
                          onClick={() => selectHorizon(h.id)} onFocus={() => setHoveredId(h.id)}
                          onBlur={() => setHoveredId(null)} aria-pressed={selectedId === h.id}>
                          <span className="size-3 shrink-0 rounded-sm" style={{ background: h.color }} />
                          {h.name}
                        </button>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{h.twt.toFixed(0)}</TableCell>
                      <TableCell className="text-right tabular-nums">{h.velocity.toFixed(0)}</TableCell>
                      <TableCell className="text-right tabular-nums">{h.thickness.toFixed(1)}</TableCell>
                      <TableCell className="text-right tabular-nums font-medium">{h.depth.toFixed(1)}</TableCell>
                      <TableCell className="text-right tabular-nums">±{h.depthErrorM.toFixed(1)}</TableCell>
                      <TableCell className="text-right tabular-nums">{h.depthErrorPct.toFixed(1)}%</TableCell>
                      {comparingScenarios && <TableCell className="text-right tabular-nums">
                        {(h.depth * (1 - scenarioFraction)).toFixed(1)} / {(h.depth * (1 + scenarioFraction)).toFixed(1)}
                        <span className="block text-xs text-muted-foreground">Δ ±{(h.depth * scenarioFraction).toFixed(1)} m</span>
                      </TableCell>}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      </main>
      <footer className="mx-auto max-w-7xl px-6 py-6 text-xs text-muted-foreground">
        {draft.status && <p className="mb-2" role="status">{draft.status === "saved"
          ? "Draft autosaved in this browser."
          : "Browser autosave is unavailable. Use Save Project File to keep a copy."}</p>}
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
  activeId,
  selectedId,
  onHover,
  onSelect,
}: {
  title: string;
  yLabel: string;
  yMax: number;
  horizons: ReturnType<typeof convertLayers>;
  activeId?: string;
  selectedId: string | null;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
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
              const height = ((Math.min(b.bottom, yMax) - b.top) / yMax) * 100;
              if (height <= 0) return null;
              return (
                <button
                  type="button"
                  key={b.id}
                  aria-label={`Inspect ${b.name} in ${title}`}
                  aria-pressed={selectedId === b.id}
                  onClick={() => onSelect(b.id)}
                  onMouseEnter={() => onHover(b.id)}
                  onMouseLeave={() => onHover(null)}
                  onFocus={() => onHover(b.id)}
                  onBlur={() => onHover(null)}
                  className="absolute left-0 right-0 border-t border-foreground/20 flex items-center px-3 text-left text-xs font-medium"
                  style={{
                    top: `${top}%`,
                    height: `${height}%`,
                    background: b.color,
                    color: contrastText(b.color),
                    boxShadow: activeId === b.id ? "inset 0 0 0 3px currentColor" : undefined,
                  }}
                  title={`${b.name} — V=${b.velocity} m/s`}
                >
                  {showLabels && (
                    <span className="drop-shadow-sm truncate">
                      {b.name} · {b.velocity.toFixed(0)} m/s
                    </span>
                  )}
                </button>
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
