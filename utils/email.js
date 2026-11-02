const { Resend } = require("resend");

const resend = new Resend(process.env.RESEND_API_KEY);

async function sendLoginOTP(email, otp) {
  const { data, error } = await resend.emails.send({
    from: "EventHub <onboarding@resend.dev>",
    to: [email],
    subject: "Your EventHub Login OTP",
    html: `
        <h2>EventHub Login Verification</h2>
        <p> Your login Verification code is:</p>
        <h1> ${otp}</h1>
        <p> This code expires in 5 minutes</p>`,
    text: `Your Eventhub login OTP is ${otp}. It expires in 5 minutes.`,
  });

  if (error) {
    console.log("Resend error:", JSON.stringify(error, null, 2));
    throw new Error(error.message || JSON.stringify(error));
  }

  return data;
}

module.exports = { sendLoginOTP };
