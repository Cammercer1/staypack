"use client";

import { useEffect, useRef, useState } from "react";
import { Ellipsis, Info, Mail, Search, ShieldCheck, UserPlus } from "lucide-react";
import { cn } from "@/lib/utils";
import Link from "next/link";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { AgencyRole } from "@/lib/types";
import {
  canManageRole,
  managesOffice,
  roleName,
  roles,
  type TeamPerson,
  type TeamRoster,
} from "@/lib/auth/permissions";
import { TeamNavigation } from "./TeamNavigation";
import { InviteForm, PersonForm, type TeamChange } from "./TeamForms";

type Props = {
  role: AgencyRole;
  agency: string;
  email: string;
  initial?: TeamRoster;
  inviteProfile?: string;
  linked: boolean;
  canInvite: boolean;
};

function Status({ person }: { person: TeamPerson }) {
  const active = person.status === "active";
  const failed = person.delivery === "failed" || person.delivery === "unknown";
  const label = active ? "Active" : person.status === "expired" ? "Expired" : "Pending";
  return (
    <div>
      <span
        className={cn(
          "du-badge du-badge-sm font-medium",
          active ? "du-badge-success" : person.status === "pending" && "du-badge-warning",
        )}
      >
        {label}
      </span>
      {!active && (
        <span className={cn("mt-1 block text-xs", failed ? "text-error" : "text-muted-foreground")}>
          {person.status === "pending" && failed
            ? person.delivery === "failed"
              ? "Email failed"
              : "Send unconfirmed"
            : person.delivery === "sending"
              ? "Sending…"
              : `${person.status === "expired" ? "Ended" : "Expires"} ${new Date(person.expires_at!).toLocaleDateString("en-AU", { day: "numeric", month: "short", timeZone: "UTC" })}`}
        </span>
      )}
    </div>
  );
}

function CompareRoles() {
  return (
    <div className="grid divide-y divide-base-300">
      {(["member", "admin", "owner"] as const).map((role) => (
        <div key={role} className="py-4">
          <h3 className="font-semibold">{roleName[role]}</h3>
          <p className="mt-1 leading-relaxed">{roles[role]}</p>
        </div>
      ))}
      <p className="pt-4 text-muted-foreground">
        Only an Owner can appoint an existing Admin as a co-owner. Invitations never grant ownership.
      </p>
    </div>
  );
}

export function TeamManager({ role, agency, email, initial, inviteProfile, linked, canInvite }: Props) {
  const manager = managesOffice(role);
  const [roster, setRoster] = useState(initial);
  const [unfiltered, setUnfiltered] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [offset, setOffset] = useState(0);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [listError, setListError] = useState("");
  const [loading, setLoading] = useState(false);
  const [dialog, setDialog] = useState<"compare" | "invite" | TeamPerson | null>(() => {
    const preset = initial?.profiles.find((p) => p.id === inviteProfile);
    return canInvite && preset && !preset.invited && !preset.linked ? "invite" : null;
  });
  const [presetId, setPresetId] = useState(inviteProfile);
  const title = useRef<HTMLHeadingElement>(null);
  const queryKey = useRef("");
  // A profile link is a one-time shortcut. Don't reopen the invitation on refresh.
  useEffect(() => {
    if (inviteProfile && window.location.pathname === "/settings/team") {
      window.history.replaceState(window.history.state, "", "/settings/team");
    }
  }, [inviteProfile]);
  const person = typeof dialog === "object" ? dialog : null;
  const selected = roster?.profiles.find((p) => p.id === presetId);
  const solo =
    unfiltered && roster?.total === 1 && roster.rows[0]?.self && !search && filter === "all" && !loading;
  const open = (value: typeof dialog) => {
    setError("");
    setPresetId(undefined);
    setDialog(value);
  };
  const close = () => {
    if (!busy) open(null);
  };

  useEffect(() => {
    if (!manager) return;
    const key = new URLSearchParams({ search, state: filter, offset: String(offset) }).toString();
    if (!reload && !search && !offset && filter === "all" && !queryKey.current) return;
    queryKey.current = key;
    const controller = new AbortController();
    const timeout = window.setTimeout(
      async () => {
        setLoading(true);
        try {
          const response = await fetch(`/api/team?${key}`, {
            signal: controller.signal,
            cache: "no-store",
          });
          if (response.status === 401 || response.status === 403) {
            setRoster(undefined);
            setDialog(null);
            window.location.reload();
            return;
          }
          if (!response.ok) throw new Error();
          const data: TeamRoster = await response.json();
          if (!controller.signal.aborted) {
            setUnfiltered(!search && !offset && filter === "all");
            setRoster(data);
            setListError("");
          }
        } catch {
          if (!controller.signal.aborted)
            setListError("The list couldn’t refresh. Check your connection and try again.");
        } finally {
          if (!controller.signal.aborted) setLoading(false);
        }
      },
      search ? 200 : 0,
    );
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [manager, search, offset, filter, reload]);

  const submit: TeamChange = async (path, method, body, message) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/team/${path}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error ?? "Please try again.");
        if (response.status === 401) window.location.reload();
        if (response.status === 409 || response.status === 404) setReload((v) => v + 1);
        return;
      }
      setNotice(
        result.delivery === "failed"
          ? "Email failed. Check the address, then open the pending invitation to resend or cancel."
          : result.delivery === "unknown"
            ? "We couldn’t confirm the send. Check with your teammate before resending."
            : result.duplicate
              ? "This request was already processed. Check the invitation status."
              : message,
      );
      setDialog(null);
      setLoading(true);
      setSearch("");
      setOffset(0);
      setFilter("all");
      setReload((v) => v + 1);
      title.current?.scrollIntoView?.({ block: "nearest" });
    } catch {
      setError("Couldn’t confirm the change. Check the team list before trying again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section data-theme="staypack-workspace" className="min-w-0 space-y-6 text-base-content">
      <header className="flex flex-wrap items-center justify-between gap-5">
        <div>
          <h1 ref={title} className="font-display text-4xl tracking-tight md:text-5xl">
            Team
          </h1>
          <p className="mt-2 text-muted-foreground">
            {manager
              ? "Manage who can sign in and who appears on your proposals."
              : "Check your access and find agents for proposals."}
          </p>
        </div>
        {manager && canInvite && (
          <button
            className="du-btn du-btn-primary min-h-12 w-full rounded-xl px-5 sm:w-auto"
            onClick={() => open("invite")}
          >
            <UserPlus className="size-4" aria-hidden />
            Invite teammate
          </button>
        )}
      </header>
      <TeamNavigation manager={manager} />
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="text-sm text-base-content/75">
          Everyone who joins can see all office contacts and appraisals.
        </p>
        <button
          className="du-btn du-btn-link min-h-11 px-0 text-primary"
          onClick={() => open("compare")}
        >
          <ShieldCheck className="size-4" aria-hidden />
          Compare roles
        </button>
      </div>
      {!manager && (
        <div className="space-y-4 rounded-2xl border border-base-300 bg-base-100 p-6">
          <h2 className="font-display text-2xl">My access</h2>
          <p className="break-words">
            <strong>Member at {agency}</strong>
            <br />
            {email}
          </p>
          <p>{roles.member}</p>
          <p>
            {linked
              ? "Your linked agent profile is selected on new proposals."
              : "Choose a presenter when preparing a proposal."}{" "}
            Ask an Owner or Admin to change your access.
          </p>
        </div>
      )}
      {manager && !canInvite && (
        <p className="rounded-xl bg-base-200 p-4 text-sm">
          Email invitations are not enabled for this office. Existing access can still be managed here.
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-xl bg-primary/10 p-4 text-sm [overflow-wrap:anywhere]">
          {notice}
        </p>
      )}
      {listError && (
        <p role="alert">
          {listError}{" "}
          <button className="du-link" onClick={() => setReload((v) => v + 1)}>
            Refresh
          </button>
        </p>
      )}
      {manager && roster && (
        <div className="rounded-2xl border border-base-300 bg-base-100 shadow-xs" aria-busy={loading}>
          {solo ? (
            <div className="space-y-2 border-b border-base-300 p-6">
              <h2 className="font-display text-2xl">Only you have access</h2>
              <p className="text-sm">
                Invite a teammate when you’re ready to work together. To add a name to a proposal, use{" "}
                <Link className="du-link text-primary" href="/settings/agents">
                  Agent profiles
                </Link>
                .
              </p>
            </div>
          ) : (
            <div className="flex flex-wrap justify-between gap-3 p-4 sm:px-6">
              <label className="du-input min-h-11 w-full min-w-0 sm:max-w-xs">
                <Search className="size-4" aria-hidden />
                <input
                  type="search"
                  aria-label="Search team"
                  placeholder="Search name or email"
                  value={search}
                  maxLength={254}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setOffset(0);
                  }}
                />
              </label>
              <select
                aria-label="Filter by status"
                className="du-select min-h-11 w-full sm:w-40"
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setOffset(0);
                }}
              >
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="pending">Pending</option>
                <option value="expired">Expired</option>
              </select>
            </div>
          )}
          <div
            className="hidden grid-cols-[2fr_1fr_1.25fr_1fr_44px] gap-4 bg-base-200/60 px-6 py-3 text-xs font-semibold md:grid"
            aria-hidden
          >
            <span>Person</span>
            <span>Role</span>
            <span>Agent profile</span>
            <span>Status</span>
          </div>
          <ul className="du-list divide-y divide-base-300">
            {roster.rows.map((p) => {
              const profile = roster.profiles.find((a) => a.id === p.agent_profile_id);
              const name = p.name || p.email || "Teammate";
              const permission = p.self || canManageRole(role, p.role);
              return (
                <li
                  key={p.id}
                  className="grid grid-cols-[minmax(0,1fr)_44px] items-center gap-x-3 gap-y-1 px-4 py-4 text-sm md:grid-cols-[2fr_1fr_1.25fr_1fr_44px] md:gap-4 md:px-6"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      aria-hidden
                      className="hidden size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary sm:grid"
                    >
                      {p.status === "active" ? (
                        name
                          .trim()
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((part) => part[0])
                          .join("")
                          .toUpperCase()
                      ) : (
                        <Mail className="size-4" />
                      )}
                    </span>
                    <div className="min-w-0 [overflow-wrap:anywhere]">
                      <strong className="font-semibold">{name}</strong>
                      {p.self && <span className="du-badge du-badge-sm ml-2">You</span>}
                      {p.name && <p className="mt-1 text-xs text-muted-foreground">{p.email}</p>}
                    </div>
                  </div>
                  <span className="text-sm">
                    <span className="sr-only">Role </span>
                    {roleName[p.role]}
                  </span>
                  <span className="min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]">
                    <span className="md:sr-only">Agent profile · </span>
                    {profile?.name ?? "None"}
                  </span>
                  <Status person={p} />
                  <button
                    disabled={loading}
                    className="du-btn du-btn-square du-btn-ghost col-start-2 row-span-4 row-start-1 size-11 md:col-auto md:row-auto"
                    aria-label={`${permission ? "Manage" : "View"} ${name}`}
                    onClick={() => open(p)}
                  >
                    {permission ? <Ellipsis className="size-5" /> : <Info className="size-4" />}
                  </button>
                </li>
              );
            })}
          </ul>
          {!roster.rows.length && (
            <p className="px-6 py-10 text-center">
              No matching people.{" "}
              <button
                className="du-link"
                onClick={() => {
                  setSearch("");
                  setFilter("all");
                  setOffset(0);
                }}
              >
                Clear filters
              </button>
            </p>
          )}
          {!solo && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-base-300 px-5 py-3 text-sm text-base-content/70">
              <span role="status">
                {loading ? "Refreshing…" : `${roster.total} ${roster.total === 1 ? "person" : "people"}`}
              </span>
              {(roster.total > 25 || offset > 0) && (
                <div className="flex gap-2">
                  <button
                    className="du-btn du-btn-sm min-h-11"
                    disabled={!offset || loading}
                    onClick={() => setOffset(offset - 25)}
                  >
                    Previous
                  </button>
                  <button
                    className="du-btn du-btn-sm min-h-11"
                    disabled={offset + 25 >= roster.total || loading}
                    onClick={() => setOffset(offset + 25)}
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
      <Dialog
        open={!!dialog}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogContent
          data-theme="staypack-workspace"
          className="max-h-[92dvh] min-w-0 overflow-y-auto rounded-2xl bg-base-100 text-base-content sm:max-w-lg sm:p-7"
          showCloseButton={!busy}
        >
          <DialogHeader className="min-w-0 pr-6">
            <DialogTitle className="font-display text-2xl [overflow-wrap:anywhere]">
              {dialog === "compare"
                ? "Compare roles"
                : dialog === "invite"
                  ? "Invite teammate"
                  : person?.name || "Access details"}
            </DialogTitle>
            <DialogDescription className="break-all">{person ? person.email : agency}</DialogDescription>
          </DialogHeader>
          {dialog === "compare" && <CompareRoles />}
          {dialog === "invite" && roster && (
            <InviteForm
              owner={role === "owner"}
              selected={selected}
              profiles={roster.profiles}
              close={close}
              busy={busy}
              submit={submit}
            />
          )}
          {person && roster && (
            <PersonForm
              role={role}
              person={person}
              profiles={roster.profiles}
              canInvite={canInvite}
              close={close}
              busy={busy}
              submit={submit}
            />
          )}
          {error && (
            <p role="alert" className="rounded-lg bg-error/10 p-3 text-sm text-error">
              {error}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
