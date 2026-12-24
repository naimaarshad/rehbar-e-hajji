require("dotenv").config({ path: require("path").join(__dirname, "../../.env") });
const mongoose = require("mongoose");
const EmergencyContact = require("../models/EmergencyContact");

/**
 * Verified against official / reputable sources:
 *  - Saudi emergency numbers (911 / 999 / 997 / 998 / 993)
 *  - Ministry of Hajj & Umrah Pilgrim Care Center (1966, +966920002814)
 *  - Ministry of Health call centre (937)
 *  - Pakistan Ministry of Foreign Affairs / Consulate General Jeddah
 * Re-check numbers before each Hajj season.
 */
const contacts = [
  // ── Emergency helplines ──
  {
    name: "Unified Emergency (Police · Ambulance · Fire)",
    category: "helpline",
    phoneNumber: "911",
    region: "Makkah · Madinah · Riyadh · Eastern Province",
  },
  {
    name: "Police",
    category: "helpline",
    phoneNumber: "999",
    region: "Saudi Arabia (nationwide)",
  },
  {
    name: "Civil Defense (Fire & Rescue)",
    category: "helpline",
    phoneNumber: "998",
    region: "Saudi Arabia (nationwide)",
  },
  {
    name: "Traffic Police (Accidents)",
    category: "helpline",
    phoneNumber: "993",
    region: "Saudi Arabia (nationwide)",
  },
  {
    name: "Pilgrim Care Center — Ministry of Hajj & Umrah",
    category: "helpline",
    phoneNumber: "1966",
    region: "24/7 · 11 languages · from a Saudi SIM",
  },
  {
    name: "Pilgrim Care Center — International",
    category: "helpline",
    phoneNumber: "+966920002814",
    region: "24/7 · from any phone, including abroad",
  },

  // ── Medical ──
  {
    name: "Saudi Red Crescent — Ambulance",
    category: "medical",
    phoneNumber: "997",
    region: "Saudi Arabia (nationwide)",
  },
  {
    name: "Ministry of Health — Health Call Center",
    category: "medical",
    phoneNumber: "937",
    region: "24/7 · multilingual health support",
  },

  // ── Embassies & consulates (Pakistan) ──
  {
    name: "Consulate General of Pakistan — Jeddah",
    category: "embassy",
    phoneNumber: "+966126691046",
    region: "Jeddah · serves Makkah & Madinah · Sun–Thu 8am–4pm",
  },
  {
    name: "Embassy of Pakistan — Riyadh (Helpline)",
    category: "embassy",
    phoneNumber: "+966114887272",
    region: "Riyadh · Diplomatic Quarter",
  },
  {
    name: "Embassy of Pakistan — Riyadh (Main line)",
    category: "embassy",
    phoneNumber: "+966114884111",
    region: "Riyadh · Diplomatic Quarter",
  },
];

async function seed() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log("Connected to MongoDB");

    await EmergencyContact.deleteMany({});
    console.log("Cleared existing EmergencyContact collection");

    await EmergencyContact.insertMany(contacts);
    console.log(`Inserted ${contacts.length} emergency contacts`);

    const count = await EmergencyContact.countDocuments();
    console.log(`Collection now has ${count} documents`);
  } catch (err) {
    console.error("Seed error:", err);
    process.exit(1);
  } finally {
    await mongoose.connection.close();
    console.log("Disconnected from MongoDB");
  }
}

seed();