# Add Data Using Code

Owners and admins can open **Admin → Add Data Using Code**. Editors, members and visitors cannot access the importer. No AI account or key is needed by the website. The AI tool you choose only sees what you give it.

## Pehli dafa import kaise karein

1. [Account](http://localhost:8080/account) se login karein. [Admin](http://localhost:8080/admin) mein **Add Data Using Code** kholein. Phone par pehle dashboard menu kholein.
2. **Import into** se section select karein. Misal ke taur par FAQ select karein. **Download JSON Template** ya **Copy JSON Syntax** dabayein.
3. Apne AI tool mein template dein. Neeche wali request copy kar sakte hain. Kisi ka password, API token ya private information share na karein.

> Use the attached JSON Schema to produce a downloadable UTF-8 .json file with 10 beginner FAQs about calisthenics. Return only the completed import object matching the first example. Give each question a unique lowercase slug. Use create and set published to false for drafts. Omit unused optional fields. Do not return the schema, Markdown or extra notes.

4. AI se mili hui completed file **Choose JSON file** se select karein ya **Paste JSON** mein paste karein. Original template mein instructions hain. Sirf example dekhne ke liye **View fields and example → Use example** kholein.
5. Agar photos ke links hain to permission confirm karein. **Validate and preview** dabayein. Koi error aaye to us record par **Edit** karein, field theek karein aur **Save and validate** dabayein. Tasveer download na ho to library se photo select karein ya apni image upload karein.
6. Har record check karein. **Skip record** usay import se nikaal deta hai. Agar title milta hai to slug aur purana data verify karein. **Update existing** sirf wohi fields badalta hai jo aap file mein dete hain.
7. Saare ready records aik saath save karne ke liye **Confirm import** dabayein. Agar aik aik karke **Approve** use karte hain to har included record approve karna hoga. Edit ya skip karne se approval marks reset hote hain.
8. Summary check karein. Drafts apne admin section mein milenge. Public website par dikhane ke liye Published on karein. Agar timeout aaye to pehle **Import History** check karein.
9. **Import History → Roll back batch** se nayi entries Trash mein jayengi aur updates ki purani values wapas aayengi. Baad mein edit ho chuki entry, booking ya linked event ho to poora rollback ruk jayega. Uploaded files Media library mein rahengi.

## File format and section keys

The template is a JSON Schema (Draft 2020-12). Its **examples** array contains a sample import object. Upload one completed object per section. Every template comes from the same backend definitions that drive the edit form. Each field lists its type, instructions and example. Creation requirements are under **then**. Check values against the database using preview.

```json
{
  "schema_version": "1.0",
  "section": "faq",
  "operation": "create",
  "records": [
    {
      "slug": "practice-frequency",
      "title": "Can I attend a practice session?",
      "body": "Contact the team for the next confirmed session.",
      "published": false
    }
  ]
}
```

For a minimal athlete or community profile, supply only `slug` and `title`. A level, biography, achievements, skills, social links and photo can be added later. The preview shows missing fields under **Not provided**. New entries default to drafts. Use `published: true` to make a record public. Omitted, null or blank optional values leave stored information intact during updates. An explicit empty list clears that list.

Image placeholders are drawn locally. They create no files or library records. A cover or first extra photo takes precedence. Edit the entry in its section to attach a real image at any time. A video link alone does not request a remote cover.

The pair of section and slug identifies a record. Use **create** for new records. **skip** creates new slugs and skips existing or repeated ones. **update** matches an existing slug and requires at least one change field. No names are used for automatic updates. Similar names generate a warning. Restore a trashed record manually before updating it. The matching option for each row can override the file operation.

| Section | What to supply |
|---|---|
| programs | Program text, difficulty, weekly steps and photos. Attach PDF files in Programs after import. |
| skills, movements | Prerequisites, progression steps as an ordered list and common mistakes. |
| events | Time with UTC offset, capacity and optional published location slug. Import locations first. |
| athletes | Name in title, introduction in body, about in details, level in category, skills in steps, portrait in image. Optional social profiles. |
| community | Name and optional level, portrait and experience. No login is created. |
| shop | Product name, price, show_price, available, cover and extras. Verify stock before publishing. |
| reels | One YouTube or Instagram URL in link, or one ready MP4 library ID in video. Use image for a custom cover. |
| locations | Address in body, place query in category, schedule in steps and Maps URL in link. |
| faq | Question in title and answer in body. |
| settings | Contact, WhatsApp, Instagram, Facebook and brand values use their existing setting slug and body. Artwork uses image. |
| homepage, pages | Existing homepage slots and built-in pages use their current slugs. Pages also accepts new standalone pages. |
| social, navigation, seo | Profile links, menu destinations and search metadata. |
| activities, achievements | Community news, text and pictures. |

## Limits and safeguards

- UTF-8 files up to 1 MB and 100 records. For larger sets use several batches. A preview lasts 15 minutes. Revalidate if content changed.
- Photos accept a ready library UUID or a public HTTPS link. The server checks DNS results, pins the connection to a public IP, verifies TLS, rejects redirects and decodes JPG, PNG and WebP up to 6 MB and 8 megapixels. Use up to 10 extras per row and 30 remote images per batch, subject to 1.5 MB per processed image and 20 MB combined. Staged previews are cached for up to 30 minutes. Permanent copies use the normal WebP storage path on confirmation.
- Manual uploads create library files immediately. Video files go through the existing upload and processing flow. Remote video links remain provider embeds. Do not use a private storage link with a token.
- A failed validation blocks confirmation until corrected or skipped. The batch, snapshots and audit entry commit together. A database failure leaves no partial content. Rollback checks the saved versions before restoring. The latest 100 batch reports appear in history. Database backups include the history and snapshots.
- Development entry points are `backend/apps/core/importer/schema.py`, `engine.py`, `media.py` and `views.py`. Include new editorial fields explicitly in the section allowlist and examples. This keeps internal model fields out of imports. Run `make verify`, `make test-imports` and `make test-render` before release.
