# Staff guide

Sign in at /account and open /admin from Account. Staff use email verification until they enrol a TOTP app. Save the single-use recovery codes somewhere private. Owners create and disable staff. Editors manage editorial entries and uploads. Admins also manage community profiles and site settings. Public signup is disabled.

## Find the right editor

Open **Pages** and search by URL, for example `about` or `login`. Edit the title, introduction, details and photos, save, then open the page link to check the result. Owners and admins can also update sign-in, account, dashboard introduction and error page content. Built-in routes keep their addresses. Hiding their content can reveal default text.

Use **Pages → New** to publish a standalone page with a unique lowercase slug such as `training-days`. Add `/training-days` to Navigation to include it in the menu. If validation fails, correct the highlighted issue in the open form. After a timeout, check whether the change saved before submitting again.

Use **Homepage** for the home sections. Edit individual entries under Skills, Programs, Events and Shop to update detail pages. Staff manage athlete and community profiles separately from login accounts. Page editors control content. Changing layouts, form fields, access rules or login behaviour requires a code change.

## Editing sections

1. Edit published name, tagline and location under Brand settings. Use the description field for the override. Clear it to restore the environment value. Keep slugs unchanged. Contact and copyright use the same pattern. Edit logo, favicon, share and avatar through Change image.
2. In Homepage smaller display orders appear first. Keep existing section slugs so each section can find its content. Hero uses title, description, primary link, secondary route and two button labels. The last word occupies its own line. Extra images feed the manual slideshow.
3. In Pages edit copy and images. The legal drafts need local review. Navigation order controls the seven main desktop links and More. Use HTTPS for Social links. SEO uses the first route segment or home as the slug.
4. In Skills use the description for prerequisites, one progression per line and details for mistakes. Featured skills and Reels can appear on Home. Use program steps for weekly sets, reps and rest.
5. Locations use address, Google Maps share link, place query, photos, schedule and notes. Verify the draft location before publishing. Publish a location before assigning it to an event. Enter Pakistan date and time and capacity. Sample events cannot accept reservations.
## Media and publishing

Upload through Media library. Supply useful alt text and confirm publication rights including guardian permission. Use Reels & videos for clips. Wait for ready. Focal points use percentages. Replacement affects every reference. Usage includes soft-deleted content. Detach references before deleting an asset. Hidden assets can still be reached by direct URL. Never upload private data.

Select Change image to pick by alt text. Restore default selects the original record if it still exists. Replacing that file in place also changes the default. Upload a separate asset to preserve the fallback. Preview is a summary. Save drafts with Published unchecked. Deleted content can return to draft. Overview can unpublish samples with confirmation. Republish individually.

## Contact and ordering

Under **Brand settings**, select Edit for the named row, change **Setting value**, keep it published and save. Check the public page in another tab after refresh.

| Row | What to enter |
|---|---|
| whatsapp | Country code and number, e.g. +923098939584 for 03098939584. This controls the shared contact and ordering buttons. |
| contact | Your public inbox. The example address is inactive. Login and transactional email settings are separate. |
| instagram, facebook | HTTPS profile links. Replace the inactive your_community samples. Use Social links for additional networks. |

In **Shop**, set the name, category, description, details, price in PKR, main photo and additional photos. Check **Show price** for a public price. Check **Available for orders** when stock is confirmed. Save with Published enabled. Test the detail page. WhatsApp prepares the item name, visible price and link. Instagram opens your profile. The customer sends the message and you confirm quantity, delivery, advance payment and dispatch privately. No payment is collected on this site. Edit the shared instructions under **Pages → shop**.

## Profiles and files

- **Community members** controls the directory and count. Add a name, level, portrait and optional experience. **Athletes** also requires a picture, introduction, about text and unlocked skills, one per line. Social contacts are optional. Confirm publication consent first. Removing a listing leaves login accounts intact.
- **Programs** accepts an optional PDF up to 5 MB. Choose a clean unencrypted file, save and test the published download. Replace or remove it in the same editor. PostgreSQL backups include these documents.
- **Events**, **Locations**, profiles, products and other illustrated entries support a library image or direct upload. Check the preview, adjust the crop, confirm rights, use **Upload and attach**, then save the entry. Uploading alone creates a library asset.
- **Reels & videos** accepts a YouTube or Instagram link or a short video upload. Local Compose accepts MP4/WebM. On Render, [prepare an H.264 MP4 locally](DEPLOYMENT.md#preparing-videos-for-render) before uploading, up to 3 minutes and 25 MB. Homepage loops are limited to 20 seconds. Verify the suggested text and cover or enter your own. Deleted, private and embed-disabled posts may fail. Upload only clips you have rights to publish.
- Keep both database and media backups. Uploaded photos and processed videos use persistent Docker volumes locally and the configured object bucket on Render. Treat all published URLs as public.

## Editorial references

The guide and FAQ can be updated through Pages, Movements and FAQ. For background see [competition formats](https://wswcf.org/competitions/competition-types-and-differences/), [Pakistan's federation listing](https://wswcf.org/members/Pakistan/) and [the 2022 championship](https://www.gornation.com/blogs/news/calisthenics-world-championship-2022).

## Bulk content

See [Add Data Using Code](IMPORTS.md) for AI templates, JSON uploads, review and rollback.
