import { ArrowUpRight, Mail, Phone } from "lucide-react";
import { AgentAvatar } from "@/components/settings/AgentAvatar";
import { agencyContactActions, contactActions, hasAgentContact, type ProposalContactAction } from "@/lib/digital-proposals/contacts";
import type { ProposalData } from "@/lib/digital-proposals/data";
import { useProposalTracking } from "../ProposalTracking";
import { saleSteps } from "@/lib/digital-proposals/salesPresentation";
import styles from "./HavenlyAppraisal.module.css";

const rentalSteps = [
  ["Walk through your home", "We’ll look at presentation, inclusions and any maintenance to tackle before photography."],
  ["Agree on a leasing plan", "We’ll review the asking rent, lease length and timing together. You’ll see the fees and management agreement before you decide."],
  ["Open the doors", "Once appointed, we’ll prepare the listing, hold inspections and bring you the applications and reference checks for a decision."],
];

function ContactLinks({ actions }: { actions: ProposalContactAction[] }) {
  const track = useProposalTracking();
  return <div className={styles.contactLinks}>{actions.map(action => {
    const website = action.target === "contact-website";
    const Icon = website ? ArrowUpRight : action.target === "contact-email" ? Mail : Phone;
    return <a key={action.href} href={action.href} onClick={() => track("action", action.target)}
      aria-label={action.label} target={website ? "_blank" : undefined} rel={website ? "noopener noreferrer" : undefined}>
      <Icon aria-hidden="true" size={17} strokeWidth={1.6} />{website ? action.label : action.value}
    </a>;
  })}</div>;
}

export function HavenlyNextSteps({ data, title, body }: { data: ProposalData; title: string; body: string }) {
  const selling = data.appraisal?.kind === "sales";
  const steps = selling ? saleSteps : rentalSteps;
  const hasContact = hasAgentContact(data.agents);
  const agencyActions = hasContact ? [] : agencyContactActions(data.agency);
  return <section className={styles.next}>
    <div className={styles.invite}>
      <p className={styles.eyebrow}>{title}</p>
      <h1 tabIndex={-1} className={styles.title}>{selling ? <>Let’s plan<br />your sale.</> : <>Let’s talk about<br />your property.</>}</h1>
      {body && <p className={styles.copy}>{body}</p>}
      {!hasContact && !agencyActions.length && <p className={styles.intro}>Reply to the person who shared this appraisal to arrange a walk-through.</p>}
      {data.agents.length > 0 && <section className={styles.contacts} aria-label="Your contacts">
        {data.agents.map((agent, i) => <div key={i} className={styles.person}>
          <AgentAvatar name={agent.name} src={agent.photoUrl} className="size-16 bg-white text-lg text-(--proposal-text) ring-0" />
          <div><h2>{agent.name}</h2>{agent.role && <p>{agent.role}</p>}
            <ContactLinks actions={contactActions(agent)} />
          </div>
        </div>)}
      </section>}
      {agencyActions.length > 0 && <section className={styles.contacts} aria-label="Agency contact details">
        <h2>Contact {data.agency.name}</h2>
        <ContactLinks actions={agencyActions} />
      </section>}
    </div>
    <div className={styles.path}>
      <h2>{selling ? "From appraisal to market" : "From appraisal to a new tenant"}</h2>
      <ol>{steps.map(([heading, description], i) => <li key={heading}>
        <span aria-hidden="true">0{i + 1}</span>
        <div><h3>{heading}</h3><p>{description}</p></div>
      </li>)}</ol>
    </div>
  </section>;
}
