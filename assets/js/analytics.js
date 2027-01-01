/* Google Analytics 4.
   Paste the Measurement ID from the company's GA4 property (Admin, Data streams,
   the web stream; it starts with G-) between the quotes below. Until then nothing
   loads: no tracking, no cookies and no extra requests. */
(function () {
  "use strict";
  var GA4_ID = "";
  if (!/^G-[A-Z0-9]+$/.test(GA4_ID)) return;
  // only count visits to the real site, not previews
  if (!/(^|\.)completedroneimagery\.com$/.test(window.location.hostname)) return;
  // the address of a customer's own order opens that order, so it never goes to Google
  if (/[?&]t=/.test(window.location.search)) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag("js", new Date());
  window.gtag("config", GA4_ID);
  var s = document.createElement("script");
  s.async = true;
  s.src = "https://www.googletagmanager.com/gtag/js?id=" + GA4_ID;
  document.head.appendChild(s);
})();
