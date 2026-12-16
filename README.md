# Complete Drone Imagery website (v2, 3D)

Plain HTML, CSS and JavaScript pages with no build step, plus a small PHP booking system (booking, payments, emails and an admin area) that keeps its data in a MySQL database. The pages work on any host; booking, the contact form and the admin need **PHP hosting** (see "Hosting and setup" below). Vercel and Netlify can't run PHP.

The previous navy version is kept next to this folder in `Website Code v1 (navy)`.

## Pages

| File | Page |
| --- | --- |
| `index.html` | Home: 3D drone hero, who we are, brand message ("We don't just show up with a camera"), stacking service cards, recent work carousel, comparison, ordering steps, FAQ |
| `services.html` | All eight services |
| `pricing.html` | Prices for every package, in nine categories, with a property size picker for real estate |
| `order.html` | Book a shoot in five steps: service, package (and size and add ons), an open date and time, details and address, then review and pay by card or invoice |
| `portfolio.html` | Filterable gallery of 227 photos with a full-screen viewer |
| `about.html` | Fadi's story, key facts, our approach and how the company works |
| `resources.html` | Media services agreement and residential pre shoot checklist, with a note that a creative process guide is coming |
| `contact.html` | Email, phone, social links and a contact form |

Shared files live in `assets/`:

- `css/styles.css`: all styles
- `js/drone3d.js`: the 3D drone (Three.js)
- `js/main.js`: menu, scroll effects (stacking cards, carousel, parallax) and the contact form
- `js/portfolio.js`: gallery photo list, filters and viewer
- `js/prices-live.js`: draws the pricing page from the prices saved in the admin (the prices written in `pricing.html` stay as the fallback)
- `js/pricing.js`: the pricing page (categories, property size, order links)
- `js/order.js`: the booking steps (packages and estimate, calendar of open times, details, review, payment, the confirmation screen)
- `img/logo.png`: transparent version of the HD logo in `Assets/Branding`
- `img/icon-*.png`, `img/apple-touch-icon.png`, `img/favicon.png`: the site icon (see "Site icon" below)
- `img/share.jpg`: the picture shown when a page is shared on social media or in a message (1200 by 630)
- `photos/`: every photo on the site, as WebP in three widths (see "Speed" below)
- `fonts/`: Archivo and Michroma, served with the site
- `docs/`: the media services agreement and the residential pre shoot checklist (PDF)

The booking system lives in four folders:

- `app/`: the PHP code (database, prices and open times, Stripe, emails) and `config.example.php`. Never served to visitors.
- `api/`: what the pages talk to: `catalog.php` (services and prices), `slots.php` (open times), `book.php`, `booking.php`, `pay.php`, `contact.php` and `stripe-webhook.php`.
- `admin/`: the admin area at `/admin/`.
- `storage/`: saved test emails, and the database file when SQLite is used for testing. Never served to visitors.

`.htaccess` does the same job as `vercel.json` on Apache or LiteSpeed hosting (Hostinger, hosting.com): HTTPS, the old WordPress redirects, caching, and blocking `app/` and `storage/`.

`vercel.json` tells Vercel to let browsers keep photos and fonts, so they show at once on the next page and the next visit. `tools/photos.sh` makes the web copies of a new photo.

Two more files sit next to the pages: `favicon.ico` and `site.webmanifest`. Both are part of the site icon.

## Preview locally

The 3D scene is loaded as a JavaScript module, so the pages need to be served over http rather than opened by double-clicking. From this folder:

```bash
python3 -m http.server 4173
```

Then open http://localhost:4173. That shows the pages only. To try booking and the admin too, run PHP's own server instead (PHP 8.1 or newer), with a test database file and emails saved instead of sent:

```bash
DB_DSN="sqlite:$PWD/storage/cdi.sqlite" MAIL_TRANSPORT=log ADMIN_SETUP_KEY=choose-a-local-key APP_URL=http://localhost:4174 php -S localhost:4174
```

Then open http://localhost:4174/admin/ to create a local admin login. Remember that PHP's own server ignores `.htaccess`, so keep this to your own computer.

## How the 3D drone works

- The drone is modeled in code (no 3D file to download) and rendered with Three.js 0.160, loaded from the jsDelivr CDN through the import map in each page's `<head>`.
- **Home page:** one full-screen transparent canvas sits behind the page copy. The drone drops in when the page loads and hovers in a 3/4 view. As you scroll, it swoops down and turns to a top-down view inside radar rings between the "Who we are" cards. It's hidden once the white brand-message section slides over it. The two positions are the elements marked `data-drone-hero` and `data-drone-anchor` in `index.html`.
- **Other pages:** a smaller drone sits in the page header (`data-drone="inline"`) and turns slightly as you scroll.
- **Flight (all pages, all screen sizes):** there is only ever one drone. When you scroll, the drone already on the page lifts off and flies down the page with you, large enough to see clearly (about 13% of the screen width on computers, 72px on phones). On the home page it lifts off from the radar rings in the "Who we are" section; on other pages it leaves the header as soon as you start scrolling. It keeps to one side of a section and drifts slowly across to the other side where that section meets the next. At the end it settles onto the logo in the footer and fades into it. No line or path is drawn, only the drone, with a soft light round it on dark sections and its shadow on the page below it on light ones. It follows the scroll on a soft spring, so it eases into and out of every move and never darts. It turns smoothly to face the way it's flying, banks gently into turns and slowly turns on the spot while hovering. If you scroll very fast it is carried along at the edge of the screen so it never drops out of view. The model has fine detail you can see up close: carbon-fibre arms, finned motors, prop nuts, a GPS puck, battery lights, sensors, rubber feet and a gimbal on dampers.
- **Sections open and close with the flight:** each section opens out as a growing circle from the side the drone comes from, and closes as a shrinking circle into the side it heads to. One section shows at a time: the one above has closed by the time the next has opened. Scroll back up and it all plays in reverse. On the services page each service counts as its own section. The script works this out from the page itself, so it adjusts when sections change size (an FAQ answer opening, the portfolio loading). Visitors who turn on reduced motion see every section open all the time. Links to a section (such as `services.html#food`) land it a little below the top, where it is open.
- **Lighting:** a light slowly circles the drone so highlights move across its glossy shell, the front navigation lights glow and the rear lights double-flash like a real drone's strobes.

## Motion and spotlight

`assets/js/motion.js` runs on every page.

- **Scroll reveals:** on pages with the drone flight, sections open as a whole with the flight instead (see above), so the blocks inside them stay still. Where there is no flight (no WebGL), blocks move in from the side they sit on and turn in 3D as they arrive. Left-hand blocks come from the left, right-hand ones from the right, and centred or full-width blocks rise up tilted back. On phones, where almost everything is full width, blocks take turns coming from the left and right. Each block plays once, the first time it scrolls into view. To add a block, put its selector in the `REVEAL` list at the top of the file.
- **Home headline:** the two lines swing in letter by letter from opposite sides, then the intro and buttons slide in after them (in `styles.css`).
- **Spotlight (desktop with a mouse):** a soft light follows the pointer. Over a card, photo, heading or button it gathers around that element and the rest of the screen dims slightly. If the page scrolls under a still pointer, the light moves with the element and picks up the next one. Cards are listed in `CARDS` in the script.
- Both are turned off for visitors who have reduced motion turned on, and the spotlight is off on touch screens.
- The drone tilts toward the mouse on desktop.
- **Fallback:** if a browser can't run WebGL, or the CDN is unreachable, the HD logo shows in the drone's place.
- **Reduced motion:** visitors who have reduced motion turned on in their system settings get a drone that doesn't drop in or bob (its propellers turn slowly), no carousel pinning and no animated headline.

## 3D depth

- **Scanned ground (in `drone3d.js`):** on the home page a soft beam shines down from the drone's camera onto a ring below it; the dotted ground that used to sit under it was removed at the client's request. The beam fades out as the drone heads down to "Who we are". Each inner-page header drone still hovers over its own small oval patch of dotted ground with the same beam. Both use the drone's existing 3D scene, so no extra graphics load is added.
- **Depth layer (`assets/js/depth.js`, every page):**
  - **Cards and photos** (stat cards, comparison cards, steps, values, resource cards, service photos, portfolio photos and others, listed in `CARDS`) tilt toward the mouse, lift slightly, cast a shadow away from the pointer and catch a glare that follows it. Service photo collages also lean back and forward as they scroll past. On phones every card leans gently as it scrolls instead.
  - **Globe:** the "26 Countries photographed" card has a slowly turning dotted globe with 26 points lit. It turns faster while you hover the card.
  - **3D headings:** big headings have a stacked edge, like letters cut from a block, and the edge shifts away from the mouse as if the pointer were the light. The hero photo also shifts a little against the mouse.
  - **Runway floors:** a 3D grid rolls toward you under "Ready for takeoff?", and a fainter grid sits behind the footer logo, which hovers over it.
- Everything is black and white. It only animates while on screen, and it holds still for visitors who have reduced motion turned on.

## Speed

- **Photos** are WebP files 640, 1080 and 1920 pixels wide (the home hero also 2560), in `assets/photos/` under the same year, month and name they had on the old site. Each image lists all its sizes (`srcset`) with the width it shows at (`sizes`), so phones download the small copy and large screens the sharp one. A full home page scroll now loads about 4 MB of photos on a large screen and under 2 MB on a phone; the old hero photo alone was 5.3 MB.
- **Loading:** the hero photo loads first (`fetchpriority="high"`). Photos further down load as they come near the screen (`loading="lazy"`), early enough that they are there when you arrive. Every photo has its width and height set, so nothing jumps as it loads, and a soft grey shows in its place until it arrives. In the portfolio the first two rows load straight away.
- **Fonts** are served with the site and preloaded, instead of coming from Google Fonts.
- **Three.js** is requested at the same time as the page (`modulepreload`), not after the drone script.
- **The 3D drones** are set up just after the page first paints, so text and photos never wait on them. The flying drone is built in the browser's next quiet moment (straight away if the page opens part way down), and its shaders compile in the background so take off never stutters. The home canvas stops drawing once the flying drone has taken over and the rings have faded. On a slower computer or phone, if frames run slow for a few seconds, the two screen sized canvases step their sharpness down a little (never below 1.25x).
- **Scroll effects** only write styles when something changed: the heading light is set on the headings, not on the whole page, and the spotlight looks for the element under the pointer once a frame. Reveals start as a block's top edge comes on screen, with a short stagger.

## Before launch

1. **Contact form.** Messages go to `api/contact.php`, which saves them under Inquiries in the admin and emails the company. A hidden `website` field catches spam robots.
2. **Photos and PDFs.** All photos and both PDFs live in `assets/` with the site, so nothing loads from the old WordPress site any more and it can be switched off safely. The social share picture (`og:image`) points at `https://completedroneimagery.com/assets/img/share.jpg`, which starts working once the domain points at this site.
3. **Three.js.** The 3D library loads from `cdn.jsdelivr.net`. To host it yourself, download `three.module.js` and the `examples/jsm` folder for version 0.160.0 and point the import map at your copies.
4. **Copy to confirm with the client.** The service descriptions, the "Why one company beats three" comparison, the FAQ answers and the ordering steps were written from the existing website and the service sheet. Check that they match what's actually offered. The ordering steps assume edited media is delivered through the customer portal.
5. **Booking.** Follow "Hosting and setup" below, then place a test booking by card (Stripe test mode) and one by invoice.
6. **Product Promo in the portal.** The site doesn't offer Product Promo, but the Aryeo portal's picker page (`media.completedroneimagery.com/order`) still lists it. Hide that order form in Aryeo so visitors who go to the portal directly don't see it.

## Booking and payments

Booking runs on the site itself. Aryeo stays for what happens after the shoot: the customer portal and photo delivery (the order page links to the portal login).

- **Booking steps** (`order.html`): service, package (with property size and add ons where they apply), date and time, details and shoot address, review. The customer agrees to the Media Services Agreement and chooses how to pay.
- **Open times** come from the hours in the admin (Monday to Saturday, 9:00 AM to 5:00 PM to start with), each package's shoot length, the gap between shoots, the notice needed (24 hours) and how far ahead people can book (90 days). Days off can be blocked. Two people can never book overlapping times. Times are Eastern Time.
- **Prices are worked out on the server** from the database, never taken from the browser.
- **Travel fees:** each area in the admin has ZIP codes and a fee. A ZIP that matches an area picks it; otherwise the customer picks one. An area with no fee set, or "somewhere else", books as a request: the time is held, the total shows "To be confirmed", and the company sets the price in the admin and sends the invoice.
- **Pay by card:** the customer pays on Stripe's own checkout page, so card details never touch this site. The time is held for 40 minutes while they pay. Stripe tells the site when it's paid (`api/stripe-webhook.php`), the booking is confirmed and a receipt is emailed. If they leave checkout, the booking page lets them pay again or switch to an invoice.
- **Pay by invoice:** the booking is confirmed straight away. With Stripe connected, a Stripe invoice (due in 7 days, set in the admin) is emailed with a pay link. Without Stripe, the company sends the invoice itself and marks it paid in the admin.
- **Emails:** the customer gets a confirmation (and a receipt when paid, and a note when the booking is rescheduled, cancelled or completed). The company gets every new booking and contact message, with reply going to the customer.

### The admin (`/admin/`)

- **Dashboard:** upcoming shoots, bookings that need attention, unpaid bookings, new messages.
- **Bookings:** search and filter; open one to change the date and time (it warns about clashes), change the price lines and travel fee, send a Stripe invoice, mark paid (cash, check and so on), cancel or complete it, email the customer and keep notes.
- **Services and prices:** every service, package, price, property size price and add on. Changes show on the booking form and the pricing page straight away. A package can be hidden without deleting it.
- **Areas and travel:** area names, ZIP codes and fees.
- **Hours:** opening hours for each day, time slot length, gap between shoots, notice and days off.
- **Inquiries:** contact form messages.
- **Settings:** business details, payment options, connection checks (Stripe, email, with a test email button), passwords and admin logins.

The admin uses its own login (passwords are stored hashed), signs out after 4 hours idle, limits login attempts and protects every form against forged requests.

## Hosting and setup

The booking system needs **PHP 8.1 or newer with MySQL** and HTTPS. Ordinary hosting such as Hostinger or hosting.com includes all of this, and both read `.htaccess`. Vercel and Netlify only serve files, so `.vercelignore` keeps the PHP folders off Vercel; there the order page would show the email and phone fallback.

1. **Upload** everything in this folder to the site's web folder (usually `public_html`), or connect the GitHub repo in the hosting panel.
2. **Database:** create a MySQL database and user in the hosting panel. The tables are created on the first visit, with the current prices, hours and areas.
3. **Settings:** copy `app/config.example.php` to `app/config.php` and fill it in: database, site address, email, Stripe and a one time `ADMIN_SETUP_KEY`. The same names can be set as environment variables in the hosting panel instead. `config.php` is never committed to git.
4. **First admin login:** open `/admin/`, enter the setup key, your name, email and a password (12 characters or more). Then delete `ADMIN_SETUP_KEY` from the settings. More logins can be added in Settings.
5. **Email:** for Google Workspace, turn on 2 Step Verification for media@completedroneimagery.com, create an app password and put it in `SMTP_PASS`. Send a test email from Settings in the admin.
6. **Stripe** (the company's existing account, test mode first): put the test secret key in `STRIPE_SECRET_KEY`. In Stripe, Developers, Webhooks, add the endpoint `https://completedroneimagery.com/api/stripe-webhook.php` with these events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired`, `invoice.paid`, `invoice.payment_failed`, `invoice.voided`, `charge.refunded`. Put its signing secret in `STRIPE_WEBHOOK_SECRET`. Book once with Stripe's test card, check the booking turns paid, then swap in the live keys only once the client approves.
7. **Check:** in the admin, go through Hours, Areas and travel (ZIP codes and fees), and Services and prices. Then make one test booking each way and check that `https://completedroneimagery.com/app/config.php` shows "Forbidden".

## Search and analytics

- **Titles and descriptions:** each page's `<title>` and `<meta name="description">` name the service area (Northeast Florida). The share preview uses the same text (`og:title`, `og:description`).
- **Business details for Google:** the home page has `LocalBusiness` structured data with the email, phone, hours (Monday to Saturday, 9:00 AM to 5:00 PM), service areas (Northeast Florida, South Georgia, Palm Coast), services and social profiles. Keep it in step with the footer if anything changes.
- **`sitemap.xml` and `robots.txt`** list the eight pages for search engines. Update `lastmod` in the sitemap after big changes.
- **Old WordPress addresses** (`/about/`, `/services/`, `/portfolio/`, `/contact/`, `/documents/`, `/commercial-real-estate-media/` and the two PDFs) redirect to the new pages through `redirects` in `vercel.json` (and the same rules in `.htaccess` on PHP hosting), so links and search results that point at the old site keep working after the domain moves.
- **Preview address:** `vercel.json` tells search engines not to index `complete-drone-imagery.vercel.app`, so only the real domain shows in search results.
- **Google Analytics 4:** paste the Measurement ID (starts with `G-`) into `GA4_ID` at the top of `assets/js/analytics.js`. Until then nothing loads. It only counts visits on `completedroneimagery.com`.
- **Google Search Console:** verify the domain with the TXT record Google gives you (in WordPress.com DNS, where the domain is), then submit `https://completedroneimagery.com/sitemap.xml`.

## Adding portfolio photos

Make its web copies with `tools/photos.sh` (for example `tools/photos.sh ~/Desktop/New-Home.jpg 2027/01`, which needs `cwebp`: `brew install webp`), then add its path (`2027/01/New-Home.jpg`) to the matching category list in `DATA` at the top of `assets/js/portfolio.js`. Give a new photo a new file name: browsers keep photos for a year, so a changed photo under an old name may not show for returning visitors. Category counts update automatically. The gallery shows four photos to a row on computers and keeps its columns level, so there are no gaps at the end. If the new photo isn't the usual 3:2 shape, you can also add its path to the matching group in `SHAPES`, which lets the page lay it out before it loads. Linking to `portfolio.html#food` (or `#residential`, `#events` and so on) opens the gallery already filtered to that category, scrolled to its photos.

The home page's "Recent work" carousel is a fixed list of 10 photos in `index.html` (the `work-card` links). Clicking one opens its category in the portfolio: the part of its `href` after `#` is the category.

## Design notes

- **Colors:** strictly black and white, matching the logo and the previous WordPress site. Black `#000`, white `#fff`, light grey sections `#f1f1f1` and the logo's grey `#a7a7a7` for secondary text. Photos used as section backgrounds are shown in black and white; the home hero photo also has a soft, see-through black shadow along its four edges (`.hero::after` in `styles.css`), which turns fully black only at the bottom edge so the photo runs smoothly into the next section; portfolio photos stay in full color.
- **Type:** Michroma (wide and technical, like the logo lettering) for headings, Archivo for body text. Both are from Google Fonts.
- **Layout:** a floating pill-shaped menu, sticky service cards that stack as you scroll, a 3D carousel for recent work, and a footer with the logo centred on its own row above four columns of links.

## No dashes or divider lines

The client asked for no dashes anywhere on the site:

- **Text:** no hyphens or dashes in the copy ("veteran owned", "street level", phone shown as 904 674 9984). New copy should follow the same rule.
- **Lines:** no thin divider lines between list items, sections, services, FAQ answers or in the footer. They are switched off in one block at the end of `styles.css` ("No divider lines"). The borders round cards, buttons and form fields stay, and so do the two progress bars (the recent work carousel and the order steps). The lines between the four "We come to you with" items on the home page also stay: the client asked for those back.
- **Moving dashes:** the runway under "Ready for takeoff?" has no dashed centre line, and the drone in "Who we are" has no dashed ring round it.

## Site icon

The icon is the same logo, in its own colours, on a black circle with transparent corners, so it shows as a circle with no square background.

- **Browser tabs (computers and phones):** `favicon.ico` (16, 32 and 48px) plus `img/icon-96.png` and `img/icon-192.png`.
- **Google Search:** Google shows the site's favicon next to its results, cropped to a circle; the circular icon above is a multiple of 48px, as Google asks. The business details Google reads (the `LocalBusiness` data on the home page) point at `img/icon-512.png` for the logo. Google only picks up a new icon when it next crawls the home page, which can take days or weeks; asking for a recrawl in Google Search Console speeds it up.
- **iPhone home screen:** `img/apple-touch-icon.png`. iOS always shows home screen icons with rounded corners and cannot show a circle, so this is the logo on black with iOS rounding the corners.
- **Android home screen:** `site.webmanifest` lists the circle icons and `img/icon-maskable-512.png`, which Android crops to the launcher's shape (a circle on most phones).

The logos in the menu bar and footer are transparent, with no square background, and are unchanged. The old square `favicon.png` was replaced with the circular icon.

## Pricing page

Prices are changed in the admin (Services and prices). The pricing page draws itself from those prices when it loads. `pricing.html` also has every price written into the page, which search engines read and visitors see if the booking system can't be reached, so after changing prices in the admin, update `pricing.html` too (or ask a developer to).

- **Changing a price in `pricing.html`:** find the category by its heading and edit the `price-amt` number. The two real estate packages show a price for each property size: edit the rows in the `rates` list, and also the large `price-amt` number above if you change the first size.
- **Real estate add ons** are in the block with `id="add-ons"`.
- **Links:** each category has its own address, such as `pricing.html#sports` or `pricing.html#event-videography`.
- **Order now** opens the booking page on that service with the package (and property size) already picked.
- **Food Photography** has no prices yet: it says "Prices coming soon" with links to book online or ask for a quote. Add the prices in the admin when the price sheet arrives.
- **Custom quote boxes** (such as "Over 40 people") are set for each price group in the admin.
- **Prices count up from $0** as you scroll down to them and when a category is opened; picking a property size runs them from the old price to the new one. For visitors who have reduced motion turned on, they just show. The speed is `LENGTH` in `pricing.js` (milliseconds).
- **The drone** flies behind the cards on this page (`data-drone-behind`), so it never covers a price. Below 1240px wide there's no margin for it, so it fades out while the prices fill the screen and comes back after them.
