const contactLines = [
  { phone: "+234 916 591 6235", whatsapp: "2349165916235" },
  { phone: "+234 903 308 1055", whatsapp: "2349033081055" },
];

export const siteConfig = {
  name: "AJISMART",
  tagline: "Connecting You to Global Markets.",
  services: "Global Sourcing | Procurement | Importation",
  description:
    "AJISMART connects customers and businesses in Nigeria to selected products from international markets, through an online catalogue and bulk procurement services.",
  currency: "NGN",

  // Bank account customers pay into when PAYMENT_GATEWAY=manual (bank transfer). Fill these in.
  bankTransfer: {
    bankName: "Zenith Bank",
    accountName: "AJISQUARE LIMITED",
    accountNumber: "1311043292",
    // How long a customer has to pay before the order is cancelled (minutes)
    holdMinutes: 30,
    // WhatsApp number the "I have paid" message goes to (digits, e.g. 2349165916235). Leave empty to use the first contact line.
    whatsapp: "",
  },

  hero: {
    headline: "Quality global products, made accessible.",
    subtext:
      "Shop selected products or access bulk procurement services through AJISMART. We connect customers and businesses in Nigeria to products from international markets.",
    // Put an image in /public (e.g. /public/hero.jpg) then set this to "/hero.jpg"
    image: "/products/ajsmart-hero.webp",
  },

  about: {
    title: "Connecting you to global markets.",
    text: "AJISMART is a global sourcing, procurement and importation brand connecting individuals, entrepreneurs, retailers and businesses in Nigeria to selected products from international markets.",
    image: "",
  },

  // Leave text empty to hide the promo banner
  promo: {
    text: "",
    link: "/marketplace",
  },

  contact: {
    heading: "Customer enquiries and bulk procurement",
    lines: contactLines,
    // Main WhatsApp number, used by the contact form and bulk procurement button
    whatsapp: contactLines[0].whatsapp,
    email: "ajisquarelimited@gmail.com",
    address: "odoju, Lagos, Nigeria",
  },

  social: {
    instagram: "",
    facebook: "",
    tiktok: "",
  },
};