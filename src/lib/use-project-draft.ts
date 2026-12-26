import { useEffect, useRef, useState } from "react";
import { projectSchema, type SeisDepthProject } from "@/lib/project";

const draftKey = "seisdepth.project-draft.v1";

export function useProjectDraft(project: SeisDepthProject) {
  const [recovery, setRecovery] = useState<SeisDepthProject | null>(null);
  const [checked, setChecked] = useState(false);
  const [status, setStatus] = useState<"saved" | "unavailable" | null>(null);
  const serializedProject = JSON.stringify(project);
  const lastSaved = useRef(serializedProject);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const parsed = projectSchema.safeParse(JSON.parse(raw));
        if (parsed.success) setRecovery(parsed.data);
      }
    } catch {
      setStatus("unavailable");
    }
    setChecked(true);
  }, []);

  useEffect(() => {
    if (!checked || recovery || serializedProject === lastSaved.current) return;
    try {
      localStorage.setItem(draftKey, serializedProject);
      lastSaved.current = serializedProject;
      setStatus("saved");
    } catch {
      setStatus("unavailable");
    }
  }, [checked, recovery, serializedProject]);

  const dismiss = () => {
    try {
      localStorage.removeItem(draftKey);
      setStatus(null);
    } catch {
      setStatus("unavailable");
    }
    setRecovery(null);
  };

  return { recovery, status, dismiss, accept: () => setRecovery(null) };
}
