const { Resend } = require("resend");

const resend = new Resend(process.env.RESEND_API_KEY);

async function sendLoginOTP(email, otp) {
  const { data, error } = await resend.emails.send({
    from: "EventHunt <login@mail.eventhunt.tech>",
    to: [email],
    subject: `${otp} is your EventHunt login code`,
    html: `
        <div style="font-family:Arial,sans-serif">
        <h2>EventHunt login verification</h2>
        <p>Your login code is:</p>
        <h1 style="letter-spacing:4px">${otp}</h1>
        <p>This code expires in 5 minutes. If you didn't try to log in, ignore this email.</p>
      </div>`,
    text: `Your Eventhunt login OTP is ${otp}. It expires in 5 minutes.`,
  });

  if (error) {
    console.log("Resend error:", JSON.stringify(error, null, 2));
    throw new Error(error.message || JSON.stringify(error));
  }

  return data;
}

module.exports = { sendLoginOTP };
