# Architecture rules
- Technical order intake lives in a typed browser-safe module and is stored in orders.technical_data; keep device credentials and internal notes out of customer PDFs and public queries.
- Preserve graphics order fields and production statuses when adding technology workflows so existing orders remain editable.
- Resolve application privileges exclusively from public.user_roles; profile fields and email addresses must never grant access.
- Role-check SQL helpers use a fixed search path and security-definer reads to avoid recursive RLS; order item replacement runs as the authenticated caller so table policies still apply.
- The storefront progressively reveals the full available catalog with an intersection observer and a manual fallback, without duplicating products.
- Technical photos use private storage paths in orders.technical_data and temporary signed URLs; PDF downloads use the caller's session so evidence is never public.
- Mascot behavior belongs to a browser-safe typed controller; the shown photo is chosen by the pure pickPose(state, dragMotion) over the official pose map in mascot-assets.ts, never mirrored, so pose rules stay testable.
- Mascot context uses only observed router/image lifecycle and visibility events or explicit local outcome props; do not synthesize business events or introduce network/audio side effects.

- Account password fields use the shared PasswordInput with local visibility state so reveal controls stay accessible and never submit forms.
