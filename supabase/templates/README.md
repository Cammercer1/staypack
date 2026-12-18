# StayPack account emails

[The shared renderer](../../lib/email/account.ts) builds the Team invitation in the app and the **Confirm signup** HTML for Supabase Auth. The files here do not change hosted Auth settings. A Team invitation stays separate from account verification. It has its own expiration, role and private join URL.

After editing the design, refresh the template from the repository root with Node 24.

```sh
node --input-type=module -e "import { signupConfirmationEmail } from './lib/email/account.ts'; console.log(signupConfirmationEmail().html)" > supabase/templates/confirmation.html
npx vitest run lib/email/account.test.ts lib/team/mail.test.ts
```

For **Confirm signup**, use the subject **Confirm your StayPack email address** and the source of [confirmation.html](confirmation.html). Keep `{{ .ConfirmationURL }}` intact so Supabase can complete verification and return the user to the right page. The Team invitation is rendered in the app and never belongs in the Auth template editor.

The illustration at `https://staypack.app/email/roofline.png` must be published with the app before using the illustrated template. The wordmark and illustration are optional for reading the message. All essential text and actions are HTML. Keep styles inline so recipients can read the emails without the app stylesheet.
