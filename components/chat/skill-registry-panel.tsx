"use client";

// Browse skills.sh from the skills dialog: search or the curated list, open a skill to see its audit, then install it as the user's own.
import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { installRegistrySkill, skillErrorMessage } from "@/lib/skill-store";
import type { RegistryListItem, RegistrySkill } from "@/lib/skills/registry";

const BADGE: Record<RegistrySkill["audit"]["status"], { label: string; tone: string }> = {
  pass: { label: "passed audits", tone: "dark:text-emerald-300 light:text-emerald-700 dark:bg-emerald-400/10 light:bg-emerald-600/10" },
  warn: { label: "audit warning", tone: "dark:text-[#ffb400] light:text-[#a87400] dark:bg-[#ffb400]/10 light:bg-[#d49600]/10" },
  fail: { label: "failed audit", tone: "dark:text-red-300 light:text-red-700 dark:bg-red-500/10 light:bg-red-500/10" },
  unaudited: { label: "not audited", tone: "dark:text-[#8a8a8a] light:text-[#707070] dark:bg-white/[0.06] light:bg-black/[0.05]" },
};

async function readJson<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `skills.sh answered ${res.status}.`);
  return body as T;
}

export function SkillRegistryPanel() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<RegistryListItem[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<RegistrySkill | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [installed, setInstalled] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const q = query.trim();
    const timer = setTimeout(() => {
      setListError(null);
      fetch(`/api/skills/registry?q=${encodeURIComponent(q.length >= 2 ? q : "")}`)
        .then((res) => readJson<RegistryListItem[]>(res))
        .then(setResults, (err) => { setResults([]); setListError(skillErrorMessage(err)); });
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  const open = (id: string) => {
    if (openId === id) return setOpenId(null);
    setOpenId(id);
    setDetail(null);
    setDetailError(null);
    fetch(`/api/skills/registry/${id}`)
      .then((res) => readJson<RegistrySkill>(res))
      .then(setDetail, (err) => setDetailError(skillErrorMessage(err)));
  };

  const install = async () => {
    if (!detail) return;
    setBusy(true);
    setDetailError(null);
    try {
      await installRegistrySkill(detail);
      setInstalled((ids) => [...ids, detail.id]);
    } catch (err) {
      setDetailError(skillErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section data-slot="skill-registry" className="mb-4 rounded-xl border p-3 dark:border-white/[0.08] light:border-black/[0.08] dark:bg-white/[0.02] light:bg-black/[0.015]">
      <div className="flex items-center gap-2">
        <Search className="size-3.5 shrink-0 dark:text-[#6a6a6a] light:text-[#8a8a8a]" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search skills.sh"
          aria-label="Search skills.sh"
          className="h-8 border-0 bg-transparent px-1 text-[12.5px] shadow-none focus-visible:ring-0 dark:bg-transparent"
        />
      </div>
      <p className="mt-1 mb-2 text-[10px] font-mono uppercase tracking-wide dark:text-[#6a6a6a] light:text-[#8a8a8a]">
        {query.trim().length >= 2 ? "Results" : "Popular on skills.sh"}
      </p>
      {listError && <p role="alert" className="text-[12px] dark:text-red-300 light:text-red-700">{listError}</p>}
      {results === null && !listError && <p className="text-[12px] dark:text-[#737373] light:text-[#808080]">Loading…</p>}
      {results?.length === 0 && !listError && <p className="text-[12px] dark:text-[#737373] light:text-[#808080]">No skills match.</p>}
      <ul className="flex flex-col gap-1">
        {results?.map((item) => {
          const expanded = openId === item.id;
          const done = installed.includes(item.id);
          return (
            <li key={item.id} className={cn("rounded-lg", expanded && "dark:bg-white/[0.04] light:bg-black/[0.03]")}>
              <Button
                variant="ghost"
                onClick={() => open(item.id)}
                aria-expanded={expanded}
                className="h-auto w-full justify-between gap-3 rounded-lg px-2.5 py-2 text-start font-normal"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[12.5px] dark:text-[#e5e5e5] light:text-[#262626]">{item.name}</span>
                  <span className="block truncate text-[10.5px] font-mono dark:text-[#5a5a5a] light:text-[#999999]">{item.source}</span>
                </span>
                <span className="shrink-0 text-[10.5px] font-mono dark:text-[#6a6a6a] light:text-[#8a8a8a]">
                  {item.installs.toLocaleString()} installs
                </span>
              </Button>
              {expanded && (
                <div className="px-2.5 pb-2.5">
                  {!detail && !detailError && <p className="text-[12px] dark:text-[#737373] light:text-[#808080]">Checking its audit…</p>}
                  {detail && (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={cn("rounded px-1.5 py-0.5 text-[10px] font-mono uppercase tracking-wide", BADGE[detail.audit.status].tone)}>
                          {BADGE[detail.audit.status].label}
                        </span>
                        {detail.skill && <span className="text-[10.5px] font-mono dark:text-[#ffb400] light:text-[#d49600]">/{detail.skill.name}</span>}
                      </div>
                      {detail.skill && <p className="mt-1.5 text-[12px] dark:text-[#a3a3a3] light:text-[#525252]">{detail.skill.description}</p>}
                      {detail.audit.status !== "pass" && detail.audit.findings.map((f) => (
                        <p key={f.provider} className="mt-1 text-[11px] dark:text-[#8a8a8a] light:text-[#707070]">
                          {f.provider}: {f.status}. {f.summary}
                        </p>
                      ))}
                      {detail.otherFiles > 0 && detail.installable && (
                        <p className="mt-1 text-[11px] dark:text-[#6a6a6a] light:text-[#8a8a8a]">
                          Only its SKILL.md is added; {detail.otherFiles} other {detail.otherFiles === 1 ? "file stays" : "files stay"} on skills.sh.
                        </p>
                      )}
                      {detail.reason && <p className="mt-1.5 text-[12px] dark:text-red-300 light:text-red-700">{detail.reason}</p>}
                      <div className="mt-2 flex justify-end">
                        <Button
                          size="sm"
                          onClick={install}
                          disabled={!detail.installable || busy || done}
                          aria-label={`Install ${item.name}`}
                          className="h-7 rounded-md px-3 text-[11px] font-mono uppercase tracking-tight dark:bg-[#ffb400] light:bg-[#d49600] text-black hover:brightness-110 disabled:opacity-40"
                        >
                          {done ? "Installed" : busy ? "Installing…" : "Install"}
                        </Button>
                      </div>
                    </>
                  )}
                  {detailError && <p role="alert" className="mt-1.5 text-[12px] dark:text-red-300 light:text-red-700">{detailError}</p>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
