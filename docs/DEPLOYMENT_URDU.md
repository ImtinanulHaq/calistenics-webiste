# Free website deploy karne ka tareeqa

## Apne computer par website chalayein

VS Code mein project folder khol kar Terminal → New Terminal par click karein. Agar pehle se isi computer par kaam kar rahe hain to yeh commands chalayein.

```bash
cd "$HOME/Documents/Calisthenics Website"
docker compose up -d --build --wait
docker compose ps
```

Backend aur proxy healthy ho jaayen to [website](http://localhost:8080), [login](http://localhost:8080/account), [OTP inbox](http://127.0.0.1:8025) aur [admin](http://localhost:8080/admin) kholein. Local email Mailpit mein aati hai. Naye computer par Docker Engine aur Compose install karein. Pehli dafa repository ke folder mein agar `.env` nahi hai to **pehle** `scripts/setup` chalayein. Phir upar wala Compose command chalayein. Bilkul naye database mein Owner banane ke liye `docker compose exec backend python manage.py create_owner` chalayein. Purana Owner ho to seedha login karein.

| Kaam | Command |
|---|---|
| Rozana start | `docker compose up -d --wait` |
| Code change ke baad | `docker compose up -d --build --wait` |
| Band karna | `docker compose stop` |
| Masla dekhna | `docker compose logs --tail=80 backend migrate proxy` |

Docker daemon ka error ho to Docker start karein. `docker compose down -v` se database aur photos delete ho sakti hain. Purani `.env` ko replace na karein.

## 1. Accounts aur tools

[GitHub](https://github.com), [Supabase](https://supabase.com/dashboard), [Brevo](https://app.brevo.com) aur [Render](https://dashboard.render.com) par account banayein aur inbox se verify karein. Free ya Hobby ke saath Free instance chunein. Payment ki approval maange to ruk jaayein.

GitHub mein Settings → Password and authentication, Supabase mein Account → Security, Brevo mein My profile → Security aur Render mein Account Settings → Security kholein. Two-factor authentication enable karein. Authenticator app se QR scan karke code daalein. Recovery codes offline rakhein. Google ya GitHub se sign-in ho to us par bhi 2FA lagayein. Doosri window mein login test karein.

Ubuntu par `sudo apt install age openssl python3` chalayein. `docker info` aur `age --version` ka output check karein. Project terminal mein ek baar `scripts/render-secrets` chalayein. `.env.render`, `secrets/backup.key` aur `secrets/recipient` banenge. Pehle se maujood files sambhal kar rakhein. Backup private key, Django secret aur OTP pepper ki secure offline copy banayein. Secrets chat ya screenshot mein mat bhejein. Leak ho jaayein to revoke karke naye banayein.

**Online site alag hogi.** Local accounts, photos aur edits khud online transfer nahi honge. Online ke liye naya khaali project use karein.

## 2. Supabase database aur storage

1. Dashboard → New project → Free organization → naam `fitness` → region Singapore → database password generate karke save karein → Create new project. Green status ka intezar karein. Lamba random letters aur digits wala password URL mein lagana aasaan hai.
2. Project Settings → Data API ya Integrations → Data API kholein. **Enable Data API** off karke Save karein. Exposed schemas mein `fitness` kabhi add na karein. Django apni tables alag schema mein banata hai. Setting confirm na ho to deploy rok dein.
3. Connect → Connection String → Session pooler → URI chunein. `postgresql://` se shuru hone wali poori line copy karein. Username mein project reference, host mein pooler, port **5432** aur end par `/postgres` hona chahiye. Password placeholder brackets samait hata kar URL-encoded password lagayein. Query parameters hata dein. `.env.render` mein `DATABASE_URL=` ke baad ek line mein bina quotes ke paste karein. Timeout aaye to host aur port dekhein. SSL lazmi hai. Agar pooler hostname ke liye valid CA hai to Render → Environment → Secret Files mein `pooler.crt` aur Environment mein `PGSSLROOTCERT=/etc/secrets/pooler.crt` set kar sakte hain.
4. Project Settings → General → Reference ID ko `SUPABASE_PROJECT_REF` mein daalein. Storage → New bucket → naam `fitness-media` → Public off → Create. JPEG, PNG, WebP aur MP4 (`image/jpeg`, `image/png`, `image/webp`, `video/mp4`) allow karein aur 25 MB limit rakhein. Storage → Settings → S3 Connection → zaroorat ho to enable karein → New access key. ID, secret aur region ko `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` aur `S3_REGION` mein save karein. Singapore ka region aam tor par `ap-southeast-1` hai. S3 keys se har bucket access ho sakti hai. Inhein server par rakhein. Media link 15 minute ka hota hai. Expire ho to page refresh karein. Private maloomat public page par publish na karein.
5. Deploy ke baad Project Settings → API Keys → Publishable key dekhein. Terminal mein `scripts/check-data-api` chala kar project reference aur publishable key local prompt mein dein. Har result denied ya unexposed hona chahiye. Network error ya ghalat key se test confirm nahi hota. Access milay to Data API foran off karein. SQL Editor → New query mein `select has_schema_privilege('anon','fitness','usage'), has_schema_privilege('authenticated','fitness','usage');` likhein aur Run karein. Dono answers false hone chahiye.

## 3. Brevo email

Settings → Senders, Domains, IPs → Senders → Add a sender mein apna naam aur apni email dein. Inbox wala code daal kar Verified dekhein. Settings → SMTP & API → API Keys → Generate a new API key → naam `fitness-render` → Generate. Isay `.env.render` mein `BREVO_API_KEY` ke saamne rakhein. `FROM_EMAIL` mein verified address aur `SENDER_NAME` mein naam likhein. SMTP password kaam nahi karega. Email block ho to transactional account ki activation dekhein.

Domain na ho to OTP bhejne wala address `t-sender-sib.com` ke subdomain par nazar aa sakta hai. Spam folder bhi dekhein. Launch ke liye apna domain behtar hai. Domains → Authenticate mein DKIM aur DMARC ke steps follow karein. [Brevo ke rules](https://help.brevo.com/hc/en-us/articles/14925263522578-Comply-with-Gmail-Yahoo-and-Microsoft-s-requirements-for-email-senders)

## 4. GitHub secrets

[Repository](https://github.com/ImtinanulHaq/calistenics-webiste) kholein. Private rakhna behtar hai. Badalna ho to Settings → General → Danger Zone → Change visibility → Private par warning parhein. Settings → Secrets and variables → Actions → New repository secret kholein. Ek secret ka naam **DATABASE_URL** rakh kar pooler URI dein. Doosra **AGE_RECIPIENT** hai. Is mein `secrets/recipient` ki ek public line dein. Dono naam list mein dekhein. `backup.key` kabhi upload na karein. Public repo mein artifact doosre log bhi dekh sakte hain. Workflow sirf encrypted dump upload karta hai. Write access kam logon ko dein aur workflow changes review karein.

## 5. Render service

Render Dashboard → New → Blueprint → Connect GitHub → repo ki permission dein → `ImtinanulHaq/calistenics-webiste` → branch `main` → `render.yaml`. Ek Docker web service, Free aur Singapore check karein. Paid disk, database ya worker add na karein. Repo na aaye to GitHub App permissions dekhein. Naam liya hua ho to Blueprint mein service name badlein.

## 6. Environment variables

Blueprint ke boxes mein har value `.env.render` se alag copy karein. Baad mein Render → service → Environment → Edit → Save and deploy se badal sakte hain.

| Box | Kya daalna hai |
|---|---|
| DJANGO_SECRET_KEY, OTP_PEPPER | Script se bani do alag values |
| DATABASE_URL, SUPABASE_PROJECT_REF | Session URI aur project reference |
| S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_REGION | Storage ID, secret aur region |
| FROM_EMAIL, BREVO_API_KEY, SENDER_NAME | Verified address, HTTPS API key aur naam |
| BRAND_NAME, BRAND_TAGLINE, BRAND_LOCATION | Brand, chhoti description aur shehar |
| MAPS_KEY | Optional browser key. Maps Embed API aur apni HTTPS site tak restrict karein. Billing se bachne ke liye khaali chhor dein. |
| RENDER_EXTERNAL_HOSTNAME | Render khud deta hai. Sirf local command file mein localhost rehne dein. |

## 7. Pehla deploy

Apply Blueprint ya Deploy click karein. Service → Events → latest deploy → Logs mein migrations, phir Gunicorn aur Live status dekhein. Pehli baar photos upload hone mein waqt lagta hai. Migration fail ho to pehla error dekhein, fix karein aur Manual Deploy → Deploy latest commit karein. HTTPS link kholein. `/healthz` aur `/readyz` par true aana chahiye. Step 2.5 ka public-key test karein. `/skills/planche` refresh karein. Browser Developer Tools → Network → document → Response Headers mein HSTS aur CSP, aur Console mein blocked files dekhein. Cloudflare client IP sirf is [public Free setup](https://render.com/articles/host-pocketbase-on-render) ke liye trust hota hai. Private callers add karne se pehle proxy settings review karein.

## 8. Online Owner banayein

Pehle check karein ke `.env.render` online project ki hai. Project terminal mein `scripts/render-admin create_owner` chalayein. Docker image banegi. Apni email aur 15–128 characters ka unique password do baar dein. Typing chhupi rahegi. “Owner created” aayega. Is email par pehle normal signup na karein. Existing account ka role automatically change nahi hota. Error aaye to pooler URI aur password breach check ke liye internet dekhein.

## 9. OTP test

`scripts/render-admin send_test_email` chalayein aur apna inbox dein. Accepted ke baad email khud check karein. Brevo → Transactional → Logs bhi dekhein. Online `/account` par Owner email, password aur OTP dein. Existing test account se logout aur password reset test karein. Code 10 minute mein expire hota hai. Paanch attempts milte hain. Resend ke liye 60 seconds rukhein. Spam, sender aur quota dekhein. Account → Security mein authenticator lagayein aur recovery codes save karein. Rate limits alag test account par check karein.

## 10. Admin setup

`/admin` → Brand settings, Homepage, Pages, Navigation aur Social mein apni details daalein. Consent, sample events aur legal content review karein. [Admin guide](ADMIN_GUIDE.md) dekhein. Chhoti photo upload karke redeploy ke baad check karein. Phone aur desktop par dono themes dekhein. Photo maximum 6 MB aur 8 megapixels hai. Video 25 MB aur 1080p tak rakhein. Free CPU par lambi video ka timeout ho sakta hai.

## 11. Domain agar hai

Free onrender.com URL bhi chalega. Apna domain ho to Render → Settings → Custom Domains → Add karein. DNS records apni domain company ke dashboard mein bilkul waise hi daalein. Environment mein `DOMAIN` ke saamne sirf hostname dein. Verify click karke HTTPS ka intezar karein. Masla ho to DNS dobara check karein. Brevo authentication alag karni hai.

## 12. Website update

Content admin se save karke refresh karein. Code change ke liye [developer setup](TESTING.md) ke baad `make test`, phir `git status`, sirf intended files stage, commit aur `git push origin main` karein. GitHub → Actions ke checks dekhein. Pass hone ke baad Render → Manual Deploy → Deploy latest commit karein. Automatic code deploy off hai.

## 13. Rollback

Edits rok dein. Render → Events → previous successful deploy → Rollback agar option mile. Warna `git revert COMMIT_ID` karke push aur manual deploy karein. Dono health links dekhein. Database aur media purane version par khud wapas nahi jaate. Pehle migration compatibility check karein.

## 14. Backup aur restore

1. GitHub → Actions → Daily encrypted database backup → Run workflow → main → Run workflow. Green hone par run kholein, artifact download aur unzip karein. `fitness.dump.age` milegi. Roz 21:17 UTC ko schedule hai. Saat din baad artifact expire hoga. Offline copies rakhein. Red ho to pehla failed step, dono secrets aur Supabase status dekhein. Expired OTPs, sessions aur counters saaf hote hain. Unverified signup sirf challenge ki shakal mein save hota hai.
2. Edits rok kar `scripts/cloud-db backup backup.dump.age` chalayein. Hidden prompt mein pooler URI daalein. Photos ke liye alag `scripts/storage backup media.tar.age` chalayein. Yeh `.env.render` aur age recipient use karega. Dono encrypted files saath aur key alag safe jagah rakhein. Har dafa naye filenames dein.
3. Quota available ho to naya khaali Free project banayein, Data API off karein aur khaali private bucket banayein. `scripts/cloud-db restore fitness.dump.age` chala kar **naye project ki URI** dein. Row count aayega. Existing fitness schema par restore ruk jaata hai. `.env.render` ko `.env.restore` mein copy karein. Naye project ka reference, region, database URI aur S3 keys daalein. `scripts/storage restore media.tar.age` chalayein. Storage mein file count dekhein. Beech mein ruk jaaye to naya khaali target use karein.
4. Purane Django secret aur OTP pepper sambhal kar rakhein. Restore test karke Render settings, local command file aur GitHub database secret badlein. Redeploy ke baad login, media aur health links check karein. Verification tak purana project rakhein. Private age key kho gayi to backup decrypt nahi hoga.

## 15. Har mahine

[Render](https://render.com/docs/free) usage aur logs dekhein. 15 minute traffic na ho to site so jaati hai. Pehli visit ek minute ya zyada le sakti hai. Workspace ko 750 free hours mahana milte hain. [Supabase](https://supabase.com/pricing) mein 500 MB database, 1 GB Storage aur [50 MB per file](https://supabase.com/docs/guides/storage/uploads/file-limits) ki limit hai. Ek hafta activity na ho to project pause ho sakta hai. Daily jobs uptime ki guarantee nahi hain. [Brevo](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan) ki 300 emails rozana hain. App 290 attempts per UTC day rakhti hai. GitHub Actions minutes, artifacts aur schedules dekhein. Restore test karein. Quota 80% tak aaye ya slow start aur email delays members ko affect karein to paid plan par ghaur karein.

## 16. Aam errors

- 502 par pehle thora intezar karein, phir Events aur Logs dekhein. Ready 503 ho to Supabase pause, port, password aur TLS check karein.
- CSRF 403 par exact HTTPS hostname aur DOMAIN check karein. Refresh karke login karein.
- Photo na aaye to refresh, bucket, region, keys, size aur quota dekhein.
- OTP na aaye to Brevo logs aur quota dekhein. Email response ke baad usi worker se jaati hai. Restart ke waqt delivery ruk sakti hai.
- Key leak ho to foran revoke karke nayi value har jagah update karein. Django key authenticator secrets ke liye bhi use hoti hai.

## Website ka content update karein

`/account` se login ke baad `/admin` kholein. Brand settings mein whatsapp ki **Setting value** international format mein dein, jaise `+923098939584`. Contact email, Instagram aur Facebook ki example values bhi isi jagah replace karein. Locations mein draft ka sahi address, tasveer aur Maps link daal kar publish karein. Shop mein price aur stock confirm kar ke **Show price** aur **Available for orders** select karein. Public signup band hai. Community members aur Athletes mein alag records banayein.

Instagram se automatic data ke liye optional `META_OEMBED_TOKEN` aur professional account ke liye `INSTAGRAM_ACCESS_TOKEN` local `.env` ya Render → Environment mein rakhein. Token ke baghair title aur cover khud add kar sakte hain. [Admin guide](ADMIN_GUIDE.md) mein tamam steps hain. Deployment ke baad PDF, video aur photo upload karke dobara deploy karein aur teenon URLs verify karein.

JSON se records add karne ke liye [Add Data Using Code ki guide](IMPORTS.md) dekhein.
