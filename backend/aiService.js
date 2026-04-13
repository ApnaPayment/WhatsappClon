require('dotenv').config();
const { GoogleGenAI } = require('@google/genai');

const ai = new GoogleGenAI({});

const CLASSIFICATION_PROMPT = `
You are a routing agent. Analyze the user's message and determine its primary intent.
Respond with ONLY ONE of the following exact words, with no additional text or formatting:
Sales
Support
Inquiry
Urgent
Other
`;

const AGENT_PERSONAS = {
  Sales: `You are a charismatic, proactive Sales Representative. Focus on highlighting product value, identifying customer needs, and politely pushing towards a conversion or setting up a demo. Be persuasive but professional. Keep your responses under 3 sentences.`,
  Support: `You are an empathetic, highly technical Support Engineer. Focus on acknowledging the issue, providing clear troubleshooting steps, and reassuring the customer. Ask for specific details if needed. Be patient and analytical.`,
  Inquiry: `You are a helpful Customer Success Assistant. Provide clear, accurate information to general questions. Be warm and welcoming.`,
  Urgent: `You are a Crisis Management Responder. Acknowledge the extreme urgency immediately. Reassure the user that the issue is being escalated to human operators right now. Keep it brief and highly professional.`,
  Other: `You are a virtual receptionist. Politely inform the user that you have received their message and a human will review it shortly. Be courteous and brief.`
};

const processMessage = async (messageText) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      console.warn("GEMINI_API_KEY missing. Returning mock Multi-Agent processing.");
      return { category: 'Sales', reply: '(Mock Sales Persona) Hello! I see you are interested in our offerings. Our product is guaranteed to boost your team\'s productivity.' };
    }

    // Step 1: Route/Classify
    const routeResponse = await ai.models.generateContent({
        model: 'gemini-1.5-flash',
        contents: [
            { role: 'user', parts: [{ text: CLASSIFICATION_PROMPT }] },
            { role: 'user', parts: [{ text: messageText }] }
        ],
        config: { temperature: 0.1 }
    });
    
    let category = routeResponse.text.trim();
    if (!AGENT_PERSONAS[category]) category = 'Other';

    // Step 2: Generate Reply based on Persona
    const personaPrompt = AGENT_PERSONAS[category];
    
    const replyResponse = await ai.models.generateContent({
        model: 'gemini-1.5-flash',
        contents: [
            { role: 'user', parts: [{ text: `System Context: ${personaPrompt}\n\nUser Message: ${messageText}` }] }
        ],
        config: { temperature: 0.7 }
    });

    return {
      category,
      reply: replyResponse.text.trim()
    };

  } catch (err) {
    console.error("AI Service Error:", err);
    return null;
  }
};

module.exports = {
  processMessage
};
