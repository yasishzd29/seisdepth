export interface LithologyPreset {
  name: string;
  velocity: number; // m/s (typical)
  range: [number, number];
  category: "Unconsolidated" | "Sedimentary" | "Igneous/Metamorphic";
  color: string;
}

export const LITHOLOGY_PRESETS: LithologyPreset[] = [
  // Unconsolidated & near-surface (8)
  { name: "Seawater", velocity: 1500, range: [1480, 1530], category: "Unconsolidated", color: "#3b82f6" },
  { name: "Air / Weathered zone", velocity: 400, range: [330, 800], category: "Unconsolidated", color: "#e5e7eb" },
  { name: "Dry sand", velocity: 600, range: [400, 1200], category: "Unconsolidated", color: "#fde68a" },
  { name: "Wet sand", velocity: 1800, range: [1500, 2000], category: "Unconsolidated", color: "#fcd34d" },
  { name: "Clay (unconsolidated)", velocity: 1700, range: [1100, 2500], category: "Unconsolidated", color: "#a8a29e" },
  { name: "Soil", velocity: 500, range: [300, 900], category: "Unconsolidated", color: "#92400e" },
  { name: "Gravel", velocity: 1200, range: [800, 1800], category: "Unconsolidated", color: "#d6d3d1" },
  { name: "Unconsolidated sediment", velocity: 1800, range: [1500, 2200], category: "Unconsolidated", color: "#facc15" },
  // Sedimentary (10)
  { name: "Shale", velocity: 3500, range: [2500, 4500], category: "Sedimentary", color: "#6b7280" },
  { name: "Sandstone", velocity: 4000, range: [3000, 5500], category: "Sedimentary", color: "#f59e0b" },
  { name: "Limestone", velocity: 5500, range: [4000, 6500], category: "Sedimentary", color: "#0ea5e9" },
  { name: "Dolomite", velocity: 6000, range: [4500, 6800], category: "Sedimentary", color: "#06b6d4" },
  { name: "Chalk", velocity: 3200, range: [2300, 4500], category: "Sedimentary", color: "#f1f5f9" },
  { name: "Anhydrite", velocity: 6000, range: [5500, 6500], category: "Sedimentary", color: "#c084fc" },
  { name: "Salt (halite)", velocity: 4500, range: [4400, 4700], category: "Sedimentary", color: "#fb7185" },
  { name: "Coal", velocity: 2200, range: [1800, 2700], category: "Sedimentary", color: "#1f2937" },
  { name: "Siltstone", velocity: 3200, range: [2700, 4200], category: "Sedimentary", color: "#a16207" },
  { name: "Conglomerate", velocity: 3800, range: [2500, 5000], category: "Sedimentary", color: "#b45309" },
  // Igneous/Metamorphic (4)
  { name: "Basalt", velocity: 5500, range: [4500, 6500], category: "Igneous/Metamorphic", color: "#111827" },
  { name: "Granite (basement)", velocity: 5800, range: [5000, 6200], category: "Igneous/Metamorphic", color: "#be185d" },
  { name: "Gneiss", velocity: 5400, range: [4500, 6500], category: "Igneous/Metamorphic", color: "#7c3aed" },
  { name: "Marble", velocity: 5800, range: [5000, 6500], category: "Igneous/Metamorphic", color: "#e879f9" },
];
