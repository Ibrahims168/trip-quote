// Demo library content for the "Horizon Journeys" demo agency (USD).
// Used by: node supabase/demo-library.mjs sql   → prints SQL appended to seed.sql
//          node supabase/demo-library.mjs push  → inserts into a hosted project (needs SUPABASE URL + service key)
// Prices are illustrative demo numbers, not real supplier rates.
const IMG = {
  hotel1: "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=1200&q=80",
  hotel2: "https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?w=1200&q=80",
  bangkok: "https://images.unsplash.com/photo-1528181304800-259b08848526?w=1600&q=80",
  bali: "https://images.unsplash.com/photo-1537996194471-e657df975ab4?w=1600&q=80",
  dubai: "https://images.unsplash.com/photo-1512453979798-5ea266f8880c?w=1600&q=80",
  paris: "https://images.unsplash.com/photo-1499856871958-5b9627545d1a?w=1600&q=80",
  alps: "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=1600&q=80",
  beach: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1600&q=80",
};

const svc = (category, o) => ({ category, description: o.description ?? "", details: o.details ?? {}, image_url: o.image_url ?? null, unit_cost: o.cost, unit_price: o.price, per_person: Boolean(o.pp) });

export const ITEMS = [
  // ── Hotels ──
  { kind: "hotel", title: "Anantara Riverside Bangkok Resort", summary: "Deluxe River View · Breakfast", favorite: true, use_count: 9, data: svc("hotel", { cost: 145, price: 185, image_url: IMG.hotel1, description: "Riverside resort with a free shuttle boat to the city centre.", details: { room_type: "Deluxe River View King", meal_plan: "BB", stars: "5" } }) },
  { kind: "hotel", title: "Four Seasons Resort Bali at Jimbaran Bay", summary: "Private pool villa · Breakfast", favorite: true, use_count: 6, data: svc("hotel", { cost: 620, price: 760, image_url: IMG.beach, description: "Hillside villas with private plunge pools overlooking Jimbaran Bay.", details: { room_type: "Jimbaran Bay Villa", meal_plan: "BB", stars: "5" } }) },
  { kind: "hotel", title: "Atlantis The Palm, Dubai", summary: "Ocean King · Half board", use_count: 4, data: svc("hotel", { cost: 380, price: 455, image_url: IMG.dubai, description: "Iconic resort with unlimited Aquaventure Waterpark access.", details: { room_type: "Ocean King Room", meal_plan: "HB", stars: "5" } }) },
  { kind: "hotel", title: "Hôtel Le Marais Boutique, Paris", summary: "Superior Double · Room only", use_count: 2, data: svc("hotel", { cost: 210, price: 255, image_url: IMG.hotel2, description: "Charming boutique hotel a short walk from Place des Vosges.", details: { room_type: "Superior Double", meal_plan: "RO", stars: "4" } }) },
  { kind: "hotel", title: "Ubud Hanging Gardens", summary: "Pool villa · Breakfast", use_count: 3, data: svc("hotel", { cost: 410, price: 495, image_url: IMG.bali, description: "Jungle villas with the famous infinity pool above the Ayung river.", details: { room_type: "Riverfront Pool Villa", meal_plan: "BB", stars: "5" } }) },
  { kind: "hotel", title: "Victoria-Jungfrau Grand Hotel, Interlaken", summary: "Deluxe Jungfrau view · Breakfast", use_count: 1, data: svc("hotel", { cost: 340, price: 410, image_url: IMG.alps, description: "Belle Époque grand hotel facing the Jungfrau.", details: { room_type: "Deluxe Room Jungfrau View", meal_plan: "BB", stars: "5" } }) },

  // ── Destinations ──
  { kind: "destination", title: "Bangkok, Thailand", summary: "Temples, rooftop bars, street food", favorite: true, use_count: 7, data: { destination: "Bangkok, Thailand", cover_image_url: IMG.bangkok, intro: "Bangkok is a city of glittering temples, floating markets and some of the best street food in the world. We have planned your stay so you can enjoy the highlights at a relaxed pace." } },
  { kind: "destination", title: "Bali, Indonesia", summary: "Rice terraces, beaches, wellness", use_count: 5, data: { destination: "Ubud & Seminyak, Bali", cover_image_url: IMG.bali, intro: "From the green rice terraces of Ubud to the sunsets of Seminyak, Bali combines culture, nature and wellbeing like nowhere else." } },
  { kind: "destination", title: "Dubai, UAE", summary: "Desert, skyline, beaches", use_count: 3, data: { destination: "Dubai, United Arab Emirates", cover_image_url: IMG.dubai, intro: "Dubai pairs futuristic skylines with golden desert dunes and warm beaches — perfect for a sunny escape any time of year." } },
  { kind: "destination", title: "Paris, France", summary: "Art, cafés, romance", use_count: 2, data: { destination: "Paris, France", cover_image_url: IMG.paris, intro: "Stroll along the Seine, linger in cafés and discover world-class museums — Paris is always a good idea." } },
  { kind: "destination", title: "Swiss Alps", summary: "Scenic trains, lakes, peaks", data: { destination: "Interlaken & Zermatt, Switzerland", cover_image_url: IMG.alps, intro: "Panoramic train rides, crystal-clear lakes and snow-capped peaks make the Swiss Alps unforgettable in every season." } },
  { kind: "destination", title: "Maldives", summary: "Overwater villas, reefs", favorite: true, data: { destination: "Maldives", cover_image_url: IMG.beach, intro: "Turquoise lagoons, white sand and overwater villas — the Maldives is the ultimate place to slow down." } },

  // ── Transfers ──
  { kind: "transfer", title: "Private airport transfer — Bangkok (BKK)", summary: "Sedan · up to 3 guests", favorite: true, use_count: 8, data: svc("transfer", { cost: 28, price: 40, description: "Meet & greet at arrivals with a name sign.", details: { pickup: "Suvarnabhumi Airport (BKK)", dropoff: "Hotel", vehicle: "Private sedan" } }) },
  { kind: "transfer", title: "Private airport transfer — Bali (DPS)", summary: "Minivan · up to 6 guests", use_count: 5, data: svc("transfer", { cost: 25, price: 38, details: { pickup: "Ngurah Rai Airport (DPS)", dropoff: "Hotel in Ubud or Seminyak", vehicle: "Private minivan" } }) },
  { kind: "transfer", title: "Shared shuttle — Dubai Airport (DXB)", summary: "Per person", use_count: 2, data: svc("transfer", { cost: 12, price: 18, pp: true, details: { pickup: "Dubai International (DXB)", dropoff: "Hotel", vehicle: "Shared shuttle" } }) },
  { kind: "transfer", title: "Seaplane transfer — Malé to resort", summary: "Return, per person", data: svc("transfer", { cost: 620, price: 720, pp: true, description: "Scenic 45-minute seaplane flight over the atolls (daylight only).", details: { pickup: "Velana Airport (MLE)", dropoff: "Resort", vehicle: "Seaplane" } }) },

  // ── Activities ──
  { kind: "activity", title: "Grand Palace & Wat Pho guided tour", summary: "Half day · per person", favorite: true, use_count: 6, data: svc("activity", { cost: 35, price: 55, pp: true, description: "Visit Bangkok's most famous temples with a licensed English-speaking guide.", details: { duration: "4 hours" } }) },
  { kind: "activity", title: "Floating market & Maeklong railway market", summary: "Half day · per person", use_count: 3, data: svc("activity", { cost: 40, price: 60, pp: true, details: { duration: "5 hours" } }) },
  { kind: "activity", title: "Thai cooking class with market visit", summary: "Per person", use_count: 2, data: svc("activity", { cost: 32, price: 48, pp: true, details: { duration: "3.5 hours" } }) },
  { kind: "activity", title: "Mount Batur sunrise trek", summary: "Per person · breakfast included", use_count: 4, data: svc("activity", { cost: 45, price: 70, pp: true, description: "Early start with a local guide and breakfast on the summit.", details: { duration: "8 hours" } }) },
  { kind: "activity", title: "Premium desert safari with BBQ dinner", summary: "Per person", use_count: 3, data: svc("activity", { cost: 65, price: 95, pp: true, details: { duration: "6 hours" } }) },
  { kind: "activity", title: "Seine dinner cruise", summary: "Per person", data: svc("activity", { cost: 95, price: 130, pp: true, details: { duration: "2.5 hours" } }) },

  // ── Flight routes ──
  { kind: "flight", title: "London → Bangkok return (Thai Airways)", summary: "LHR ⇄ BKK · Economy", use_count: 3, data: svc("flight", { cost: 690, price: 760, pp: true, details: { airline: "Thai Airways", route: "LHR → BKK → LHR", cabin: "Economy", baggage: "30kg checked" } }) },
  { kind: "flight", title: "New York → Dubai return (Emirates)", summary: "JFK ⇄ DXB · Economy", use_count: 2, data: svc("flight", { cost: 980, price: 1080, pp: true, details: { airline: "Emirates", route: "JFK → DXB → JFK", cabin: "Economy", baggage: "2 × 23kg" } }) },
  { kind: "flight", title: "Bangkok → Phuket (domestic)", summary: "BKK → HKT · one way", data: svc("flight", { cost: 55, price: 75, pp: true, details: { airline: "Thai Smile", route: "BKK → HKT", cabin: "Economy", baggage: "20kg checked" } }) },

  // ── Suppliers ──
  { kind: "supplier", title: "Asia Gateway DMC", summary: "Thailand & Vietnam ground handler", data: { contact: "Somchai P.", email: "reservations@asiagateway.example", phone: "+66 2 555 0142", notes: "Net rates valid until 31 Oct. 14-day free cancellation on most hotels." } },
  { kind: "supplier", title: "Bali Island Experiences", summary: "Transfers, guides & villas", data: { contact: "Made W.", email: "ops@baliexperiences.example", phone: "+62 361 555 018", notes: "WhatsApp is fastest. Pays commission monthly." } },
  { kind: "supplier", title: "Arabian Desert Tours", summary: "Dubai & Abu Dhabi", data: { contact: "Omar K.", email: "b2b@arabiandesert.example", phone: "+971 4 555 0190", notes: "" } },

  // ── Descriptions ──
  { kind: "description", title: "Honeymoon welcome", summary: "Warm, romantic opening", use_count: 4, data: { text: "Congratulations on your wedding! We have designed this trip so you can relax, celebrate and create memories together — every detail has been chosen with the two of you in mind." } },
  { kind: "description", title: "Family holiday welcome", summary: "Reassuring, practical", use_count: 2, data: { text: "We know travelling with children takes planning, so we have kept transfers short, chosen family-friendly hotels and left time for rest between adventures." } },
  { kind: "description", title: "Corporate travel note", summary: "Short, professional", data: { text: "Please find your travel arrangements below. All bookings are flexible where possible; contact us any time if your schedule changes." } },

  // ── Cancellation policies ──
  { kind: "policy", title: "Standard cancellation policy", summary: "Tiered by days before departure", favorite: true, use_count: 10, data: { text: "Cancellations more than 45 days before departure: deposit retained.\n44–15 days before departure: 50% of the total price.\n14 days or less: 100% of the total price.\nWe strongly recommend comprehensive travel insurance." } },
  { kind: "policy", title: "Flexible (refundable rates)", summary: "Free cancellation up to 14 days", data: { text: "Free cancellation up to 14 days before arrival. Within 14 days, the first night is non-refundable. Flights are subject to airline fare rules." } },

  // ── Terms ──
  { kind: "terms", title: "Standard booking terms", summary: "Deposit, balance, pricing", favorite: true, use_count: 10, data: { text: "Prices are subject to availability at the time of booking and are not guaranteed until a deposit is received. A 30% deposit secures the booking; the balance is due 45 days before departure. Passports must be valid for at least 6 months after return." } },
  { kind: "terms", title: "Group booking terms", summary: "10+ travelers", data: { text: "Group rates apply to 10 or more paying travelers. Final names are required 30 days before departure. Reductions in group size may change the per-person price." } },

  // ── Packages ──
  {
    kind: "package", title: "Bangkok Honeymoon — 7 nights", summary: "Bangkok · 7 nights · Honeymoon", favorite: true, use_count: 3,
    data: {
      destination: "Bangkok, Thailand", intro: "Congratulations! Here is a romantic week in Bangkok with riverside luxury, temples and dinner cruises.",
      included: ["7 nights accommodation (5★ hotel)", "Breakfast included", "Private airport transfers (round trip)", "Grand Palace guided tour"], excluded: ["International flights", "Travel insurance", "Personal expenses"],
      trip_profile: { nights: 7, traveler_type: "couple", package_type: "honeymoon", hotel_class: "5", meal_plan: "BB", transfer: "round_trip", transfer_type: "private" },
      items: [
        { ...svc("hotel", { cost: 145, price: 185, details: { room_type: "Deluxe River View King", meal_plan: "BB", nights: "7", stars: "5" } }), title: "Anantara Riverside Bangkok Resort", quantity: 7 },
        { ...svc("transfer", { cost: 56, price: 80, details: { pickup: "Airport", dropoff: "Hotel", vehicle: "Private sedan" } }), title: "Private airport transfers (round trip)", quantity: 1 },
        { ...svc("activity", { cost: 35, price: 55, pp: true, details: { duration: "4 hours" } }), title: "Grand Palace & Wat Pho guided tour", quantity: 2 },
      ],
      days: [
        { title: "Arrival in Bangkok", location: "Bangkok", description: "Private transfer to your riverside resort. Evening at leisure.", accommodation: "Anantara Riverside Bangkok Resort", transport: "Private airport transfer", activities: [] },
        { title: "Temples of Bangkok", location: "Bangkok", description: "Guided morning visit to the Grand Palace and Wat Pho.", accommodation: "Anantara Riverside Bangkok Resort", transport: "", activities: ["Grand Palace", "Wat Pho"] },
        { title: "Day at leisure", location: "Bangkok", description: "Spa, shopping or a long lunch by the river.", accommodation: "Anantara Riverside Bangkok Resort", transport: "", activities: [] },
      ],
    },
  },
  {
    kind: "package", title: "Bali Family Escape — 10 nights", summary: "Bali · 10 nights · Family", use_count: 1,
    data: {
      destination: "Ubud & Seminyak, Bali", intro: "A relaxed family holiday split between the jungle of Ubud and the beaches of Seminyak.",
      included: ["10 nights accommodation", "Breakfast included", "Private airport transfers (round trip)"], excluded: ["International flights", "Travel insurance"],
      trip_profile: { nights: 10, traveler_type: "family", package_type: "family", hotel_class: "resort", meal_plan: "BB", transfer: "round_trip", transfer_type: "private" },
      items: [
        { ...svc("hotel", { cost: 410, price: 495, details: { room_type: "Family Pool Villa", meal_plan: "BB", nights: "5" } }), title: "Ubud Hanging Gardens", quantity: 5 },
        { ...svc("transfer", { cost: 50, price: 76, details: { pickup: "Airport", dropoff: "Hotel", vehicle: "Private minivan" } }), title: "Private airport transfers (round trip)", quantity: 1 },
      ],
      days: [],
    },
  },
];

const sqlStr = (v) => (v === null || v === undefined ? "null" : `'${String(v).replace(/'/g, "''")}'`);

if (process.argv[2] === "sql") {
  const rows = ITEMS.map((it, i) =>
    `  (${sqlStr(it.kind)}, ${sqlStr(it.title)}, ${sqlStr(it.summary)}, ${sqlStr(JSON.stringify(it.data))}::jsonb, ${it.favorite ? "true" : "false"}, ${it.use_count ?? 0}, ${it.use_count ? `now() - interval '${i + 1} days'` : "null"})`,
  ).join(",\n");
  console.log(`
-- ── Demo library (generated by supabase/demo-library.mjs) ─────────────
insert into public.library_items (agency_id, kind, title, summary, data, favorite, use_count, last_used_at)
select m.agency_id, v.kind, v.title, v.summary, v.data, v.favorite, v.use_count, v.last_used_at
from (values
${rows}
) as v(kind, title, summary, data, favorite, use_count, last_used_at)
cross join (select agency_id from public.agency_members where user_id = '11111111-1111-4111-8111-111111111111') m;`);
}

if (process.argv[2] === "push") {
  const [url, key, agencyId] = [process.env.SUPABASE_URL, process.env.SUPABASE_KEY, process.env.AGENCY_ID];
  const headers = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=minimal" };
  const existing = await fetch(`${url}/rest/v1/library_items?agency_id=eq.${agencyId}&select=title`, { headers }).then((r) => r.json());
  const have = new Set(existing.map((e) => e.title));
  const rows = ITEMS.filter((it) => !have.has(it.title)).map((it, i) => ({
    agency_id: agencyId, kind: it.kind, title: it.title, summary: it.summary, data: it.data, favorite: Boolean(it.favorite), use_count: it.use_count ?? 0,
    last_used_at: it.use_count ? new Date(Date.now() - (i + 1) * 86_400_000).toISOString() : null,
  }));
  if (!rows.length) { console.log("Nothing to add — demo library already present."); process.exit(0); }
  const res = await fetch(`${url}/rest/v1/library_items`, { method: "POST", headers, body: JSON.stringify(rows) });
  console.log(res.ok ? `Added ${rows.length} library items.` : `Failed: ${res.status} ${await res.text()}`);
}
