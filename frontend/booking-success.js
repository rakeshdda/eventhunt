function celebrateBooking() {
  confetti({
    particleCount: 110,
    spread: 80,
    origin: { y: 0.5 },
    colors: ["#3b82f6", "#8b5cf6", "#22c55e", "#f59e0b", "#ec4899"],
  });
}

const loginButton = document.querySelector(".login-btn");
const loginText = document.getElementById("login-text");

async function checkAuthStatus() {
  try {
    const response = await fetch("/auth/me");

    if (response.ok) {
      loginText.textContent = "Logout";
    } else {
      loginText.textContent = "Login";
    }
  } catch (error) {
    console.error("Auth check failed:", error);
    loginText.textContent = "Login";
  }
}

loginButton.addEventListener("click", async function (event) {
  event.preventDefault();

  if (loginText.textContent === "Login") {
    window.location.href = "/";
    return;
  }

  try {
    const response = await fetch("/auth/logout", {
      method: "POST",
    });

    if (!response.ok) {
      throw new Error("Unable to log out");
    }

    window.location.href = "/";
  } catch (error) {
    console.error("Logout failed:", error);
    alert("Unable to log out.Please try again.");
  }
});

function formatDate(dateValue) {
  if (!dateValue) {
    return "Date unavailable";
  }

  const parts = dateValue.split("-");

  if (parts.length !== 3) {
    return "Date unavailable";
  }

  const date = new Date(
    Number(parts[0]),
    Number(parts[1]) - 1,
    Number(parts[2]),
  );

  if (isNaN(date.getTime())) {
    return "Date unavailable";
  }

  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

function formatTime(timeValue) {
  if (!timeValue) {
    return "Time unavailable";
  }

  const parts = timeValue.split(":");
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);

  if (
    parts.length < 2 ||
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return "Time unavailable";
  }

  const date = new Date();
  date.setHours(hours, minutes, 0, 0);

  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

const successStorageKey = "eventhuntSuccessfulBooking";

async function loadBookingDetails() {
  try {
    const storedData = sessionStorage.getItem(successStorageKey);

    if (!storedData) {
      throw new Error("No successful booking data found");
    }

    const bookingData = JSON.parse(storedData);

    if (
      !bookingData.eventId ||
      !bookingData.order ||
      !Array.isArray(bookingData.bookings) ||
      !bookingData.payment ||
      bookingData.payment.status !== "succeeded"
    ) {
      throw new Error("Invalid booking confirmation data");
    }

    const order = bookingData.order;
    const bookings = bookingData.bookings;
    const payment = bookingData.payment;

    document.getElementById("order-id").textContent = order.id;
    document.getElementById("payment-id").textContent = payment.paymentId;
    document.getElementById("confirmed-seats").textContent = bookings
      .map(function (booking) {
        return booking.seat_id;
      })
      .join(", ");

    document.getElementById("total-amount").textContent = payment.amount;

    const response = await fetch(`/events/${bookingData.eventId}`);

    if (!response.ok) {
      throw new Error("Unable to load event details.");
    }

    const event = await response.json();

    const eventImage = document.getElementById("event-image");

    const imageUrl = event.image_url || "images/hero-event.jpg";

    if (imageUrl) {
      eventImage.style.backgroundImage = `url("${imageUrl}")`;
      eventImage.style.backgroundSize = "cover";
      eventImage.style.backgroundPosition = "center";
    }

    document.getElementById("event-title").textContent = event.title;
    document.getElementById("event-date").textContent = formatDate(
      event.event_date,
    );
    document.getElementById("event-time").textContent = formatTime(
      event.event_time,
    );
    document.getElementById("event-location").textContent = event.venue;

    celebrateBooking();
  } catch (error) {
    console.error("Unable to load booking confirmation:", error);

    document.querySelector(".success-header h1").textContent =
      "Booking details not available";
    document.querySelector(".success-header p").textContent =
      "We could not load your booking confirmation. Please check My Bookings.";
  }
}

document
  .getElementById("my-bookings-btn")
  .addEventListener("click", function () {
    window.location.href = "/my-bookings.html";
  });

checkAuthStatus();
loadBookingDetails();
