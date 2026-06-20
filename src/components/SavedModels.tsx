import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogTrigger,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FolderOpen, Save, Trash2, Loader2, Download, Upload } from "lucide-react";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import type { Layer } from "@/lib/twt-depth";


type SavedModel = {
  id: string;
  name: string;
  description: string | null;
  layers: Layer[];
  updated_at: string;
};

type Props = {
  layers: Layer[];
  onLoad: (layers: Layer[]) => void;
};

export function SavedModels({ layers, onLoad }: Props) {
  const [open, setOpen] = useState(false);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [models, setModels] = useState<SavedModel[]>([]);
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [overwriteId, setOverwriteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setSignedIn(!!data.user));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      setSignedIn(!!session?.user);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const fetchModels = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("velocity_models")
      .select("id, name, description, layers, updated_at")
      .order("updated_at", { ascending: false });
    setLoading(false);
    if (error) return toast.error(error.message);
    setModels(((data ?? []) as unknown) as SavedModel[]);
  };

  useEffect(() => {
    if (open && signedIn) fetchModels();
  }, [open, signedIn]);

  const normalizeLayers = (raw: unknown[]): Layer[] => {
    return raw
      .filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null)
      .map((x, i) => ({
        id: `imported-${i}`,
        name: typeof x.name === "string" ? x.name : "Imported layer",
        topTwt: Number(x.topTwt),
        velocity: Number(x.velocity),
        color: typeof x.color === "string" ? x.color : "#94a3b8",
        uncertaintyPct: Number(x.uncertaintyPct) || 5,
      }))
      .filter((l) => Number.isFinite(l.topTwt) && Number.isFinite(l.velocity));
  };

  const exportJson = () => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      layers: JSON.parse(JSON.stringify(layers)),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `seisdepth_model_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Model exported as JSON");
  };

  const importJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const text = await f.text();
      const parsed = JSON.parse(text);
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

  const save = async () => {
    if (!name.trim()) return toast.error("Please enter a name");
    const { data: userRes } = await supabase.auth.getUser();
    if (!userRes.user) return toast.error("Not signed in");
    setSaving(true);
    const payload = {
      user_id: userRes.user.id,
      name: name.trim(),
      description: description.trim() || null,
      layers: JSON.parse(JSON.stringify(layers)),
    };
    const { error } = overwriteId
      ? await supabase.from("velocity_models").update(payload).eq("id", overwriteId)
      : await supabase.from("velocity_models").insert(payload);
    setSaving(false);
    if (error) {
      if (error.code === "23505") return toast.error("A model with that name already exists");
      return toast.error(error.message);
    }
    toast.success(overwriteId ? "Model updated" : "Model saved");
    setName(""); setDescription(""); setOverwriteId(null);
    fetchModels();
  };

  const load = (m: SavedModel) => {
    onLoad(m.layers);
    toast.success(`Loaded "${m.name}"`);
    setOpen(false);
  };

  const remove = async (m: SavedModel) => {
    if (!confirm(`Delete "${m.name}"?`)) return;
    const { error } = await supabase.from("velocity_models").delete().eq("id", m.id);
    if (error) return toast.error(error.message);
    toast.success("Deleted");
    fetchModels();
  };


  return (
    <>
      <input type="file" accept=".json,application/json" ref={fileRef} className="hidden" onChange={importJson} />
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={exportJson}>
          <Download className="size-4" /> Export JSON
        </Button>
        <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
          <Upload className="size-4" /> Import JSON
        </Button>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button variant="outline" size="sm">
              <FolderOpen className="size-4" /> My models
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Velocity models</DialogTitle>
              <DialogDescription>Save the current layered model to the cloud and reload it later.</DialogDescription>
            </DialogHeader>

            {signedIn === false ? (
              <div className="py-6 text-center space-y-3">
                <p className="text-sm text-muted-foreground">Sign in to save and load your velocity models.</p>
                <Button asChild><Link to="/auth">Sign in</Link></Button>
              </div>
            ) : (
              <Tabs defaultValue="load">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="load">Load</TabsTrigger>
                  <TabsTrigger value="save">Save current</TabsTrigger>
                </TabsList>

                <TabsContent value="load" className="mt-4">
                  {loading ? (
                    <div className="py-8 flex justify-center"><Loader2 className="animate-spin size-5 text-muted-foreground" /></div>
                  ) : models.length === 0 ? (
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
                    <Button onClick={save} disabled={saving}>
                      <Save className="size-4" /> {saving ? "Saving…" : overwriteId ? "Update" : "Save"}
                    </Button>
                  </DialogFooter>
                </TabsContent>
              </Tabs>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </>
  );
}
