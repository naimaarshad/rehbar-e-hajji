const RitualPlan = require("../models/RitualPlan");
const RitualStep = require("../models/RitualStep");

// ── Personalised plan engine (rule-based, no AI) ──────────────────────────────
//
// For every ritual step we decide:
//   1. what kind of step it is (from keywords in its name),
//   2. when it happens (a short date/time label for Hajj),
//   3. a step-specific tip,
//   4. extra advice that depends on the pilgrim's age group, health notes and
//      travel mode, but ONLY on the steps where that advice really matters.
// Because it is plain rules, the output is predictable and safe for religious and
// health guidance (nothing is invented by a model).

// Step kinds, matched against the lower-cased step name. First match wins.
const STEP_KINDS = [
  { kind: "ifadah", test: /ifadah/ },
  { kind: "wada", test: /wada|farewell|wida/ },
  { kind: "qudum", test: /qudum/ },
  { kind: "sai", test: /sa'?i\b|saee|safa|marwa/ },
  { kind: "arafah", test: /arafa|wuquf|wuqoof/ },
  { kind: "muzdalifah", test: /muzdalifa/ },
  { kind: "jamarat", test: /jamar|stoning|rami\b|pebble/ },
  { kind: "qurbani", test: /qurbani|sacrifice|hady|hadi\b/ },
  { kind: "halq", test: /halq|taqsir|shav|trim|hair/ },
  { kind: "mina", test: /\bmina\b|tarwiyah/ },
  { kind: "madinah", test: /madinah|medina|rawdah|nabawi/ },
  { kind: "ihram", test: /ihram|miqat|niyyah/ },
  { kind: "tawaf", test: /tawaf/ },
];

function kindOf(stepName) {
  const name = String(stepName || "").toLowerCase();
  const hit = STEP_KINDS.find((k) => k.test.test(name));
  return hit ? hit.kind : "other";
}

// When each Hajj step happens (Umrah steps follow one another, so no dates are shown).
const HAJJ_TIMING = {
  ihram: "Before the miqat, or on 8 Dhul Hijjah for Hajj",
  qudum: "On arrival in Makkah",
  sai: "After Tawaf",
  mina: "8 Dhul Hijjah",
  arafah: "9 Dhul Hijjah, from noon to sunset",
  muzdalifah: "Night of 9 Dhul Hijjah",
  jamarat: "10 Dhul Hijjah, then 11 and 12 Dhul Hijjah",
  qurbani: "10 Dhul Hijjah",
  halq: "10 Dhul Hijjah",
  ifadah: "10 to 12 Dhul Hijjah",
  wada: "Just before leaving Makkah",
};

// Tip that helps every pilgrim at this step.
const BASE_TIPS = {
  ihram:
    "Make the intention and start the Talbiyah at the miqat. Shower and trim nails before wearing ihram, and keep your passport and permit in a safe pouch.",
  qudum:
    "Start at the Black Stone line and keep the Kaaba on your left. Quieter times are late at night or just before Fajr.",
  tawaf:
    "Start at the Black Stone line and keep the Kaaba on your left. Quieter times are late at night or just before Fajr.",
  sai:
    "Begin at Safa and end at Marwa after seven laps. Drink water between laps; Zamzam is available along the route.",
  mina: "Stay in your assigned tent area, rest well and save your energy for Arafah.",
  arafah:
    "This is the most important day of Hajj. Stay inside the boundaries of Arafah until sunset and spend the time in dua, dhikr and Quran.",
  muzdalifah:
    "Pray Maghrib and Isha together, rest, and collect your pebbles. Leave only after the permitted time.",
  jamarat:
    "Throw seven pebbles at each pillar, one at a time. The safest times are usually after Isha or just after Fajr, not at midday.",
  qurbani:
    "Use an authorised hady service and keep your receipt. Confirm that the sacrifice has been done before you shave or trim.",
  halq:
    "Men shave (best) or trim the whole head; women trim about a fingertip length. After this you leave ihram.",
  ifadah:
    "This Tawaf is a pillar of Hajj. Do it on the 10th if you can, or on the days after, at a quieter hour.",
  wada:
    "Do this just before you leave Makkah, and head home soon afterwards.",
  madinah:
    "Visit Masjid an-Nabawi and send salam to the Prophet ﷺ. Book or ask your leader about Rawdah times in advance.",
  other: "",
};

// Steps that are physically demanding or very crowded.
const PHYSICAL = new Set(["qudum", "tawaf", "sai", "arafah", "muzdalifah", "jamarat", "ifadah", "wada", "mina"]);
const TAWAF_LIKE = new Set(["qudum", "tawaf", "ifadah", "wada"]);
const HEAT = new Set(["arafah", "jamarat", "tawaf", "qudum", "sai", "ifadah", "mina", "muzdalifah"]);

function healthFlags(text) {
  const t = String(text || "").toLowerCase();
  return {
    mobility: /mobility|wheelchair|walking|knee|arthritis|joint|back pain|crutch|disab/.test(t),
    heart: /heart|cardiac|blood pressure|hypertension|bp\b/.test(t),
    breathing: /asthma|respirat|breath|copd|lung/.test(t),
    diabetes: /diabet|sugar|insulin/.test(t),
    pregnant: /pregnan/.test(t),
    other: t.trim().length > 0,
  };
}

function buildStep(stepName, profile, ritualType) {
  const { ageGroup, healthCondition, travelMode } = profile;
  const kind = kindOf(stepName);
  const lines = [];

  if (BASE_TIPS[kind]) lines.push(BASE_TIPS[kind]);

  // ── Age group (only where it matters) ──
  if (ageGroup === "senior" && PHYSICAL.has(kind)) {
    if (TAWAF_LIKE.has(kind)) {
      lines.push("Rest between rounds, and consider a wheelchair or the upper floors, which are less crowded and allowed for Tawaf.");
    } else if (kind === "sai") {
      lines.push("Rest on the benches along the way, or use a wheelchair or cart; Sa'i is valid in all of them.");
    } else if (kind === "jamarat") {
      lines.push("If you cannot go yourself, scholars allow someone to throw on your behalf. Ask your leader early.");
    } else {
      lines.push("Take it slowly, drink water often and avoid the hottest hours of the day.");
    }
  }
  if (ageGroup === "child" && (PHYSICAL.has(kind) || kind === "ihram")) {
    if (kind === "jamarat") {
      lines.push("Avoid the busy hours with young children. A guardian may throw on behalf of a child who is too young to do it.");
    } else if (kind === "ihram") {
      lines.push("Keep a visible ID bracelet with your hotel and group details on the child from the first day.");
    } else {
      lines.push("Hold the child's hand or use a carrier or stroller where allowed, and agree on a meeting point in case you get separated.");
    }
  }

  // ── Health notes (only where they matter) ──
  const h = healthFlags(healthCondition);
  if (h.mobility && PHYSICAL.has(kind)) {
    lines.push("Ask your group leader about wheelchair access and priority assistance for this step.");
  }
  if ((h.heart || h.breathing) && HEAT.has(kind)) {
    lines.push("Avoid strenuous effort in the heat, keep your medicine and inhaler with you, and tell your group leader about your condition.");
  }
  if (h.diabetes && (HEAT.has(kind) || kind === "ihram")) {
    lines.push("Carry glucose tablets or a snack, keep eating at regular times, and check your feet for blisters.");
  }
  if (h.pregnant && PHYSICAL.has(kind)) {
    lines.push("Go at a gentle pace, avoid the peak crowds and follow your doctor's advice.");
  }
  if (h.other && kind === "ihram") {
    lines.push("Please also speak to your doctor before travelling.");
  }

  // ── Travel mode ──
  if (travelMode === "solo") {
    if (TAWAF_LIKE.has(kind) || kind === "sai") {
      lines.push("Travelling alone? Stay with the flow of other pilgrims and note a fixed meeting point and your hotel's address.");
    } else if (kind === "jamarat" || kind === "arafah" || kind === "mina") {
      lines.push("Travelling alone? Share your location with someone you trust and keep your hotel and camp card on you.");
    }
  }
  if (travelMode === "group" && (kind === "jamarat" || kind === "arafah" || kind === "muzdalifah")) {
    lines.push("Follow your group leader's timing and transport plan, and stay with your group.");
  }

  const date = ritualType === "hajj" ? HAJJ_TIMING[kind] || "" : "";
  return { date, notes: lines.join("\n") };
}

// ── Generate plan ──

const generatePlan = async (req, res) => {
  const { ritualType, ageGroup, healthCondition, travelMode } = req.body;
  const userId = req.user.userId;

  // Validate required fields
  if (!ritualType || !["hajj", "umrah"].includes(ritualType)) {
    return res
      .status(400)
      .json({ error: "Invalid or missing ritualType. Must be 'hajj' or 'umrah'." });
  }
  if (!ageGroup || !["child", "adult", "senior"].includes(ageGroup)) {
    return res
      .status(400)
      .json({ error: "Invalid or missing ageGroup. Must be 'child', 'adult', or 'senior'." });
  }
  if (!travelMode || !["solo", "group"].includes(travelMode)) {
    return res
      .status(400)
      .json({ error: "Invalid or missing travelMode. Must be 'solo' or 'group'." });
  }

  try {
    // Fetch matching ritual steps
    const steps = await RitualStep.find({ ritualType }).sort({ order: 1 });

    if (steps.length === 0) {
      return res.status(404).json({
        error: `No ritual steps found for ${ritualType}. Please run the seed script first.`,
      });
    }

    // Build personalised generatedSteps
    const profile = { ageGroup, healthCondition: healthCondition || "", travelMode };
    const generatedSteps = steps.map((step) => ({
      stepName: step.name,
      ...buildStep(step.name, profile, ritualType),
    }));

    // Save the plan
    const plan = await RitualPlan.create({
      userId,
      ritualType,
      ageGroup,
      healthCondition: healthCondition || "",
      travelMode,
      generatedSteps,
    });

    res.status(201).json({ message: "Plan generated successfully.", plan });
  } catch (err) {
    console.error("generatePlan error:", err);
    res.status(500).json({ error: "Internal server error." });
  }
};

// ── Get latest saved plan for a user ──

const getPlan = async (req, res) => {
  const { userId } = req.params;

  // Only allow users to fetch their own plan
  if (userId !== req.user.userId) {
    return res.status(403).json({ error: "You can only view your own plan." });
  }

  try {
    const plan = await RitualPlan.findOne({ userId }).sort({ createdAt: -1 });

    if (!plan) {
      return res.status(404).json({ error: "No plan found. Generate one first." });
    }

    res.json({ plan });
  } catch (err) {
    console.error("getPlan error:", err);
    res.status(500).json({ error: "Internal server error." });
  }
};

module.exports = { generatePlan, getPlan };