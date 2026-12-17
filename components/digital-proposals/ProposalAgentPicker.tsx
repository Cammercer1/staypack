"use client";
import { useId, useRef, useState } from "react";
import { Check, Pencil, Plus, Search, Users, X } from "lucide-react";
import type { UseFormReturn } from "react-hook-form";
import { AgentAvatar } from "@/components/settings/AgentAvatar";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { MAX_LISTING_AGENTS } from "@/lib/reports/constants";
import type { ProposalDraft } from "@/lib/digital-proposals/template";
import type { ProposalAgentOption } from "@/lib/digital-proposals/agents";
import { cn } from "@/lib/utils";

export function ProposalAgentPicker({ form, selected, agents, currentAgentId, layout = "editor", disabled = false }: {
  form: UseFormReturn<ProposalDraft>;
  selected: string[];
  agents: ProposalAgentOption[];
  currentAgentId?: string;
  layout?: "editor" | "sharing";
  disabled?: boolean;
}) {
  const searchId = useId();
  const chooserButton = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState<string[]>([]);
  const me = agents.find(agent => agent.id === currentAgentId);
  const canAddMe = me && !selected.includes(me.id) && selected.length < MAX_LISTING_AGENTS
    && selected.every(id => agents.some(agent => agent.id === id));
  const team = me ? [me, ...agents.filter(agent => agent.id !== me.id)] : agents;
  const matching = team.filter(agent => [agent.name, agent.role, agent.email, agent.phone].some(value => value?.toLowerCase().includes(search.trim().toLowerCase())));
  const unavailable = pending.filter(id => !agents.some(agent => agent.id === id));
  const changed = pending.length !== selected.length || pending.some((id, index) => id !== selected[index]);
  function agentContext(agent: ProposalAgentOption) {
    const sameName = agents.filter(item => item.name.trim().toLowerCase() === agent.name.trim().toLowerCase());
    const details = [agent.role, agent.email, agent.phone].map(value => value?.trim()).filter(Boolean).join(" · ");
    if (sameName.length < 2) return details || "Proposal agent";
    const identical = sameName.filter(item => [item.role, item.email, item.phone].map(value => value?.trim()).filter(Boolean).join(" · ") === details);
    return identical.length > 1 ? `${details ? `${details} · ` : ""}Team record ${identical.findIndex(item => item.id === agent.id) + 1}` : details || "No role or contact details";
  }
  function agentLabel(agent: ProposalAgentOption) {
    return agents.some(item => item.id !== agent.id && item.name.trim().toLowerCase() === agent.name.trim().toLowerCase())
      ? `${agent.name} (${agentContext(agent)})` : agent.name;
  }

  function launch() {
    if (disabled) return;
    setPending([...selected]);
    setSearch("");
    setOpen(true);
  }
  function toggle(id: string, checked: boolean) {
    if (disabled) return;
    setPending(current => checked
      ? current.includes(id) || current.length >= MAX_LISTING_AGENTS ? current : [...current, id]
      : current.filter(item => item !== id));
  }
  function apply() {
    if (disabled || pending.length > MAX_LISTING_AGENTS || unavailable.length) return;
    form.setValue("agentIds", pending, { shouldDirty: true });
    setOpen(false);
  }

  return <>
    {layout === "sharing" ? <section aria-label="Proposal agents" className="@container/agents min-w-0 py-1">
      <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-1">
        <h2 className="text-sm font-medium">Presented by</h2>
        <div className="ml-auto flex flex-wrap items-center gap-1">
          {canAddMe && <button type="button" disabled={disabled} title={`Add ${me.name}`} className="du-btn du-btn-sm du-btn-ghost min-h-11 bg-primary/10 px-3 text-primary @max-[18rem]/agents:px-1.5"
            onClick={() => {
              form.setValue("agentIds", [...selected, me.id], { shouldDirty: true });
              chooserButton.current?.focus({ preventScroll: true });
            }}>Add me</button>}
          <button type="button" ref={chooserButton} disabled={disabled} onClick={launch} aria-haspopup="dialog" className={cn("du-btn du-btn-sm du-btn-ghost min-h-11", canAddMe && "@max-[18rem]/agents:px-1.5 @max-[18rem]/agents:[&>svg]:hidden")}>
            {selected.length ? <><Pencil size={16} aria-hidden="true" />Edit agents</> : <><Plus size={16} aria-hidden="true" />Add agents</>}
          </button>
        </div>
      </div>
      <div aria-live="polite">
        {selected.length > 0 && <ul className="mt-1 space-y-2 pb-2">
          {selected.map(id => {
            const agent = agents.find(item => item.id === id);
            return <li key={id} className="flex min-w-0 items-center gap-2 text-sm">
              {agent ? <>
                <AgentAvatar name={agent.name} src={agent.photoUrl} className="size-8 bg-base-200 text-xs text-base-content ring-base-300" />
                <span className="min-w-0 [overflow-wrap:anywhere]">{agentLabel(agent)}{id === me?.id && <span className="text-base-content/75"> (you)</span>}</span>
              </> : <span className="text-error">Agent unavailable. Edit agents to remove them before publishing.</span>}
            </li>;
          })}
        </ul>}
      </div>
    </section> : <section aria-label="Proposal agents" className="flex min-w-0 flex-col gap-4 rounded-2xl border border-primary/25 bg-base-100 p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">Presented by</h3>
          <p className="mt-1 text-sm leading-relaxed text-base-content/65">Your agents’ photos and contact details.</p>
        </div>
        <span className="shrink-0 rounded-full bg-base-200 px-2.5 py-1 text-xs font-medium tabular-nums text-base-content/65">{selected.length} / {MAX_LISTING_AGENTS}</span>
      </div>
      {selected.length ? <ul className="space-y-2">
        {selected.map(id => {
          const agent = agents.find(item => item.id === id);
          return <li key={id} className="flex items-center gap-3 rounded-xl border border-base-300 bg-base-100 p-3">
            <AgentAvatar name={agent?.name ?? "Unavailable agent"} src={agent?.photoUrl} className="size-16 bg-base-200 text-base-content ring-base-300" />
            <div className="min-w-0 flex-1">
              <p className="break-words font-semibold">{agent?.name ?? "Unavailable agent"}</p>
              <p className={cn("mt-1 text-xs leading-relaxed [overflow-wrap:anywhere]", agent ? "text-base-content/65" : "text-error")}>{agent ? agentContext(agent) : "Remove this agent to continue."}</p>
            </div>
            <button type="button" disabled={disabled} aria-label={`Remove ${agent ? agentLabel(agent) : "unavailable agent"} from proposal`} className="du-btn du-btn-ghost du-btn-square du-btn-sm size-9 shrink-0 text-base-content/55 hover:text-base-content" onClick={() => form.setValue("agentIds", selected.filter(item => item !== id), { shouldDirty: true })}>
              <X size={16} aria-hidden="true" />
            </button>
          </li>;
        })}
      </ul> : <div className="flex items-center gap-3 rounded-xl border border-dashed border-base-300 bg-base-200/35 p-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-base-200 text-base-content/55"><Users size={18} aria-hidden="true" /></span>
        <div><p className="text-sm font-medium">Make this proposal yours</p><p className="mt-1 text-sm leading-relaxed text-base-content/65">Choose yourself or present with a colleague.</p></div>
      </div>}
      <button type="button" ref={chooserButton} disabled={disabled} onClick={launch} aria-haspopup="dialog" className={cn("du-btn du-btn-sm mt-auto min-h-11 w-full shrink-0 rounded-xl font-medium", selected.length ? "border-base-300 bg-base-100 shadow-none hover:bg-base-200" : "du-btn-primary")}>
        <Plus size={16} aria-hidden="true" />Choose agents
      </button>
    </section>}

    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent finalFocus={chooserButton} data-theme="staypack-workspace" showCloseButton={false} className="inset-x-0 top-auto bottom-0 flex max-h-[92dvh] w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-b-none rounded-t-2xl bg-base-100 p-0 text-base-content sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:max-h-[85dvh] sm:w-[calc(100%-3rem)] sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl">
        <div className="min-h-0 overflow-y-auto">
          <div className="flex items-start justify-between gap-4 border-b border-base-300 px-5 py-4 sm:p-6">
            <div>
              <DialogTitle className="text-lg font-semibold">Choose proposal agents</DialogTitle>
              <DialogDescription className="mt-2 text-sm leading-relaxed text-base-content/75">Choose up to {MAX_LISTING_AGENTS} agents. Their contact details appear on Next steps and in the PDF.</DialogDescription>
            </div>
            <button type="button" aria-label="Close agent chooser" onClick={() => setOpen(false)} className="du-btn du-btn-ghost du-btn-square du-btn-sm size-11 shrink-0"><X size={18} aria-hidden="true" /></button>
          </div>
          <div className="space-y-3 px-5 pt-4 sm:px-6">
            <label htmlFor={searchId} className="du-input flex min-h-11 w-full items-center gap-2 rounded-xl border-base-300 bg-base-100">
              <Search size={17} className="shrink-0 text-base-content/45" aria-hidden="true" />
              <span className="sr-only">Search agents</span>
              <input id={searchId} type="search" value={search} disabled={disabled} onChange={event => setSearch(event.target.value)} placeholder="Search agents" className="min-w-0 grow text-base" />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <p role="status" className="font-medium text-base-content/65">{pending.length} of {MAX_LISTING_AGENTS} selected</p>
              <a href="/settings/agents" target="_blank" rel="noreferrer" className="underline underline-offset-4">Agent profiles{" "}<span className="sr-only">(opens in a new tab)</span></a>
            </div>
            {pending.length >= MAX_LISTING_AGENTS && <p className="rounded-lg bg-base-200 px-3 py-2 text-xs leading-relaxed text-base-content/75">Deselect an agent to choose someone else.</p>}
          </div>
          <div className="px-5 py-4 sm:px-6">
            <ul className="space-y-2" aria-label="Agency agents">
              {unavailable.map(id => <li key={id} className="flex items-center justify-between gap-3 rounded-xl border border-error/25 bg-error/5 p-3">
                <div><p className="text-sm font-medium">Unavailable agent</p><p className="mt-1 text-xs text-base-content/65">Remove this agent before updating.</p></div>
                <button type="button" aria-label="Remove unavailable agent" disabled={disabled} onClick={() => toggle(id, false)} className="du-btn du-btn-sm du-btn-ghost text-error">Remove</button>
              </li>)}
              {matching.map(agent => {
                const checked = pending.includes(agent.id);
                return <li key={agent.id}>
                  <label className={cn("flex min-h-20 cursor-pointer items-center gap-3 rounded-xl border p-3 transition-colors has-disabled:cursor-default has-disabled:opacity-45", checked ? "border-primary/35 bg-primary/5" : "border-base-300 hover:bg-base-200/60")}>
                    <AgentAvatar name={agent.name} src={agent.photoUrl} className="size-11 bg-base-200 text-base-content ring-base-300" loading="lazy" />
                    <span className="min-w-0 flex-1"><span className="block text-sm font-medium [overflow-wrap:anywhere]">{agent.name}{agent.id === me?.id && " (you)"}</span><span className="mt-1 block text-xs text-base-content/75 [overflow-wrap:anywhere]">{agentContext(agent)}</span></span>
                    <span className="relative flex size-5 shrink-0 items-center justify-center">
                      <input type="checkbox" className="peer size-5 appearance-none rounded-md border border-base-content/25 bg-base-100 checked:border-primary checked:bg-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" aria-label={`Attach ${agentLabel(agent)}`} checked={checked} disabled={disabled || (!checked && pending.length >= MAX_LISTING_AGENTS)} onChange={event => toggle(agent.id, event.target.checked)} />
                      <Check size={14} strokeWidth={3} aria-hidden="true" className="pointer-events-none absolute text-primary-content opacity-0 peer-checked:opacity-100" />
                    </span>
                  </label>
                </li>;
              })}
            </ul>
            {!matching.length && <div className="py-8 text-center">
              <Users size={24} className="mx-auto mb-3 text-base-content/35" aria-hidden="true" />
              <p className="text-sm font-medium">{agents.length ? "No matching agents" : "Your team starts here"}</p>
              <p className="mt-1 text-xs leading-relaxed text-base-content/60">{agents.length ? "Try another name, role or email." : "Ask an Admin or Owner to add an agent profile, then reload this appraisal."}</p>
            </div>}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-base-300 bg-base-200/35 p-4 sm:px-6">
          <button type="button" onClick={() => setOpen(false)} className="du-btn du-btn-sm du-btn-ghost min-h-11">Cancel</button>
          <button type="button" disabled={disabled || !changed || pending.length > MAX_LISTING_AGENTS || unavailable.length > 0} onClick={apply} className="du-btn du-btn-sm du-btn-primary min-h-11 px-3 sm:px-5"><Check size={16} aria-hidden="true" />{selected.length ? "Update agents" : "Add agents"}</button>
        </div>
      </DialogContent>
    </Dialog>
  </>;
}
