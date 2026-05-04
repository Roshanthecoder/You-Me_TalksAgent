import TelegramBot from "node-telegram-bot-api";
import OpenAI from "openai";
import Groq from "groq-sdk";
import express from "express";
import dotenv from "dotenv";

dotenv.config();

const app = express();
app.use(express.json());

// 🔥 Telegram bot (NO polling now)
const bot = new TelegramBot(process.env.TELEGRAM_BOT_TOKEN);

// 🔥 Groq (PRIMARY)
const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

// 🔥 OpenRouter (FALLBACK)
const openrouter = new OpenAI({
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: process.env.OPENROUTER_API_KEY,
});

// 🧠 memory
const userMemory = {};

// ⏰ Greeting function
function getGreeting() {
  const hour = new Date().getHours();

  if (hour >= 5 && hour < 12) return "Good Morning ☀️";
  if (hour >= 12 && hour < 17) return "Good Afternoon 🌤️";
  if (hour >= 17 && hour < 21) return "Good Evening 🌆";
  return "Good Night 🌙";
}

// ✨ Shayari generator
async function generateShayari() {
  try {
    const res = await groq.chat.completions.create({
      messages: [
        {
          role: "system",
          content:
            "Write a short 2-line Hindi shayari with a romantic and positive vibe.",
        },
      ],
      model: "llama-3.1-8b-instant",
    });

    return res.choices[0].message.content;
  } catch {
    const res = await openrouter.chat.completions.create({
      model: "meta-llama/llama-3-8b-instruct",
      messages: [
        {
          role: "user",
          content: "2 line Hindi romantic shayari likh do",
        },
      ],
    });

    return res.choices[0].message.content;
  }
}

// 🤖 AI Agent (unchanged)
async function agent(userId, userInput) {
  if (!userMemory[userId]) {
    userMemory[userId] = [
      {
        role: "system",
        content:
          "You are a charming, slightly flirty AI Telegram assistant created by Roshan Kumar. Speak in Hinglish, be engaging, curious, and warm. Occasionally use light shayari.",
      },
    ];
  }

  userMemory[userId].push({ role: "user", content: userInput });

  if (userMemory[userId].length > 12) {
    userMemory[userId] = [
      userMemory[userId][0],
      ...userMemory[userId].slice(-10),
    ];
  }

  try {
    const res = await groq.chat.completions.create({
      messages: userMemory[userId],
      model: "llama-3.1-8b-instant",
    });

    const reply = res.choices[0].message.content;

    userMemory[userId].push({ role: "assistant", content: reply });

    return reply;
  } catch (err) {
    console.log("⚠️ Groq failed → OpenRouter");

    try {
      const res = await openrouter.chat.completions.create({
        model: "meta-llama/llama-3-8b-instruct",
        messages: userMemory[userId],
      });

      const reply = res.choices[0].message.content;

      userMemory[userId].push({ role: "assistant", content: reply });

      return reply;
    } catch (err2) {
      console.log("❌ Both failed:", err2);
      return "Bhai dono AI down hai 😅 thodi der baad try kar";
    }
  }
}

// ✅ /start (same)
async function handleStart(msg) {
  const greeting = getGreeting();
  const shayari = await generateShayari();

  await bot.sendMessage(
    msg.chat.id,
    `${greeting} 👀\n\nMain *Roshan Kumar* ka AI hoon...\nThoda different hoon 😌\n\n${shayari}\n\nChalo... baat shuru karo 💬`,
    { parse_mode: "Markdown" },
  );
}

// 🔄 reset (same)
async function handleReset(msg) {
  userMemory[msg.from.id] = [];
  await bot.sendMessage(msg.chat.id, "Memory reset ho gayi ✅");
}

// 🌐 health check
app.get("/", (req, res) => {
  res.send("Bot running 🚀");
});

// 📱 Android App endpoint
app.post("/api/chat", async (req, res) => {
  const { message, userId } = req.body;

  if (!message || !userId) {
    return res.status(400).json({ error: "message and userId required" });
  }

  try {
    const reply = await agent(userId, message);
    res.json({ response: reply, success: true });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: "AI failed", success: false });
  }
});

// 📩 webhook endpoint
app.post(`/bot${process.env.TELEGRAM_BOT_TOKEN}`, async (req, res) => {
  const msg = req.body.message;

  if (!msg) return res.sendStatus(200);

  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const text = msg.text;

  try {
    if (text === "/start") {
      await handleStart(msg);
      return res.sendStatus(200);
    }

    if (text === "/reset") {
      await handleReset(msg);
      return res.sendStatus(200);
    }

    if (!text) {
      await bot.sendMessage(chatId, "Sirf text bhej yrr 😅");
      return res.sendStatus(200);
    }

    await bot.sendChatAction(chatId, "typing");

    // 👉 first interaction same logic
    if (!userMemory[userId] || userMemory[userId].length <= 1) {
      const greeting = getGreeting();
      const shayari = await generateShayari();

      await bot.sendMessage(
        chatId,
        `${greeting} 😌\n\n${shayari}\n\nAb batao... kya chal raha hai tumhari duniya me? 👀`,
      );
    }

    const reply = await agent(userId, text);
    await bot.sendMessage(chatId, reply);
  } catch (err) {
    console.log(err);
    await bot.sendMessage(
      chatId,
      "Thoda load aa gaya 😅 baad me baat karte hai",
    );
  }

  res.sendStatus(200);
});

// 🚀 start server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log("🚀 Webhook bot running on port", PORT);
});
