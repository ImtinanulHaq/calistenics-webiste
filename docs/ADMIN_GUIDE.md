# Staff guide

Sign in at /login and open /admin from Account. Staff use email verification until they enrol a TOTP app. Save the single-use recovery codes somewhere private. Owners create and disable staff. Editors manage editorial entries and uploads. Admins also manage members, applications and site settings.

## Find the right editor

Open **Pages** and search by URL, for example `about` or `login`. Edit the title, introduction, details and photos, save, then open the page link to check the result. Owners and admins can also update sign-in, account, dashboard introduction and error page content. Built-in routes keep their addresses. Hiding their content can reveal default text.

Use **Pages → New** to publish a standalone page with a unique lowercase slug such as `training-days`. Add `/training-days` to Navigation to include it in the menu. If validation fails, correct the highlighted issue in the open form. After a timeout, check whether the change saved before submitting again.

Use **Homepage** for the home sections. Edit individual entries under Skills, Programs, Events and Shop to update detail pages. Athletes manage their own profile information. Page editors control content. Changing layouts, form fields, access rules or login behaviour requires a code change.

## Editing sections

1. Edit published name, tagline and location under Brand settings. Use the description field for the override. Clear it to restore the environment value. Keep slugs unchanged. Contact and copyright use the same pattern. Edit logo, favicon, share and avatar through Change image.
2. In Homepage smaller display orders appear first. Keep existing section slugs so each section can find its content. Hero uses title, description, primary link, secondary route and two button labels. The last word occupies its own line. Extra images feed the manual slideshow.
3. In Pages edit copy and images. The legal drafts need local review. Navigation order controls the seven main desktop links and More. Use HTTPS for Social links. SEO uses the first route segment or home as the slug.
4. In Skills use the description for prerequisites, one progression per line and details for mistakes. Featured skills and Reels can appear on Home. Use program steps for weekly sets, reps and rest.
5. Locations use address, place query, schedule and notes. Publish a location before assigning it to an event. Enter Pakistan date and time and capacity. Sample events cannot accept reservations.
6. In Reels paste a public HTTPS Reel URL. Frames load after interaction. Private, deleted or embedding-disabled posts may fail. A link remains.
7. Shop uses category, description, badge details, price visibility and additional images. Keep the catalogue in preview mode. No orders or payments are taken.

## Media and publishing

Upload through Media library. Supply useful alt text and confirm publication rights including guardian permission. Choose gallery for video and provide a description. Wait for ready. Focal points use percentages. Replacement affects every reference. Usage includes soft-deleted content. Detach references before deleting an asset. Hidden assets can still be reached by direct URL. Never upload private data.

Select Change image to pick by alt text. Restore default selects the original record if it still exists. Replacing that file in place also changes the default. Upload a separate asset to preserve the fallback. Preview is a summary. Save drafts with Published unchecked. Deleted content can return to draft. Overview can unpublish samples with confirmation. Republish individually.

## People

Only adult members who opt in can appear in Athletes. An admin must approve them. Editing a profile revokes publication. Review the text for contact details before approval. Join applications are separate. Changing status sends email. Disabling an account revokes sessions. The audit log is read-only through the API. Database operators have broader access.
