"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function AcceptInvitationButton({
  id,
  revision,
  office,
}: {
  id: string;
  revision: number;
  office: string;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function accept() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/team/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, revision }),
      });
      const payload = await response.json();
      if (response.ok && payload.success) {
        window.location.replace("/dashboard");
        return;
      }
      setError(payload.error ?? "Unable to join. Try opening the invitation again.");
    } catch {
      setError("Check your connection and try again.");
    }
    setLoading(false);
  }
  return (
    <>
      {error && (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      )}
      <Button
        type="button"
        size="lg"
        className="h-auto max-w-full whitespace-normal break-words py-3"
        onClick={accept}
        disabled={loading}
      >
        {loading ? "Joining…" : `Join ${office}`}
      </Button>
    </>
  );
}
