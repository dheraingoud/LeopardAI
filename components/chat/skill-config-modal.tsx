"use client";

import { useRef, useState } from "react";
import { X, Plus, Trash2, Sparkles, Upload } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { SkillRegistryPanel } from "@/components/chat/skill-registry-panel";
import { skillSlug, type SkillConfig } from "@/lib/skill-config";
import { parseSkillFile, userSkillFrom } from "@/lib/skills/format";
import {
  subscribeSkills,
  getSkillsSnapshot,
  addUserSkill,
  setSkillEnabled,
  deleteUserSkill,
  updateSkillBody,
  resetSkillOverride,
  skillErrorMessage,
} from "@/lib/skill-store";
import { useSyncExternalStore } from "react";

type Props = {
  open: boolean;
  onClose: () => void;
};

/**
 * SkillConfigModal — the "+ → add skill" overlay. Same solid shell as
 * the MCP modal: list owned skills, add one by typing a body or picking a
 * .md/.json/.txt/.yaml/.yml file (content slurped into the body), toggle /
 * remove. Persisted in Convex; the injection path lands with the SDK
 * integration. Esc / backdrop / X close.
 */
export function SkillConfigModal({ open, onClose }: Props) {
  // Φ-skill-library — merged list (built-in skills + the user's own) from the
  // shared store. Library rows are non-removable but toggleable per-install.
  const skills = useSyncExternalStore(subscribeSkills, getSkillsSnapshot);
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [filename, setFilename] = useState<string | undefined>(undefined);
  const [formOpen, setFormOpen] = useState(false);
  const [browseOpen, setBrowseOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const canSave = name.trim().length > 0 && body.trim().length > 0;
  const preview = canSave ? userSkillFrom(name.trim(), body.trim()) : null;
  const builtin = skills.filter((s) => s.permanent);
  const mine = skills.filter((s) => !s.permanent);

  const resetForm = () => {
    setName("");
    setBody("");
    setFilename(undefined);
  };

  const failed = (err: unknown) => setError(skillErrorMessage(err));

  const addSkill = async () => {
    if (!canSave) return;
    setError(null);
    try {
      await addUserSkill(name.trim(), body.trim());
      resetForm();
      setFormOpen(false);
    } catch (err) {
      failed(err);
    }
  };

  const toggleSkill = (id: string) => {
    const target = skills.find((s) => s.id === id);
    if (!target) return;
    setError(null);
    setSkillEnabled(id, !target.enabled).catch(failed);
  };

  const removeSkill = (id: string) => {
    if (skills.find((s) => s.id === id)?.permanent) return; // permanent — not removable
    deleteUserSkill(id).catch(failed);
  };

  const onPickFile = (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? "");
      const parsed = parseSkillFile(text);
      if (parsed.ok) setName(parsed.skill.title);
      else if (!name.trim()) setName(f.name.replace(/\.[^.]+$/, ""));
      setBody(text);
      setFilename(f.name);
      if (fileRef.current) fileRef.current.value = "";
    };
    reader.readAsText(f, "utf-8");
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className={cn(
          "top-[12vh] w-[calc(100vw-2rem)] sm:w-[70vw] max-w-[960px] sm:max-w-[960px] max-h-[85dvh] sm:max-h-[70vh] flex flex-col gap-0 overflow-hidden rounded-2xl p-0 translate-y-0 text-foreground ring-0",
          "border border-border",
          "bg-popover",
          "shadow-panel",
        )}
      >
            {/* Header */}
            <div className="flex items-center justify-between px-5 h-14 border-b border-hairline shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="h-7 w-7 rounded-lg flex items-center justify-center bg-primary/10">
                  <Sparkles className="h-3.5 w-3.5 text-brand" />
                </div>
                <div className="leading-tight">
                  <DialogTitle className="text-[13px] font-medium text-foreground">
                    Skills
                  </DialogTitle>
                  <p className="text-[10px] font-mono text-muted-foreground">
                    reusable instructions
                  </p>
                </div>
              </div>
              <DialogClose
                render={<Button variant="ghost" size="icon-sm" aria-label="Close skills" title="Close" />}
              >
                <X className="h-4 w-4" />
              </DialogClose>
            </div>

            {/* Body */}
            <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
              {error && (
                <Alert variant="destructive" className="mb-3 bg-danger/5 border-danger/25">
                  <AlertDescription className="text-[12px]">{error}</AlertDescription>
                </Alert>
              )}
              {browseOpen && <SkillRegistryPanel />}
              {builtin.length > 0 && (
                <section className="mb-4">
                  <p className="mb-2 text-[10px] font-mono uppercase tracking-wide text-muted-foreground">Built-in</p>
                  <ul className="flex flex-col gap-2">
                    {builtin.map((s) => (
                      <SkillRow key={s.id} skill={s} onToggle={toggleSkill} onRemove={removeSkill} />
                    ))}
                  </ul>
                </section>
              )}
              <section>
                <p className="mb-2 text-[10px] font-mono uppercase tracking-wide text-muted-foreground">Your skills</p>
                {mine.length === 0 ? (
                  <p className="rounded-xl border border-dashed px-3.5 py-4 text-[12px] border-hairline text-muted-foreground">
                    None yet. Add one by typing it, pasting a SKILL.md or loading a file.
                  </p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {mine.map((s) => (
                      <SkillRow key={s.id} skill={s} onToggle={toggleSkill} onRemove={removeSkill} />
                    ))}
                  </ul>
                )}
              </section>

              <AnimatePresence initial={false}>
                {formOpen && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="mt-3 p-4 rounded-xl border border-hairline bg-wash">
                      <Input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="skill name"
                        className="w-full h-9 px-3 rounded-lg text-[12px] md:text-[12px] font-mono outline-none bg-wash text-foreground border border-border placeholder:text-muted-foreground focus:border-primary/50"
                      />
                      <Textarea
                        value={body}
                        onChange={(e) => setBody(e.target.value)}
                        rows={5}
                        placeholder="Instructions the model should follow…"
                        className="mt-2 w-full px-3 py-2 rounded-lg text-[12px] font-mono leading-relaxed outline-none bg-wash text-foreground border border-border placeholder:text-muted-foreground focus:border-primary/50 resize-none"
                      />
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => fileRef.current?.click()}
                        className="mt-2 h-auto gap-1.5 px-0 hover:bg-transparent text-[10px] font-mono uppercase tracking-tight text-muted-foreground hover:text-brand transition-colors"
                      >
                        <Upload className="h-3 w-3" />
                        {filename ? `loaded ${filename}` : "load from file"}
                      </Button>
                      {preview && (
                        <p data-slot="skill-preview" className="mt-2 text-[11px] text-muted-foreground">
                          Saves as <span className="font-mono text-brand">/{preview.name}</span>
                          {" · "}
                          <span className="line-clamp-2 inline">{preview.description}</span>
                        </p>
                      )}

                      <div className="mt-3 flex items-center justify-end gap-2">
                        <Button
                          variant="ghost"
                          onClick={() => {
                            setFormOpen(false);
                            setError(null);
                            resetForm();
                          }}
                          className="px-3 h-8 rounded-lg text-[11px] font-mono uppercase tracking-tight text-muted-foreground hover:text-foreground transition-colors"
                        >
                          Cancel
                        </Button>
                        <Button
                          onClick={addSkill}
                          disabled={!canSave}
                          className={cn(
                            "px-4 h-8 rounded-lg text-[11px] font-mono uppercase tracking-tight transition-colors",
                            canSave
                              ? "bg-primary text-primary-foreground hover:brightness-110"
                              : "bg-wash text-muted-foreground cursor-not-allowed",
                          )}
                        >
                          Add skill
                        </Button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between px-5 h-14 border-t border-hairline shrink-0">
              <p className="text-[10px] font-mono text-muted-foreground">
                {skills.filter((s) => s.enabled).length} enabled
              </p>
              <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                onClick={() => setBrowseOpen((o) => !o)}
                aria-pressed={browseOpen}
                className="gap-1.5 px-3.5 h-8 rounded-lg text-[11px] font-mono uppercase tracking-tight text-foreground border border-border hover:border-primary/40 transition-colors"
              >
                {browseOpen ? "close skills.sh" : "browse skills.sh"}
              </Button>
              <Button
                variant="ghost"
                onClick={() => setFormOpen((o) => !o)}
                className="gap-1.5 px-3.5 h-8 rounded-lg text-[11px] font-mono uppercase tracking-tight bg-fill text-foreground border border-border hover:border-primary/40 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                {formOpen ? "close form" : "add skill"}
              </Button>
              </div>
            </div>
          <input
            ref={fileRef}
            type="file"
            accept=".md,.json,.txt,.yaml,.yml"
            hidden
            onChange={(e) => onPickFile(e.target.files)}
          />
      </DialogContent>
    </Dialog>
  );
}

function SkillRow({
  skill,
  onToggle,
  onRemove,
}: {
  skill: SkillConfig;
  onToggle: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  // Φ-skill-view/edit — the row expands to reveal the skill body (read-only)
  // and an edit mode (textarea). Permanent skills edit via a LOCAL override
  // (the global Convex row is shared across accounts); reset restores it.
  const [viewing, setViewing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(skill.body);

  const startEdit = () => {
    setDraft(skill.body);
    setEditing(true);
    setViewing(true);
  };
  const saveEdit = () => {
    const body = draft.trim();
    if (!body || body === skill.body) {
      setEditing(false);
      return;
    }
    updateSkillBody(skill.id, body);
    setEditing(false);
  };

  return (
    <li
      className={cn(
        "group rounded-xl border transition-colors",
        skill.enabled
          ? "border-hairline bg-wash"
          : "border-hairline bg-fill-strong",
      )}
    >
      <div className="flex items-start gap-3 px-3.5 py-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full shrink-0",
                skill.enabled ? "bg-primary" : "bg-muted-foreground/50",
              )}
            />
            <p
              className={cn(
                "text-[13px] truncate",
                skill.enabled
                  ? "text-foreground"
                  : "text-muted-foreground",
              )}
            >
              {skill.name}
            </p>
            {skill.overridden && (
              <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-mono uppercase tracking-wide text-info bg-info/10">
                edited
              </span>
            )}
          </div>
          <p className="mt-0.5 pl-3.5 text-[11px] font-mono truncate text-muted-foreground">
            /{skillSlug(skill)}
          </p>
          {skill.description && (
            <p className="mt-1 pl-3.5 text-[12px] line-clamp-2 text-muted-foreground">
              {skill.description}
            </p>
          )}
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => (editing ? undefined : setViewing((v) => !v))}
          title={viewing ? "Hide body" : "View body"}
          className="h-7 px-2.5 rounded-md text-[10px] font-mono uppercase tracking-tight transition-colors text-muted-foreground hover:text-foreground"
        >
          {viewing ? "hide" : "view"}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={startEdit}
          title="Edit body"
          className="h-7 px-2.5 rounded-md text-[10px] font-mono uppercase tracking-tight transition-colors text-muted-foreground hover:text-brand"
        >
          edit
        </Button>
        <Switch
          checked={skill.enabled}
          onCheckedChange={() => onToggle(skill.id)}
          aria-label={`${skill.enabled ? "Turn off" : "Turn on"} ${skill.name}`}
          className="data-checked:bg-primary data-unchecked:bg-fill-strong"
        />
        {!skill.permanent && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => onRemove(skill.id)}
            aria-label="Remove skill"
            title="Remove"
            className="rounded-md text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity hover:text-danger hover:bg-danger/10"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>

      {viewing && !editing && (
        <div className="px-3.5 pb-3">
          <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg border px-3 py-2 text-[11px] font-mono leading-relaxed border-hairline bg-wash text-soft">
            {skill.body}
          </pre>
        </div>
      )}

      {editing && (
        <div className="px-3.5 pb-3">
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={10}
            className="w-full px-3 py-2 rounded-lg text-[11px] font-mono leading-relaxed outline-none bg-wash text-foreground border border-border focus:border-primary/50 resize-y"
          />
          <div className="mt-2 flex items-center justify-end gap-2">
            {skill.overridden && (
              <Button
                variant="ghost"
                onClick={() => {
                  resetSkillOverride(skill.id);
                  setEditing(false);
                }}
                className="mr-auto px-3 h-8 rounded-lg text-[10px] font-mono uppercase tracking-tight text-info hover:bg-info/10 transition-colors"
              >
                reset to default
              </Button>
            )}
            <Button
              variant="ghost"
              onClick={() => setEditing(false)}
              className="px-3 h-8 rounded-lg text-[11px] font-mono uppercase tracking-tight text-muted-foreground hover:text-foreground transition-colors"
            >
              Cancel
            </Button>
            <Button
              onClick={saveEdit}
              className="px-4 h-8 rounded-lg text-[11px] font-mono uppercase tracking-tight transition-colors bg-primary text-primary-foreground hover:brightness-110"
            >
              Save
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}