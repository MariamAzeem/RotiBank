const { GoogleGenAI } = require('@google/genai');

// Optional: ask Gemini to phrase a message.
// If Gemini is unavailable, the caller's fallback text is returned.
async function complete(prompt, fallback) {
  const key = process.env.GEMINI_API_KEY;

  if (!key || process.env.NODE_ENV === 'test') {
    return fallback;
  }

  try {
    const ai = new GoogleGenAI({ apiKey: key });

    const response = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL,
      contents: prompt,
      config: {
        maxOutputTokens: 200,
      },
    });

    const text = response.text;

    return text && text.trim() ? text.trim() : fallback;
  } catch (err) {
    console.error('Gemini request failed:', err.message);
    return fallback;
  }
}

module.exports = { complete };