import { initBotId } from "botid/client/core";

// Vercel BotID: neviditelná ochrana formulářů proti botům (bez CAPTCHA).
// Server pak v těchto routách volá checkBotId(). Statická portfolia v /public
// tenhle skript nemají, proto /api/contact kontroluje BotID jen u formuláře pro firmy.
initBotId({
  protect: [
    { path: "/api/contact", method: "POST" },
    { path: "/api/apply", method: "POST" },
    { path: "/api/apply/upload", method: "POST" },
  ],
});
