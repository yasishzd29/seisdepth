import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogTrigger,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FolderOpen, Save, Trash2, Download, Upload } from "lucide-react";
import { toast } from "sonner";
import { projectSchema, type SeisDepthProject } from "@/lib/project";
import type { Layer } from "@/lib/twt-depth";


type SavedModel = {
  id: string;
  name: string;
  description: string | null;
  layers: Layer[];
  updated_at: string;
};

type ProjectFilePicker = (options: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<FileSystemFileHandle>;

const storageKey = "seisdepth.saved-models.v1";

function readModels(): SavedModel[] {
  const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
  if (!Array.isArray(stored)) throw new Error("Invalid saved models");
  return stored;
}

type Props = {
  layers: Layer[];
  onLoad: (layers: Layer[]) => void;
  project: SeisDepthProject;
  onImportProject: (project: SeisDepthProject) => void;
};

export function SavedModels({ layers, onLoad, project, onImportProject }: Props) {
  const [open, setOpen] = useState(false);
  const [savingFile, setSavingFile] = useState(false);
  const [models, setModels] = useState<SavedModel[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [overwriteId, setOverwriteId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleOpen = (nextOpen: boolean) => {
    if (nextOpen) {
      try {
        setModels(readModels());
      } catch {
        toast.error("Could not read models saved in this browser");
      }
    }
    setOpen(nextOpen);
  };

  const writeModels = (nextModels: SavedModel[]) => {
    localStorage.setItem(storageKey, JSON.stringify(nextModels));
    setModels(nextModels);
  };

  const normalizeLayers = (raw: unknown[]): Layer[] => {
    return raw
      .filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null)
      .map((x, i) => ({
        id: `imported-${i}`,
        name: typeof x.name === "string" ? x.name : "Imported layer",
        topTwt: Number(x.topTwt),
        velocity: Number(x.velocity),
        color: typeof x.color === "string" ? x.color : "#94a3b8",
        uncertaintyPct: x.uncertaintyPct == null || !Number.isFinite(Number(x.uncertaintyPct)) ? 5 : Number(x.uncertaintyPct),
      }))
      .filter((l) => Number.isFinite(l.topTwt) && l.topTwt >= 0 && Number.isFinite(l.velocity) && l.velocity > 0 && (l.uncertaintyPct ?? 0) >= 0);
  };

  const saveProjectFile = async () => {
    const exportedAt = new Date().toISOString();
    const filename = `seisdepth_project_${exportedAt.slice(0, 10)}.json`;
    const blob = new Blob([JSON.stringify({ ...project, exportedAt }, null, 2)], {
      type: "application/json",
    });
    const picker = (window as Window & { showSaveFilePicker?: ProjectFilePicker }).showSaveFilePicker;
    if (picker) {
      setSavingFile(true);
      try {
        const handle = await picker.call(window, {
          suggestedName: filename,
          types: [{ description: "SeisDepth project", accept: { "application/json": [".json"] } }],
        });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        toast.success(`Saved ${handle.name}`);
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        // Embedded browsers can expose the picker but disallow opening it.
        if (!(error instanceof DOMException && error.name === "SecurityError")) {
          toast.error("Could not save the selected file. Check the folder permissions or choose another folder.");
          return;
        }
      } finally {
        setSavingFile(false);
      }
    }

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success("Project download started");
  };

  const importJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const text = await f.text();
      const parsed = JSON.parse(text);
      if (parsed?.version === 2) {
        const result = projectSchema.safeParse(parsed);
        if (!result.success) throw new Error("Invalid SeisDepth project file");
        onImportProject(result.data);
        toast.success("Project file opened");
        return;
      }
      const rawLayers = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.layers) ? parsed.layers : null;
      if (!Array.isArray(rawLayers) || rawLayers.length === 0) {
        throw new Error("File must contain an array of layers or an object with a layers array");
      }
      const imported = normalizeLayers(rawLayers);
      if (imported.length === 0) throw new Error("No valid layers found");
      onLoad(imported);
      toast.success(`Imported ${imported.length} layers from ${f.name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Invalid JSON file");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const save = () => {
    const modelName = name.trim();
    if (!modelName) return toast.error("Please enter a name");
    try {
      const currentModels = readModels();
      if (currentModels.some((model) => model.name === modelName && model.id !== overwriteId)) {
        return toast.error("A model with that name already exists");
      }
      const updatedModel: SavedModel = {
        id: overwriteId ?? crypto.randomUUID(),
        name: modelName,
        description: description.trim() || null,
        layers,
        updated_at: new Date().toISOString(),
      };
      writeModels([updatedModel, ...currentModels.filter((model) => model.id !== updatedModel.id)]);
      toast.success(overwriteId ? "Model updated" : "Model saved in this browser");
      setName("");
      setDescription("");
      setOverwriteId(null);
    } catch {
      toast.error("Could not save this model in your browser. Use Save Project File to keep a copy.");
    }
  };

  const load = (m: SavedModel) => {
    onLoad(m.layers);
    toast.success(`Loaded "${m.name}"`);
    setOpen(false);
  };

  const remove = (m: SavedModel) => {
    if (!confirm(`Delete "${m.name}"?`)) return;
    try {
      writeModels(readModels().filter((model) => model.id !== m.id));
      if (overwriteId === m.id) {
        setOverwriteId(null);
        setName("");
        setDescription("");
      }
      toast.success("Deleted");
    } catch {
      toast.error("Could not delete the saved model");
    }
  };

  return (
    <>
      <input type="file" accept=".json,application/json" ref={fileRef} className="hidden" onChange={importJson} />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={saveProjectFile} disabled={savingFile}>
          <Download className="size-4" /> Save Project File
        </Button>
        <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
          <Upload className="size-4" /> Open Project File
        </Button>
        <Dialog open={open} onOpenChange={handleOpen}>
          <DialogTrigger asChild>
            <Button variant="outline" size="sm">
              <FolderOpen className="size-4" /> My models
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Velocity models</DialogTitle>
              <DialogDescription>My models stores layers in this browser. Use Save Project File to keep the full project on your device.</DialogDescription>
            </DialogHeader>

            <Tabs defaultValue="load">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="load">Load</TabsTrigger>
                <TabsTrigger value="save">Save current</TabsTrigger>
              </TabsList>

              <TabsContent value="load" className="mt-4">
                {models.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-6 text-center">No saved models yet.</p>
                ) : (
                  <ul className="divide-y border rounded-md max-h-[360px] overflow-y-auto">
                    {models.map((m) => (
                      <li key={m.id} className="flex items-center gap-3 p-3">
                        <div className="flex-1 min-w-0">
                          <div className="font-medium truncate">{m.name}</div>
                          {m.description && <div className="text-xs text-muted-foreground truncate">{m.description}</div>}
                          <div className="text-xs text-muted-foreground">
                            {m.layers.length} layers · updated {new Date(m.updated_at).toLocaleString()}
                          </div>
                        </div>
                        <Button size="sm" variant="outline" onClick={() => {
                          setName(m.name); setDescription(m.description ?? ""); setOverwriteId(m.id);
                          toast.info(`"${m.name}" selected — switch to Save tab to overwrite`);
                        }}>
                          Overwrite
                        </Button>
                        <Button size="sm" onClick={() => load(m)}>Load</Button>
                        <Button size="icon" variant="ghost" onClick={() => remove(m)} aria-label="Delete">
                          <Trash2 className="size-4 text-destructive" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </TabsContent>

              <TabsContent value="save" className="mt-4 space-y-3">
                <div>
                  <Label htmlFor="mname">Name</Label>
                  <Input id="mname" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. North Sea Block 16" />
                </div>
                <div>
                  <Label htmlFor="mdesc">Description (optional)</Label>
                  <Textarea id="mdesc" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="Notes about this model…" />
                </div>
                <p className="text-xs text-muted-foreground">
                  Saving {layers.length} layers
                  {overwriteId && <> · overwriting existing model</>}
                </p>
                <DialogFooter>
                  {overwriteId && (
                    <Button variant="ghost" onClick={() => { setOverwriteId(null); setName(""); setDescription(""); }}>
                      New model instead
                    </Button>
                  )}
                  <Button onClick={save}>
                    <Save className="size-4" /> {overwriteId ? "Update" : "Save"}
                  </Button>
                </DialogFooter>
              </TabsContent>
            </Tabs>
          </DialogContent>
        </Dialog>
      </div>
    </>
  );
}
