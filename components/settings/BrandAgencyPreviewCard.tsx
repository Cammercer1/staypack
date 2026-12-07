import Link from "next/link";
import { ArrowRight, Globe2, Mail, Phone } from "lucide-react";
import { AgentAvatar } from "./AgentAvatar";
import type { AgencyInput } from "@/lib/validation/schemas";

type ContactPreview = Pick<AgencyInput, "name" | "website_url" | "email" | "phone">;

export function BrandAgencyPreviewCard({ preview, logo }: { preview: ContactPreview; logo?: string | null }) {
  const name = preview.name.trim() || "Your agency";
  const contacts = [
    { label: "Email", value: preview.email?.trim(), Icon: Mail },
    { label: "Phone", value: preview.phone?.trim(), Icon: Phone },
    { label: "Website", value: preview.website_url?.trim().replace(/^https?:\/\//i, "").replace(/\/$/, ""), Icon: Globe2 },
  ].filter(contact => contact.value);

  return (
    <aside aria-labelledby="agency-contact-preview" className="min-w-0 @[52rem]:sticky @[52rem]:top-20 lg:@[52rem]:top-6">
      <div className="overflow-hidden rounded-2xl border border-base-300 bg-base-100">
        <div className="bg-primary p-6 text-primary-content sm:p-7">
          <div className="flex items-start justify-between gap-4">
            <h2 id="agency-contact-preview" tabIndex={-1} className="scroll-mt-24 font-sans text-xs font-semibold tracking-wide">Contact card preview</h2>
            <div aria-hidden="true">
              <AgentAvatar name={name} src={logo} loading="lazy" className="size-11 rounded-lg bg-base-100 font-display text-lg text-base-content ring-0 [&_img]:object-contain [&_img]:p-1" />
            </div>
          </div>
          <p className="mt-6 break-words font-display text-[2rem] leading-[1.12] tracking-tight [overflow-wrap:anywhere]">{name}</p>
        </div>
        <div className="px-6 py-5 sm:px-7">
          {contacts.length ? (
            <dl className="space-y-3 text-sm">
              {contacts.map(({ label, value, Icon }) => (
                <div key={label} className="flex items-start gap-3">
                  <dt><Icon aria-hidden="true" className="mt-0.5 size-4 text-muted-foreground" /><span className="sr-only">{label}</span></dt>
                  <dd className="min-w-0 leading-5 [overflow-wrap:anywhere]">{value}</dd>
                </div>
              ))}
            </dl>
          ) : <p className="text-sm leading-6 text-muted-foreground">Add an email, phone number or website to your public profile.</p>}
        </div>
      </div>
      <Link href="/settings/brand" className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-base-content underline-offset-4 hover:underline">
        Edit agency branding <ArrowRight aria-hidden="true" className="size-4" />
      </Link>
    </aside>
  );
}
