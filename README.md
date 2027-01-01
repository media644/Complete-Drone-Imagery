# Complete Drone Imagery website (v2, 3D)

Plain HTML, CSS and JavaScript pages with no build step. Booking, payments, the contact form and the admin dashboard come from a small PHP booking system kept in its own repo, `media644/Admin-Dashboard` (see "Booking and payments" below). The pages work on any host; the booking system runs as its own Vercel project (from a Docker image) or on PHP hosting.

The previous navy version is kept next to this folder in `Website Code v1 (navy)`.

## Pages

| File | Page |
| --- | --- |
| `index.html` | Home: 3D drone hero, who we are, brand message ("We don't just show up with a camera"), stacking service cards, recent work carousel, comparison, ordering steps, FAQ |
| `services.html` | All eight services |
| `pricing.html` | Prices for every package, in nine categories, with a property size picker for real estate |
| `order.html` | Book a shoot in five steps: service, package (and size and add ons), an open date and time, details and address, then pay in full by card, Apple Pay, Google Pay, PayPal, bank account or transfer. Residential real estate can also book now and pay later. The confirmation links to the agreement to sign |
| `portfolio.html` | Filterable gallery of 227 photos with a full-screen viewer |
| `about.html` | Fadi's story, key facts, our approach and how the company works |
| `resources.html` | The creative process, the media services agreement, the privacy policy, a client guide for each service and the residential pre shoot checklist, under headings. More are added in the admin |
| `privacy.html` | The privacy policy, word for word as in `assets/docs/Privacy-Policy.pdf`. A new version is changed in both |
| `contact.html` | Email, phone, social links and a contact form |

Shared files live in `assets/`:

- `css/styles.css`: all styles
- `js/drone3d.js`: the 3D drone (Three.js)
- `js/main.js`: menu, scroll effects (stacking cards, carousel, parallax) and the contact form
- `js/portfolio.js`: gallery photo list, filters and viewer
- `js/prices-live.js`: draws the pricing page from the prices saved in the admin (the prices written in `pricing.html` stay as the fallback)
- `js/pricing.js`: the pricing page (categories, property size, order links)
- `js/order.js`: the booking steps (packages and the current total, calendar of open times, details, the checkout, the confirmation screen)
- `img/logo.png`: transparent version of the HD logo in `Assets/Branding`
- `img/icon-*.png`, `img/apple-touch-icon.png`, `img/favicon.png`: the site icon (see "Site icon" below)
- `img/share.jpg`: the picture shown when a page is shared on social media or in a message (1200 by 630)
- `photos/`: every photo on the site, as WebP in three widths (see "Speed" below)
- `fonts/`: Archivo and Michroma, served with the site
- `docs/`: the client documents (PDF), with a picture of each first page in `docs/preview/` and the pages shown while ordering in `docs/pages/`. The same files are in the Admin Dashboard's `app/docs/`, for emails and signing: change both

`.htaccess` does the same job as `vercel.json` on Apache or LiteSpeed hosting (Hostinger, hosting.com): HTTPS, the old WordPress redirects, caching, and blocking the booking system's private folders (`app/` and `storage/`).

`vercel.json` tells Vercel to let browsers keep photos and fonts, so they show at once on the next page and the next visit. `tools/photos.sh` makes the web copies of a new photo.

Two more files sit next to the pages: `favicon.ico` and `site.webmanifest`. Both are part of the site icon.

## Preview locally

The 3D scene is loaded as a JavaScript module, so the pages need to be served over http rather than opened by double-clicking. From this folder:

```bash
python3 -m http.server 4173
```

Then open http://localhost:4173. That shows the pages only. To try booking and the admin too, see "Testing on your own computer" in the Admin-Dashboard README.

## How the 3D drone works

- The drone is modeled in code (no 3D file to download) and rendered with Three.js 0.160, loaded from the jsDelivr CDN through the import map in each page's `<head>`.
- **Home page:** one full-screen transparent canvas sits behind the page copy. The drone drops in when the page loads and hovers in a 3/4 view. As you scroll, it swoops down and turns to a top-down view inside radar rings between the "Who we are" cards. It's hidden once the white brand-message section slides over it. The two positions are the elements marked `data-drone-hero` and `data-drone-anchor` in `index.html`.
- **Other pages:** a smaller drone sits in the page header (`data-drone="inline"`) and turns slightly as you scroll.
- **Flight (all pages, all screen sizes):** there is only ever one drone. When you scroll, the drone already on the page lifts off and flies down the page with you, large enough to see clearly (about 13% of the screen width on computers, 72px on phones). On the home page it lifts off from the radar rings in the "Who we are" section; on other pages it leaves the header as soon as you start scrolling. It keeps to one side of a section and drifts slowly across to the other side where that section meets the next. At the end it settles onto the logo in the footer and fades into it. No line or path is drawn, only the drone, with a soft light round it on dark sections and its shadow on the page below it on light ones. It follows the scroll on a soft spring, so it eases into and out of every move and never darts. It turns smoothly to face the way it's flying, banks gently into turns and slowly turns on the spot while hovering. If you scroll very fast it is carried along at the edge of the screen so it never drops out of view. The model has fine detail you can see up close: carbon-fibre arms, finned motors, prop nuts, a GPS puck, battery lights, sensors, rubber feet and a gimbal on dampers.
- **Sections light up with the flight:** as the next section comes up, the drone turns its spotlight on it and it lights up in a soft circle that grows from where the light lands. The section above stays readable the whole time and only fades, gently, once its last strip is at the top of the screen. Scroll back up and it plays in reverse. Visitors who turn on reduced motion see every section all the time. A form being filled in (`data-drone-away`, the order steps) keeps the drone out of the way.
- **Lighting:** a light slowly circles the drone so highlights move across its glossy shell, the front navigation lights glow and the rear lights double-flash like a real drone's strobes.

**Keeping clear of the words.** When the page stops moving, the drone looks for the nearest spot free of text, buttons and pictures and glides over to it (`findRoom` in `drone3d.js`). On the home page it flies round the right of the "Who we are" heading; on narrow screens it dims there instead.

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
- **Before every upload run `python3 tools/stamp.py`.** It marks the links to the css and js files with a code made from each file (`?v=`). Browsers keep a marked file for a year (`vercel.json`) and never ask for it again, so a changed file needs its new mark to be seen.
- **Blurred previews:** every photo has a tiny blurred copy of itself inside the page (about 100 bytes), so its place is never black or empty while it loads, also on a fast scroll. In the portfolio they come from `assets/js/photo-previews.js`.
- **Small pictures:** thumbnails use 240 pixel copies (`-240.webp`), and phones get their own upright crop of the home hero (`PV-Blvd-2-phone.webp`).
- **Drone model:** the site loads `drone-v2.glb`, and phones `drone-v2-phone.glb`. Both are made from `drone.glb` (2.9 MB, kept as the original) and look the same. A new model needs a new name, because browsers keep these files for a year.
- **Next page:** in Chrome and Edge a page starts loading as the pointer or finger reaches its link.
- **Loading:** the hero photo loads first (`fetchpriority="high"`). Photos further down load as they come near the screen (`loading="lazy"`), early enough that they are there when you arrive. Every photo has its width and height set, so nothing jumps as it loads. Once a page has loaded, the photos of the next few screens start by themselves (`cdiAhead` in `main.js`), except when the visitor saves data. In the portfolio the first two rows load straight away, on phones the first three photos.
- **Fonts** are served with the site and preloaded, instead of coming from Google Fonts.
- **Three.js** is requested at the same time as the page (`modulepreload`), not after the drone script.
- **The 3D drones** are set up just after the page first paints, so text and photos never wait on them. The flying drone is built in the browser's next quiet moment (straight away if the page opens part way down), and its shaders compile in the background so take off never stutters. The home canvas stops drawing once the flying drone has taken over and the rings have faded. On a slower computer or phone, if frames run slow for a few seconds, the two screen sized canvases step their sharpness down a little (never below 1.25x).
- **Scroll effects** only write styles when something changed: the heading light is set on the headings, not on the whole page, and the spotlight looks for the element under the pointer once a frame. Reveals start as a block's top edge comes on screen, on phones a little before, with a short stagger. The title and drone at the top of a page are never hidden first: they glide in from the first paint.

## Before launch

1. **Contact form.** Messages go to `api/contact.php`, which saves them under Inquiries in the admin and emails the company. A hidden `website` field catches spam robots.
2. **Photos and PDFs.** All photos and both PDFs live in `assets/` with the site, so nothing loads from the old WordPress site any more and it can be switched off safely. The social share picture (`og:image`) points at `https://completedroneimagery.com/assets/img/share.jpg`, which starts working once the domain points at this site.
3. **Three.js.** The 3D library loads from `cdn.jsdelivr.net`. To host it yourself, download `three.module.js` and the `examples/jsm` folder for version 0.160.0 and point the import map at your copies.
4. **Copy to confirm with the client.** The service descriptions, the "Why one company beats three" comparison, the FAQ answers and the ordering steps were written from the existing website and the service sheet. Check that they match what's actually offered. The ordering steps say clients get an email when their media is ready to download, which is how the Media Services Agreement describes it. No portal is named, because the client no longer uses Aryeo.
5. **Booking.** Follow "Hosting and setup" in the Admin-Dashboard README, then place a test order with each way to pay (Stripe and PayPal test mode).
6. **No customer portal.** The client asked for every Aryeo portal link to be removed. Don't link to `media.completedroneimagery.com` again.

## Text and documents the client can change

The client changes words and documents in the admin (Website text, Documents), with no code. `assets/js/content.js` runs on every page and puts the changes in place; if the admin can't be reached, the page shows its own text.

- Every editable piece of text has a `data-edit="page.section.name"` key. After adding or changing text in the HTML, run `python3 tools/content-fields.py` from this folder: it gives new text a key (existing keys never change) and rewrites `app/content-fields.json` in the Admin Dashboard folder. Push both repos.
- The Resources page's list in `resources.html` is the fallback. The admin's Documents page redraws it.
- Prices are changed in the admin under Services and prices. The pricing, order and Services pages all follow it.
- Photos aren't editable in the admin.

## Booking and payments

Booking runs on the site itself, through the booking system and admin dashboard kept in the separate repo `media644/Admin-Dashboard` (the `Admin Dashboard` folder next to this one). Its README explains how booking works, the admin, and the hosting setup.

- **Pages that use it:** `order.html` (booking in five steps), `pricing.html` (prices saved in the admin, through `prices-live.js`) and `contact.html` (messages go to `api/contact.php`).
- **Where it is:** the `cdi-api` tag near the top of those three pages holds the booking system's address (on Vercel, its own project, such as `https://complete-drone-imagery-admin.vercel.app/`). Leave it empty when both are on the same site.
- **On PHP hosting**, this repo and Admin-Dashboard can instead go into the same web folder. On Vercel the booking system runs as its own project (see the Admin-Dashboard README).
- **Without the booking system** (for example on Vercel), the order page shows the email and phone instead of the booking steps, and the pricing page shows the prices written in `pricing.html`.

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

- **Colors:** strictly black and white, matching the logo and the previous WordPress site. Black `#000`, white `#fff`, light grey sections `#f1f1f1` and the logo's grey `#a7a7a7` for secondary text. Photos are always in their own colors, including the ones behind text, which are only darkened enough for the words to read. The home hero photo has a soft, see-through black shadow along its four edges (`.hero::after` in `styles.css`), which turns fully black at the bottom so the photo runs smoothly into the next section. The big closing photos (`.takeoff::after`) dissolve the same way at the sides, top and bottom; set how bright one is with `--photo-light`.
- **Type:** Michroma (wide and technical, like the logo lettering) for headings, Archivo for body text. Both are from Google Fonts.
- **Layout:** a floating pill-shaped menu, sticky service cards that stack as you scroll, a 3D carousel for recent work, and a footer with the logo centred on its own row above four columns of links.

## No dashes or divider lines

The client asked for no dashes anywhere on the site:

- **Text:** no hyphens or dashes in the copy ("street level", phone shown as 904 674 9984). New copy should follow the same rule. The client's own wording is kept as given: "Disabled veteran-owned and operated", "multi-media" and "Pay Later – We Will Contact You".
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
- **Order now** opens the booking page on that service with the package (and property size) already chosen.
- **Food Photography** has its prices from the December 2026 price sheet. Change them in the admin under Services and prices.
- **Custom quote boxes** (such as "Over 40 people") are set for each price group in the admin.
- **Prices count up from $0** as you scroll down to them and when a category is opened; choosing a property size runs them from the old price to the new one. For visitors who have reduced motion turned on, they just show. The speed is `LENGTH` in `pricing.js` (milliseconds).
- **The drone** flies behind the cards on this page (`data-drone-behind`), so it never covers a price. Below 1240px wide there's no margin for it, so it fades out while the prices fill the screen and comes back after them.
