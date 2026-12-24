/**
 * export_kb.js — dumps your trained knowledge base to kb.json,
 * which is the TRAINING DATA for the AI model.
 *
 * Run from the server folder:   node ../pilgrim-ai/export_kb.js
 * (put this pilgrim-ai folder next to your server and client folders)
 */
const path = require("path");
const fs = require("fs");
require(path.resolve(process.cwd(), "node_modules/dotenv")).config({ path: path.resolve(process.cwd(), ".env") });
const mongoose = require(path.resolve(process.cwd(), "node_modules/mongoose"));
const KnowledgeEntry = require(path.resolve(process.cwd(), "src/models/KnowledgeEntry"));

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const rows = await KnowledgeEntry.find({ isActive: true })
    .select("topic question answer category tags")
    .lean();

  const out = rows.map((r) => ({
    topic: r.topic || "",
    question: r.question,
    answer: r.answer,
    tags: r.tags || [],
  }));

  fs.writeFileSync(path.join(__dirname, "kb.json"), JSON.stringify(out, null, 2), "utf-8");
  console.log(`Exported ${out.length} entries to kb.json`);
  if (out.length < 40) {
    console.log("Tip: add more entries in the Bot Trainer (aim for 50+) before training.");
  }
  await mongoose.disconnect();
})();
