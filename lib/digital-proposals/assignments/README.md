# Agency proposal designs

These files are reviewed onboarding configurations for `digital_proposal_assignments.defaults`.
The database row is the live source of truth; editing a JSON file alone does not update an account.
Validate with `assignmentSchema` before saving and increment the assignment version when revising a saved design.

`havenly.json` is assigned to Havenly Property (`55e0a778-9604-4725-975f-657cb83b17e2`).
Its Manrope font, blue `#009eca`, white background, charcoal `#212121` and square controls come from
https://www.havenlyproperty.com.au/ (reviewed 12 October 2026). Supporting blue and neutral tones are
adapted for proposal charts; dark button text keeps the bright blue readable.
The digital font is self-hosted in `public/fonts`, with its SIL Open Font License alongside it.

Design assignments affect new appraisals and editable previews. `applyAssignment` owns the cover title, subtitle, recipient line and comparison heading through
`defaults.content`. It preserves selected agents, page order/visibility, documents and links while
applying the account design and page definitions.
Published proposals retain the brand and data in their version snapshot until republished.

## Havenly management service (design version 2)

The service page is enabled between comparable listings and Next steps. Its copy, image and
experience statement live in the assignment and are frozen into each publication. No account
agents are added by this page. The blank legacy service placeholder becomes this configured page;
subsequent choices to hide it are preserved.

Source notes, reviewed 12 October 2026 (copy is adapted, not quoted):

- [Manage with us](https://www.havenlyproperty.com.au/pages/real-estate/manage-with-us): tailored short-, long- and hybrid-leasing strategies; bedroom photography.
- [About us](https://www.havenlyproperty.com.au/pages/real-estate/about-us): Gold Coast and Brisbane team, marketing, compliance and guest experience.
- [Guest experience](https://www.havenlyproperty.com.au/pages/real-estate/blog/17668/guest-experience-the-secret-to-stronger-short-term-rental-performance): bookings, turnovers, cleaning, maintenance, communication and thoughtful arrivals.
- [Shannyn Laird](https://www.havenlyproperty.com.au/pages/real-estate/agent/28576/shannyn-laird): **founder** has more than 15 years of property experience and held senior roles at an international short-term rental company; this is not Havenly's trading history.

The service renderer must be deployed before the version 2 assignment is used on another
environment. No database schema change is needed.

## Havenly rental appraisal (lease design version 1)

`havenly-lease.json` supplies the default for Havenly Property’s lease workspace when there is
no saved lease assignment. A saved row for this agency and kind takes precedence. If one
exists, review it before applying these defaults and increment its version. Leave the STR
and sales rows unchanged. Deploy the app and public viewer together before using this design.

The service page adapts the brand, photo and founder background documented above. The annual
rent illustration starts at 52 paid weeks. Adjusting the time between tenants changes only the
visitor’s illustration. The reviewed rent, selected comparables and published PDF stay unchanged.

In development, open `/dev/haven-properties/lease-appraisal?view=proposal` for Ferny Avenue.
Add `&fixture=hamilton` for Hamilton Avenue or use `?view=embedded` for the editor width.
Both examples use sample contact details and run without a database connection.

## Havenly sales appraisal (sales design version 1)

`havenly-sales.json` is the fallback for Havenly Property’s sales workspace. An existing
assignment for the same agency and kind takes precedence. The brand, local coverage,
service photography and founder background use the sources above. The selling methods
are options for discussion. No sale method, fee or result is assumed.

The chart uses positive, disclosed prices from the selected sold properties. Its shaded
range is the reviewed appraisal. It opens on the sale nearest the centre of that range.
Prices for current listings keep their qualifiers and stay out of the chart. Only the
seller’s browser calculates the cost illustration. Closing the calculator clears it.
The formal PDF uses the separate frozen report as before. The standalone proposal print
fallback includes both campaign options and excludes the interactive cost illustration.

Deploy the app and public viewer together. Existing editable appraisals adopt this design
when the workspace loads. Existing public links keep their frozen versions until republished.
No database migration or change to the lease or short-term rental assignments is required.

For development, open `/dev/haven-properties/sales-appraisal` for synthetic sales data
with sample contact details and the Gold Coast playground photos. Use `?fixture=mixed`
for sold and for-sale records or `?view=embedded` for the editor width.
