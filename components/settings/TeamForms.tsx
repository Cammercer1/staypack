"use client";

import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  canManageRole,
  roleName,
  roles,
  suggestedProfile,
  type TeamPerson,
  type TeamProfile,
} from "@/lib/auth/permissions";
import type { AgencyRole } from "@/lib/types";

export type TeamChange = (
  path: string,
  method: string,
  body: Record<string, unknown>,
  message: string,
) => Promise<void>;
type FormActions = { close: () => void; busy: boolean; submit: TeamChange };

export function Actions({
  close,
  busy,
  label,
  danger = false,
}: Pick<FormActions, "close" | "busy"> & { label: string; danger?: boolean }) {
  return (
    <div className="flex flex-wrap justify-end gap-2 border-t border-base-300 pt-4">
      <button type="button" disabled={busy} onClick={close} className="du-btn du-btn-outline min-h-11">
        Cancel
      </button>
      <button
        type="submit"
        disabled={busy}
        className={danger ? "du-btn min-h-11 du-btn-error" : "du-btn min-h-11 du-btn-primary"}
      >
        {busy && <span className="du-loading du-loading-spinner du-loading-sm" aria-hidden />}
        {label}
      </button>
    </div>
  );
}

const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid work email.")),
  role: z.enum(["member", "admin"]),
});

function ProfileSelect({
  profiles,
  value,
  onChange,
  current,
}: {
  profiles: TeamProfile[];
  value: string;
  onChange: (id: string) => void;
  current?: string | null;
}) {
  return (
    <label className="grid gap-1.5 font-medium">
      Agent profile (optional)
      <select
        className="du-select min-h-11 w-full min-w-0 truncate pr-10 font-normal"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">No linked profile</option>
        {profiles
          .filter((p) => p.id === current || (!p.linked && !p.invited))
          .map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.email &&
                profiles.some((other) => other.id !== p.id && other.name === p.name) &&
                ` · ${p.email}`}
            </option>
          ))}
      </select>
      <span className="font-normal text-base-content/70">
        Preselect this agent on new proposals. Access stays the same.
      </span>
    </label>
  );
}

export function InviteForm({
  owner,
  selected,
  profiles,
  close,
  busy,
  submit,
}: FormActions & {
  owner: boolean;
  selected?: TeamProfile;
  profiles: TeamProfile[];
}) {
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<z.infer<typeof inviteSchema>>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { email: selected?.email ?? "", role: "member" },
  });
  const email = useWatch({ control, name: "email" });
  const suggestion = suggestedProfile(profiles, email);
  const [profile, setProfile] = useState(selected?.id ?? "");
  const [choose, setChoose] = useState(Boolean(selected));
  const [attempt] = useState(() => crypto.randomUUID());
  return (
    <form
      noValidate
      className="grid min-w-0 gap-5"
      onSubmit={handleSubmit((values) =>
        submit(
          "invitations",
          "POST",
          {
            ...values,
            profileId: choose ? profile || null : suggestion?.id === profile ? profile : null,
            operationId: attempt,
          },
          `Invitation submitted for ${values.email}.`,
        ),
      )}
    >
      <label className="grid gap-1.5 font-medium">
        Work email
        <input
          className="du-input min-h-11 w-full font-normal"
          type="email"
          maxLength={254}
          autoComplete="off"
          placeholder="name@agency.com"
          {...register("email")}
          aria-invalid={!!errors.email}
        />
        {errors.email && (
          <span role="alert" className="text-error">
            {errors.email.message}
          </span>
        )}
      </label>
      {owner ? (
        <fieldset className="grid gap-2">
          <legend className="mb-2 font-medium">Role</legend>
          {(["member", "admin"] as const).map((role) => (
            <label
              key={role}
              className="flex cursor-pointer gap-3 rounded-xl border border-base-300 p-3.5 has-checked:border-primary has-checked:bg-primary/5"
            >
              <input
                type="radio"
                className="du-radio du-radio-primary du-radio-sm mt-0.5 shrink-0"
                {...register("role")}
                value={role}
              />
              <span>
                <strong>{roleName[role]}</strong>
                <span className="mt-1 block leading-relaxed text-base-content/75">{roles[role]}</span>
              </span>
            </label>
          ))}
        </fieldset>
      ) : (
        <div className="rounded-xl bg-base-200 p-4">
          <strong>Member</strong>
          <p className="mt-1">{roles.member}</p>
        </div>
      )}
      {choose ? (
        <ProfileSelect profiles={profiles} value={profile} onChange={setProfile} />
      ) : (
        <div className="space-y-2">
          {suggestion && (
            <label className="flex min-h-11 items-center gap-2 rounded-lg bg-base-200 p-3">
              <input
                type="checkbox"
                className="du-checkbox du-checkbox-primary du-checkbox-sm"
                checked={profile === suggestion.id}
                onChange={(e) => setProfile(e.target.checked ? suggestion.id : "")}
              />
              Link to {suggestion.name} for new proposals
            </label>
          )}
          {profiles.length > 0 && (
            <button
              type="button"
              className="du-link min-h-11 font-medium text-primary"
              onClick={() => setChoose(true)}
            >
              {suggestion ? "Choose another profile" : "Link an agent profile"}
            </button>
          )}
          <p className="text-sm text-base-content/70">
            People can work here without appearing on proposals.
          </p>
        </div>
      )}
      <p className="text-xs text-base-content/70">The invitation expires in 14 days.</p>
      <Actions close={close} busy={busy} label="Send invitation" />
    </form>
  );
}

export function PersonForm({
  role,
  person,
  profiles,
  canInvite,
  close,
  busy,
  submit,
}: FormActions & {
  role: AgencyRole;
  person: TeamPerson;
  profiles: TeamProfile[];
  canInvite: boolean;
}) {
  const [next, setNext] = useState<"link" | "resend" | "cancel" | "remove" | AgencyRole>();
  const [profile, setProfile] = useState(person.agent_profile_id ?? "");
  const [attempt] = useState(() => crypto.randomUUID());
  const { register, handleSubmit } = useForm<{ password: string }>();
  const active = person.status === "active";
  const manage = !person.self && canManageRole(role, person.role);
  const owner = role === "owner";
  const who = person.email ?? person.name ?? "this teammate";
  const target = { id: person.id, revision: person.revision };
  const button = "du-btn du-btn-outline min-h-11 w-full justify-start";
  const resend = person.status === "expired" ? "Send new invitation" : "Resend invitation";
  if (!next)
    return (
      <div className="grid gap-3">
        <p className="break-words">
          <strong>{roleName[person.role]}</strong> ·{" "}
          {active
            ? "Active"
            : `${person.status === "expired" ? "Expired" : "Expires"} ${new Date(person.expires_at!).toLocaleDateString("en-AU")}`}
        </p>
        {person.self && (
          <p>
            You can’t change your own access.{" "}
            {owner ? "To hand over, make an Admin a co-owner first." : "Ask an Owner for help."}
          </p>
        )}
        {!person.self && !manage && <p>Only an Owner can change this access.</p>}
        {active && (manage || person.self) && (
          <button className={button} onClick={() => setNext("link")}>
            {person.agent_profile_id ? "Change linked profile" : "Link agent profile"}
          </button>
        )}
        {manage && active && owner && (
          <>
            {person.role !== "admin" && (
              <button className={button} onClick={() => setNext("admin")}>
                {person.role === "owner" ? "Change to Admin" : "Make Admin"}
              </button>
            )}
            {person.role === "admin" && (
              <>
                <button className={button} onClick={() => setNext("member")}>
                  Change to Member
                </button>
                <button className={button} onClick={() => setNext("owner")}>
                  Add as co-owner
                </button>
              </>
            )}
          </>
        )}
        {!active && manage && (
          <>
            <button disabled={!canInvite} className={button} onClick={() => setNext("resend")}>
              {resend}
            </button>
            <button
              className="du-btn du-btn-outline du-btn-error min-h-11"
              onClick={() => setNext("cancel")}
            >
              Cancel invitation
            </button>
          </>
        )}
        {active && manage && (
          <button
            className="du-btn du-btn-outline du-btn-error min-h-11"
            onClick={() => setNext("remove")}
          >
            Remove access
          </button>
        )}
      </div>
    );
  const ownership = next !== "link" && (next === "owner" || person.role === "owner");
  const details = {
    resend: [resend, "The previous link will stop working. The new link will be valid for 14 days."],
    cancel: [
      "Cancel invitation",
      "The link will stop working. This person will need a new invitation to join.",
    ],
    remove: [
      "Remove access",
      "Access ends immediately. Their pending invitations are cancelled. The office keeps their work. Client links, downloads and agent profiles stay unchanged.",
    ],
    member: [
      "Change to Member",
      "This person will lose management rights and their pending invitations will be cancelled. They can still work on and share all appraisals.",
    ],
    admin: [
      person.role === "owner" ? "Change to Admin" : "Make Admin",
      person.role === "owner"
        ? "This removes ownership and cancels their pending Admin invitations. They can still manage Members and settings."
        : roles.admin,
    ],
    owner: [
      "Add as co-owner",
      "This gives them the same authority as you, including the ability to remove your access. You’ll stay an Owner.",
    ],
    link: [
      "Save profile link",
      "Only new proposals will use this preference. Removing a link keeps both records.",
    ],
  };
  const [label, explanation] = details[next];
  return (
    <form
      className="grid min-w-0 gap-4"
      onSubmit={handleSubmit(({ password }) => {
        if (next === "link")
          return submit(
            "members/profile",
            "PATCH",
            { ...target, profileId: profile || null },
            "Profile preference updated.",
          );
        if (next === "resend")
          return submit(
            "invitations/resend",
            "POST",
            { ...target, operationId: attempt },
            `New invitation submitted for ${who}.`,
          );
        if (next === "cancel") return submit("invitations", "DELETE", target, "Invitation cancelled.");
        const message =
          next === "remove"
            ? `Access removed for ${who}. Review active proposals and agent profiles separately.`
            : `${who} now has ${roleName[next]} access.`;
        if (ownership)
          return submit("members/ownership", "POST", { ...target, role: next, password }, message);
        if (next === "remove") return submit("members", "DELETE", target, message);
        return submit("members", "PATCH", { ...target, role: next }, message);
      })}
    >
      <h3 className="text-lg font-semibold">{label}?</h3>
      {next === "link" && (
        <ProfileSelect
          profiles={profiles}
          current={person.agent_profile_id}
          value={profile}
          onChange={setProfile}
        />
      )}
      <p className="leading-relaxed">{explanation}</p>
      {ownership && (
        <label className="grid gap-2">
          Confirm your password
          <input
            type="password"
            required
            autoComplete="current-password"
            {...register("password")}
            className="du-input min-h-11 w-full"
          />
        </label>
      )}
      <Actions label={label} busy={busy} close={close} danger={next === "remove" || next === "cancel"} />
    </form>
  );
}
