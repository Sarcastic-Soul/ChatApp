import mongoose from "mongoose";
import { requireEnv } from "./config/env.ts";
import { demoPassphrase, seedDemoData } from "./demo/data.ts";

// Replaces the whole database with the demo data (pnpm run seed)
try {
    console.log("🌱 Connecting to MongoDB...");
    await mongoose.connect(requireEnv("MONGO_DB_URI"));
    console.log("✅ Connected.");

    await seedDemoData();

    console.log("✅ Database seeded.");
    console.log("Log in with any username below, password: password123");
    console.log(`Encryption passphrase: "${demoPassphrase("<username>")}"`);
    console.log("- alice (the demo account: every feature shows up in her chats)");
    console.log("- bob, david, emma, frank, grace, henry");
    console.log("- charlie (private profile, hidden from search)");
    process.exit(0);
} catch (error) {
    console.error("❌ Error seeding database:", error);
    process.exit(1);
}
