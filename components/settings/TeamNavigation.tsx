import { cn } from "@/lib/utils";
import Link from "next/link";
import { ContactRound, KeyRound } from "lucide-react";

export function TeamNavigation({ profiles = false, manager }: { profiles?: boolean; manager: boolean }) {
  return (
    <nav
      aria-label="Team"
      className="du-tabs du-tabs-border flex-nowrap border-b border-base-300 text-sm"
    >
      <Link
        href="/settings/team"
        className={cn(
          "du-tab h-12 gap-2 px-2 font-medium text-base-content/80 sm:px-5",
          !profiles && "du-tab-active text-primary",
        )}
        aria-current={!profiles ? "page" : undefined}
      >
        <KeyRound aria-hidden className="hidden size-4 sm:block" />
        {manager ? "Workspace access" : "My access"}
      </Link>
      <Link
        href="/settings/agents"
        className={cn(
          "du-tab h-12 gap-2 px-2 font-medium text-base-content/80 sm:px-5",
          profiles && "du-tab-active text-primary",
        )}
        aria-current={profiles ? "page" : undefined}
      >
        <ContactRound aria-hidden className="hidden size-4 sm:block" />
        Agent profiles
      </Link>
    </nav>
  );
}
