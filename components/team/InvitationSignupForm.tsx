"use client";

import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAuthFormReady } from "@/components/forms/useAuthFormReady";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { setPasswordSchema } from "@/lib/validation/schemas";

type Props = { id: string; revision: number; emailHint: string };

export function InvitationSignupForm({ id, revision, emailHint }: Props) {
  const ready = useAuthFormReady();
  const [sent, setSent] = useState(false);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(setPasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  const submit = handleSubmit(async ({ password }) => {
    try {
      const response = await fetch("/api/team/invitations/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, revision, password }),
      });
      if (response.status === 409) {
        window.location.replace("/join");
        return;
      }
      const result = await response.json();
      if (!response.ok) {
        setError("root", { message: result.error });
      } else if (result.signedIn) {
        window.location.replace("/join");
      } else {
        setSent(true);
      }
    } catch {
      setError("root", { message: "Check your connection and try again." });
    }
  });

  return (
    <div data-theme="staypack-workspace" className="space-y-6 rounded-2xl border border-base-300 bg-base-100 p-6 shadow-xs md:p-8">
      <div className="space-y-2" role="status">
        <h2 className="font-display text-3xl tracking-tight">{sent ? "Check your email" : "Create account"}</h2>
        <p className="text-sm leading-6 [overflow-wrap:anywhere]">
          {sent ? (
            <>Open the confirmation link sent to <strong>{emailHint}</strong> in this browser to review your invitation.</>
          ) : (
            <>Choose a password for <strong>{emailHint}</strong>. We’ll send a confirmation link to this address.</>
          )}
        </p>
      </div>
      {!sent && (
        <form method="post" onSubmit={submit}>
          <fieldset disabled={!ready || isSubmitting} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                aria-describedby="password-hint"
                aria-invalid={!!errors.password}
                {...register("password")}
              />
              <p id="password-hint" className={errors.password ? "text-sm text-error" : "text-sm text-muted-foreground"}>
                {errors.password ? "Enter a password with at least 6 characters." : "Use at least 6 characters."}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirmPassword">Confirm password</Label>
              <Input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                aria-invalid={!!errors.confirmPassword}
                {...register("confirmPassword")}
              />
              {errors.confirmPassword && <p role="alert" className="text-sm text-error">Enter the same password again.</p>}
            </div>
            {errors.root && <p role="alert" className="text-sm text-error">{errors.root.message}</p>}
            <button type="submit" className="du-btn du-btn-primary min-h-11 w-full">
              {isSubmitting ? "Creating account…" : "Create account"}
            </button>
          </fieldset>
        </form>
      )}
      <p className="text-center text-sm">
        Already have an account?{" "}
        <Link href="/login?next=%2Fjoin" className="font-medium underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </div>
  );
}
