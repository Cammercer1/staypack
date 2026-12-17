"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";
import { getSiteUrl } from "@/lib/env";
import { signupSchema } from "@/lib/validation/schemas";
import { safeAuthRedirect } from "@/lib/auth/redirectPath";
import { useAuthFormReady } from "./useAuthFormReady";

type SignupForm = {
  email: string;
  password: string;
  confirmPassword: string;
};

export function SignupForm({ nextPath, pending = false }: { nextPath?: string; pending?: boolean }) {
  const ready = useAuthFormReady() && !pending;
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const redirectTo = safeAuthRedirect(nextPath);
  const form = useForm<SignupForm>({
    resolver: zodResolver(signupSchema),
    defaultValues: { email: "", password: "", confirmPassword: "" },
  });

  async function onSubmit(values: SignupForm) {
    setLoading(true);
    const supabase = createClient();
    const { data, error } = await supabase.auth.signUp({
      email: values.email,
      password: values.password,
      options: {
        emailRedirectTo: `${getSiteUrl()}/callback?next=${encodeURIComponent(redirectTo)}`,
      },
    });

    if (error) {
      toast.error(error.message);
      setLoading(false);
      return;
    }

    if (redirectTo === "/join" && data.session) {
      router.replace(redirectTo);
      router.refresh();
      return;
    }
    toast.success(data.session ? "Account created. You can sign in now." : "Check your email to verify your account, then sign in.");
    router.push(`/login?next=${encodeURIComponent(redirectTo)}`);
  }

  return (
    <div className="surface-card p-8">
      <div className="mb-8 space-y-2">
        <h2 className="font-display text-3xl tracking-tight">Create account</h2>
        <p className="text-sm leading-6 text-muted-foreground">
          Start building branded STR potential reports for your agency.
        </p>
      </div>
      <form method="post" onSubmit={form.handleSubmit(onSubmit)}>
        <fieldset disabled={!ready || loading} className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" {...form.register("email")} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input id="password" type="password" {...form.register("password")} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirmPassword">Confirm password</Label>
          <Input
            id="confirmPassword"
            type="password"
            {...form.register("confirmPassword")}
          />
        </div>
        <Button type="submit" className="w-full" size="lg" disabled={loading}>
          {loading ? "Creating account..." : "Create account"}
        </Button>
        </fieldset>
      </form>
      <p className="mt-6 text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link
          href={`/login?next=${encodeURIComponent(redirectTo)}`}
          className="font-medium text-foreground underline-offset-4 hover:underline"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
