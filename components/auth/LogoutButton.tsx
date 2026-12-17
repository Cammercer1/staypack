"use client";

import { LogOut } from "lucide-react";
import { clearWorkspaceStorage } from "@/lib/auth/workspaceStorage";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

export function LogoutButton({
  redirectTo = "/login",
  className,
}: {
  redirectTo?: string;
  className?: string;
}) {
  const [loading, setLoading] = useState(false);

  async function handleLogout() {
    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signOut();

    if (error) {
      toast.error(error.message);
      setLoading(false);
      return;
    }

    toast.success("Signed out");
    clearWorkspaceStorage();
    // Discard private in-memory editor state and prefetched routes in this tab.
    window.location.replace(redirectTo);
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={className}
      disabled={loading}
      onClick={handleLogout}
    >
      <LogOut className="h-4 w-4" />
      {loading ? "Signing out..." : "Log out"}
    </Button>
  );
}
